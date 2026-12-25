import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {checkpointRange,checkpointActuator} from './ProcessCheckpointDomain.js';

// Authored manual mechanism and50Pa differential interlock, not qualified hardware.
export const H1_HATCH=Object.freeze({radius:.48,leafRadius:.53,leafOffsetZ:-.004,reach:.70,hingeZ:.12,maximumAngle:100*Math.PI/180,maximumPressureDifferencePa:50});
const H=H1_HATCH,STEP=1/240;
export class H1HatchModel{
 constructor({readEnvironment=null,sweepClear=null}={}){
  this.readEnvironment=readEnvironment;this.sweepClear=sweepClear;
  this.angle=new BoundedActuator(0,0,H.maximumAngle,.22,.4);this.locks=new BoundedActuator(1,0,1,.8,1.6);
  this.phase='closed';this.goal=null;this.reason='';this.time=0;this.manualWorkJ=0;this._carry=0;
 }
 validateCheckpoint(state){
  const fail=()=>{throw Error('Неверное состояние переходного люка');};
  if(!state||!['closed','unlocking','opening','open','closing','locking','halted'].includes(state.phase)||![null,'open','closed'].includes(state.goal))fail();
  checkpointActuator(state.angle,this.angle,fail);checkpointActuator(state.locks,this.locks,fail);for(const key of ['time','manualWorkJ'])checkpointRange(state[key],0,Infinity,fail);checkpointRange(state._carry,0,STEP+1e-12,fail);
 }
 get departureSafe(){return this.phase==='closed'&&this.goal===null&&this.angle.position===0&&this.angle.velocity===0&&this.locks.position===1&&this.locks.velocity===0;}
 get isOpen(){return this.phase==='open'&&this.angle.position===H.maximumAngle&&this.angle.velocity===0;}
 _environment(opening){
  let e;try{e=this.readEnvironment?.(this.time);}catch{return 'Ошибка данных давления или стыка';}
  if(!e||!Number.isFinite(e.stationPressurePa)||!Number.isFinite(e.vestibulePressurePa)||Math.min(e.stationPressurePa,e.vestibulePressurePa)<0)return 'Нет подтверждённых данных давления';
  if(Math.abs(e.stationPressurePa-e.vestibulePressurePa)>H.maximumPressureDifferencePa)return 'Перепад давления: сначала выровняйте переход';
  if(opening&&(e.docked!==true||e.mateSealed!==true))return 'Нет подтверждённого герметичного стыка';
  return '';
 }
 requestOpen(){const reason=this._environment(true);if(reason){this.reason=reason;return false;}if(typeof this.sweepClear!=='function'){this.reason='Нет данных свободного хода';return false;}if(this.isOpen)return true;this.reason='';this.goal='open';this.phase=this.locks.position!==0?'unlocking':'opening';if(this.phase==='unlocking')this.locks.command(0);else this.angle.command(H.maximumAngle);return true;}
 requestClose(){if(this.departureSafe)return true;const reason=this._environment(false);if(reason){this.reason=reason;return false;}if(typeof this.sweepClear!=='function'){this.reason='Нет данных свободного хода';return false;}this.reason='';this.goal='closed';this.phase=this.angle.position!==0?'closing':'locking';if(this.phase==='closing')this.angle.command(0);else this.locks.command(1);return true;}
 stop(reason='Остановлено экипажем'){this.goal=null;this.phase='halted';this.reason=reason;for(const a of [this.angle,this.locks]){a.command(a.position);a.velocity=0;a.moving=false;}}
 _settle(a){if(Math.abs(a.target-a.position)<1e-5&&Math.abs(a.velocity)<1e-4){a.position=a.target;a.velocity=0;a.moving=false;}}
 _tick(){
  if(this.goal===null)return;const reason=this._environment(this.goal==='open');if(reason){this.stop(reason);return;}
  if(this.phase==='unlocking'||this.phase==='locking'){
   const before=this.locks.position;this.locks.step(STEP);this._settle(this.locks);this.manualWorkJ+=8*Math.abs(this.locks.position-before);
   if(this.locks.position===this.locks.target&&this.locks.velocity===0){if(this.goal==='open'){this.phase='opening';this.angle.command(H.maximumAngle);}else{this.phase='closed';this.goal=null;}}
  }else{
   const before=this.angle.position;this.angle.step(STEP);this._settle(this.angle);let clear=false;try{clear=this.sweepClear(before,this.angle.position,this.time)===true;}catch{}
   if(!clear){this.angle.position=before;this.stop('Препятствие или недостоверные данные хода: отойдите и повторите команду');return;}
   this.manualWorkJ+=12*Math.abs(this.angle.position-before);
   if(this.angle.position===this.angle.target&&this.angle.velocity===0){if(this.goal==='open'){this.phase='open';this.goal=null;}else{this.phase='locking';this.locks.command(1);}}
  }
 }
 step(dt){if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('H1 hatch step must be0..1s');this._carry+=dt;const n=Math.floor((this._carry+1e-12)*240);this._carry=Math.max(0,this._carry-n*STEP);for(let i=0;i<n;i++){this._tick();this.time+=STEP;}return n*STEP;}
}
