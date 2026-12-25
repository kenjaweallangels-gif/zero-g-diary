import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const unitQuaternion=q=>q?.isQuaternion===true&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<1e-6;
export const PILOT_RCS_FRAME_COMMAND='PilotRcsFrame'; // HUD edge, no global key binding
export const PILOT_THROTTLE_TARGET_COMMAND='PilotThrottleTarget';
const MANUAL_HOLD_BITS=Object.freeze({KeyW:1,KeyS:2,KeyA:4,KeyD:8,KeyR:16,KeyF:32,ArrowUp:64,ArrowDown:128,ArrowLeft:256,ArrowRight:512,KeyQ:1024,KeyE:2048});
const RETURN_REFUSAL=Object.freeze({
  'no-propellant':'Возврат недоступен: нет топлива для РСУ',
  'port-unsafe':'Возврат недоступен: проверьте свой порт, люки и фиксацию экипажа',
  'invalid-target':'Возврат недоступен: нет достоверных данных своего порта',
  'target-unavailable':'Возврат недоступен: нет достоверных данных своего порта',
  'behind-port':'Возврат недоступен: корабль за плоскостью своего узла',
  'out-of-range':'Возврат недоступен: дальность до своего узла больше 1 км',
  'outside-corridor':'Возврат недоступен: корабль вне местного коридора подхода. Помощник не обходит оборудование',
});
export const PILOT_CONTROL_HELP=Object.freeze([
  ['W / S','Перемещение вперёд / назад реактивными двигателями'],['A / D','Перемещение влево / вправо'],['R / F','Перемещение вверх / вниз'],
  ['↑ / ↓','Тангаж вверх / вниз'],['← / →','Поворот влево / вправо'],['Q / E','Крен влево / вправо'],
  ['Num + / Num −','Увеличить / уменьшить основную тягу'],['X','Выключить основную тягу'],['G','Гашение вращения / ручной режим'],['H','Удерживать текущую ориентацию'],['M','Ручной режим'],['U','Начать / отменить отстыковку'],['B','Местный возврат (основная тяга 0) / отмена'],['C','Мягкий захват при допустимой позе и скорости'],
  ['V','Кабина / внешний вид'],['J','Курсор рукоятки: удерживайте деталь и двигайте мышь'],['ПКМ + мышь','Повернуть внешнюю камеру'],['Колесо','Приблизить / отдалить внешний вид'],['Z / Shift','Точный ручной режим / временно: РСУ10%, рычаг10% скорости'],
]);

/** Exclusive pilot context, not a global key listener. Forward thrust is body-Z negative.
 * Keys command physical thrust/torque, never position or attitude. Disabled input cuts
 * the manual commands; an already selected finite RCS autopilot keeps its mode. */
export class PilotControls {
  #throttleTarget=null;#pendingThrottleTarget=null;#manualHolds=0;
  #handAxes=new Float64Array(6);#handActive=false;
  #gripAxes=new Float64Array(6);#gripEpoch=0;
  constructor(flight){this.flight=flight;this.throttle=0;this.precisionMode=false;this.precisionActive=false;this.commandSerial=0;this.commandAccepted=false;this.commandMessage='';this.lastCommand='';this.translationFrame='body';this.translationFault=false;this._portPose=new DockPortState();this._portRotation=new Quaternion();this._bodyRotation=new Quaternion();this._bodyInverse=new Quaternion();this._translation=new Vector3();}
  get throttleTarget(){return this.#pendingThrottleTarget??this.#throttleTarget??this.throttle;}
  get throttleTargetActive(){return this.#pendingThrottleTarget!==null||this.#throttleTarget!==null;}
  requestThrottleTarget(value){
    if(!Number.isFinite(value)||value<0||value>1||this.flight.phase!=='free')return false;
    this.#pendingThrottleTarget=value;return true;
  }
  #clearThrottleTarget(){this.#pendingThrottleTarget=this.#throttleTarget=null;}
  setManualHold(code,on){
    const bit=MANUAL_HOLD_BITS[code];if(typeof bit!=='number'||typeof on!=='boolean'||on&&this.flight.phase!=='free')return false;
    this.#manualHolds=on?this.#manualHolds|bit:this.#manualHolds&~bit;return true;
  }
  isManualHeld(code){const bit=MANUAL_HOLD_BITS[code];return typeof bit==='number'&&!!(this.#manualHolds&bit);}
  clearManualHolds(){this.#manualHolds=0;}
  get gripEpoch(){return this.#gripEpoch;}
  /** An independent, bounded intent source. Only the clock driver applies it.
   * A cancellation epoch prevents a held pointer reviving a cleared command. */
  setGripRequest(tx,ty,tz,rx,ry,rz){
    if(this.flight.phase!=='free'||arguments.length!==6)return false;
    for(let i=0;i<6;i++)if(!Number.isFinite(arguments[i])||Math.abs(arguments[i])>1)return false;
    for(let i=0;i<6;i++)this.#gripAxes[i]=arguments[i];return true;
  }
  clearGripRequest(){this.#gripAxes.fill(0);this.#gripEpoch++;}
  /** Read-only human intent before port/body conversion, never autopilot jets.
   * The normal clock driver is the sole writer; a view cannot poll input twice
   * or advance controls. Values include precision gain and are not thrust. */
  writeHandControllerState(out){
    if(!out||typeof out!=='object')throw new TypeError('Caller-owned hand-controller state required');
    out.active=this.#handActive;out.tx=this.#handAxes[0];out.ty=this.#handAxes[1];out.tz=this.#handAxes[2];out.rx=this.#handAxes[3];out.ry=this.#handAxes[4];out.rz=this.#handAxes[5];
    out.precision=this.precisionActive;out.translationFrame=this.translationFrame;out.translationAvailable=!this.translationFault;return out;
  }
  _manualAxis(input,negative,positive){
    const axis=input.axis(negative,positive),held=this.#manualHolds,n=MANUAL_HOLD_BITS[negative],p=MANUAL_HOLD_BITS[positive];
    if(!(held&(n|p)))return axis;
    // Binary requests share key authority: matching sources never double force,
    // opposite requests cancel, and releasing one source cannot erase the other.
    return Number(!!((held&p)||input.keys?.[positive]||axis>0))-Number(!!((held&n)||input.keys?.[negative]||axis<0));
  }
  _command(code,accepted,message){this.lastCommand=code;this.commandAccepted=accepted===true;this.commandMessage=this.commandAccepted?'':message;this.commandSerial++;}
  _readPortRotation(){
    const f=this.flight,v=f.vehicle,p=this._portPose,t=v.time;
    if(typeof f.readDockState!=='function'||!Number.isFinite(t)||t!==f.time||!unitQuaternion(v.attitude))return false;
    this._bodyRotation.copy(v.attitude);p.attitude.set(NaN,NaN,NaN,NaN);
    try{f.readDockState(t,p);}catch{return false;}
    if(t!==v.time||t!==f.time||!v.attitude.equals(this._bodyRotation)||!unitQuaternion(p.attitude))return false;
    this._portRotation.copy(p.attitude).normalize();this._bodyInverse.copy(this._bodyRotation).normalize().invert();return true;
  }
  clear(){this.throttle=0;this.#clearThrottleTarget();this.clearManualHolds();this.clearGripRequest();this.#handActive=false;this.#handAxes.fill(0);this.flight.setManual(0);}
  update(dt,input,processEdges=true){
    if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Invalid pilot input step');
    if(!input?.enabled){this.precisionActive=false;this.clear();return;}
    const f=this.flight;
    if(processEdges&&input.wasPressed('KeyZ')){this.precisionMode=!this.precisionMode;this._command('KeyZ',true,'');}
    if(processEdges&&input.wasPressed(PILOT_RCS_FRAME_COMMAND)){
      const next=this.translationFrame==='body'?'port':'body',accepted=f.phase==='free'&&(next==='body'||this._readPortRotation());
      if(accepted){this.translationFrame=next;this.translationFault=false;}
      this._command(PILOT_RCS_FRAME_COMMAND,accepted,'Оси РСУ недоступны: требуется свободный полёт и достоверная ориентация своего узла');
    }
    this.precisionActive=!!(this.precisionMode||input.keys?.ShiftLeft||input.keys?.ShiftRight);const scale=this.precisionActive ? .1 : 1;
    if(processEdges&&this.#pendingThrottleTarget!==null){
      const target=this.#pendingThrottleTarget;this.#pendingThrottleTarget=null;
      if(f.phase==='free'){
        // This is fresh manual intent, including a requested zero. Stop the
        // existing guide through its normal command before moving the lever.
        if(f.returnGuide?.active)f.requestReturnGuide();
        this.#throttleTarget=target;this._command(PILOT_THROTTLE_TARGET_COMMAND,true,'');
      }else this._command(PILOT_THROTTLE_TARGET_COMMAND,false,'Основная тяга доступна только в свободном полёте');
    }
    if(processEdges&&input.wasPressed('KeyU'))this._command('KeyU',f.phase==='unlatching'?f.cancelUndock():f.requestUndock(),'Отстыковка недоступна: проверьте люки, фиксацию экипажа и состояние порта');
    if(processEdges&&input.wasPressed('KeyB')){
      const accepted=f.requestReturnGuide?.();
      // The guide takes over a completed burn. A stored lever must not count
      // as fresh manual input and immediately cancel that accepted handoff.
      if(accepted&&f.returnGuide?.active){this.throttle=0;this.#clearThrottleTarget();}
      this._command('KeyB',accepted,f.phase==='free'&&f.returnGuide?.reasonCode==='outside-local-range'?`Возврат недоступен: подойдите вручную до ${f.returnGuide.maxAxialM} м по оси своего узла`:f.phase==='free'&&RETURN_REFUSAL[f.returnGuide?.reasonCode]||'Возврат недоступен: требуется свободный полёт, свой порт и запас топлива');
    }
    if(processEdges&&input.wasPressed('KeyC'))this._command('KeyC',f.requestCapture?.(),'Захват недоступен: приблизьтесь к своему порту и выровняйте положение и скорость');
    if(f.phase!=='free'){this.clear();return;}
    if(processEdges){
      if(input.wasPressed('KeyG'))this._command('KeyG',f.setControlMode(f.vehicle.mode==='rate-damp'?'manual':'rate-damp'),'Управление вращением недоступно');
      if(input.wasPressed('KeyH'))this._command('KeyH',f.setControlMode('attitude-hold'),'Удержание ориентации недоступно');
      if(input.wasPressed('KeyM'))this._command('KeyM',f.setControlMode('manual'),'Ручное управление недоступно');
      if(input.wasPressed('KeyX')){this.throttle=0;this.#clearThrottleTarget();this._command('KeyX',true,'');}
    }
    const keyboard=input.axis('NumpadSubtract','NumpadAdd');if(keyboard)this.#clearThrottleTarget();
    const initial=this.throttle,target=this.#throttleTarget,rate=.25*scale*(target===null?keyboard:Math.sign(target-initial)),next=initial+dt*rate;
    this.throttle=target===null?clamp(next,0,1):rate>0?Math.min(target,next):rate<0?Math.max(target,next):initial;
    // Integrate the finite lever ramp, including saturation. A frame-end rectangle
    // would spend a different amount of propellant at30 and120Hz.
    const rampTime=rate&&dt?(this.throttle-initial)/rate:0;
    const applied=dt?((initial+this.throttle)*.5*rampTime+this.throttle*(dt-rampTime))/dt:this.throttle;
    const rx=clamp(this._manualAxis(input,'ArrowDown','ArrowUp')+this.#gripAxes[3],-1,1)*scale,ry=clamp(this._manualAxis(input,'ArrowRight','ArrowLeft')+this.#gripAxes[4],-1,1)*scale,rz=clamp(this._manualAxis(input,'KeyE','KeyQ')+this.#gripAxes[5],-1,1)*scale;
    if((rx||ry||rz)&&f.vehicle.mode!=='manual')f.setControlMode('manual');
    let tx=clamp(this._manualAxis(input,'KeyA','KeyD')+this.#gripAxes[0],-1,1)*scale,ty=clamp(this._manualAxis(input,'KeyF','KeyR')+this.#gripAxes[1],-1,1)*scale,tz=clamp(this._manualAxis(input,'KeyW','KeyS')+this.#gripAxes[2],-1,1)*scale;
    this.#handActive=true;this.#handAxes[0]=tx;this.#handAxes[1]=ty;this.#handAxes[2]=tz;this.#handAxes[3]=rx;this.#handAxes[4]=ry;this.#handAxes[5]=rz;
    if(this.translationFrame==='port'&&(tx||ty||tz)){
      const valid=this._readPortRotation(),wasFault=this.translationFault;this.translationFault=!valid;
      if(valid){
        // Bound the diagonal request before rotation, retaining its direction.
        // The same finite physical jets allocate this body-frame force normally.
        const t=this._translation.set(tx,ty,tz);t.divideScalar(Math.max(scale,t.length())).multiplyScalar(scale).applyQuaternion(this._portRotation).applyQuaternion(this._bodyInverse);tx=t.x;ty=t.y;tz=t.z;
        if(wasFault)this._command(PILOT_RCS_FRAME_COMMAND,true,'');
      }else{tx=ty=tz=0;if(!wasFault)this._command(PILOT_RCS_FRAME_COMMAND,false,'РСУ по узлу приостановлены: нет достоверной ориентации. Основная тяга и вращение остаются ручными');}
    }
    f.setManual(applied,tx,ty,tz,rx,ry,rz);
  }
}
