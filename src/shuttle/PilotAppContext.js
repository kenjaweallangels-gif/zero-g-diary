import {Quaternion,Vector3} from 'three';
import {PilotClockDriver} from './PilotClockDriver.js';
import {PilotCameraRig} from './PilotCameraRig.js';
import {InitialPilotSeat} from './InitialPilotSeat.js';
const KEYS=['KeyW','KeyS','KeyA','KeyD','KeyR','KeyF','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','NumpadAdd','NumpadSubtract','KeyX','KeyG','KeyH','KeyM','KeyU','KeyB','KeyC','KeyV','KeyZ','KeyJ'];
const clearPilotKeys=input=>{for(const code of KEYS){input.keys[code]=false;delete input.pressed[code];delete input.pressedShift[code];delete input.released[code];}input.mouse.dx=0;input.mouse.dy=0;input.mouse.wheel=0;};

/** Live App-loop ownership: an explicit observer diagnostic, or the validated
 * initial seated condition of a new scenario before its first frame.
 * Mid-world boarding/donning and a free-to-station body transfer remain separate.
 * Once free, the physical craft cannot be discarded or replaced by a camera jump.
 * The caller supplies/owns hardware resources; this owns the clock and view root. */
export class PilotAppContext{
  #cameraMode='cockpit';#externalVisited=false;
  constructor({app,flight,view,eyeBodyM,lookBody=new Quaternion(),diagnostic=false,portLease=null,crew=null,bodyRadiusM=null,instrumentPower=null,atmosphere=null,pressureLink=null}={}){
    const finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite);
    const initial=crew instanceof InitialPilotSeat&&crew.app===app&&crew.flight===flight&&!crew.context&&crew.safe&&app.frameCount===0&&app.params?.get('scenario')==='orbital-pilot'&&crew.eyeBodyM.distanceTo(eyeBodyM)<1e-10&&crew.lookBody.angleTo(lookBody)<1e-10;
    if((diagnostic!==true&&!initial)||crew!==null&&!initial||!app?.ready||app.mode!=='observer'||app.pilotContext||!app.universe?.isStationFrame||app.observatory?.viewing||app.observatory?.seated?.active||view?.vehicle!==flight?.vehicle||view?.root?.parent!==app.nearScene||typeof flight?.readDepartureSafe!=='function'||!finite(eyeBodyM)||!lookBody?.isQuaternion||![lookBody.x,lookBody.y,lookBody.z,lookBody.w].every(Number.isFinite)||lookBody.lengthSq()<1e-20)throw new RangeError('Pilot App entry requires an explicit diagnostic or a validated initial seat, a real guarded flight/view and a finite body camera');
    if(portLease)portLease.validateFlight(flight);
    const radius=bodyRadiusM??portLease?.bodyRadiusM,rig=radius==null?null:new PilotCameraRig({hardwareRadiusM:radius});
    this.portLease=portLease;this.app=app;this.flight=flight;this.view=view;this.eyeBodyM=eyeBodyM.clone();this.lookBody=lookBody.clone().normalize();
    this.cameraRig=rig;this._externalEyeBodyM=new Vector3();this._externalLookBody=new Quaternion();
    this._cameraPosition=app.camera.position.clone();this._cameraQuaternion=app.camera.quaternion.clone();this._observerTarget=app.orbitControls.target.clone();
    this.driver=new PilotClockDriver({clock:app.time,flight,instrumentPower,atmosphere,pressureLink});this.active=true;this.fault=null;this.steps=0;this.lastStepS=0;
    this.crew=crew;if(crew)crew.bind(this);
    clearPilotKeys(app.input);app.attachPilotContext(this);
  }
  get cameraMode(){return this.#cameraMode;}
  /** View changes preserve the actual seat eye, vehicle and clock. Diagnostic
   * views without a measured hardware envelope cannot invent a third-person eye. */
  setCameraMode(mode){
    if(!['cockpit','external'].includes(mode)||!this.active||this.fault||mode==='external'&&!this.cameraRig)return false;
    if(mode===this.#cameraMode)return true;
    this.gripInteraction?.setActive(false);
    if(mode==='external'&&!this.#externalVisited){if(!this.cameraRig.fitCamera(this.app.camera))return false;this.#externalVisited=true;}
    this.#cameraMode=mode;this.app.input.mouse.dx=this.app.input.mouse.dy=this.app.input.mouse.wheel=0;return true;
  }
  /** Called after SimClock.advance/hotkeys and before Orbit/Universe.update. */
  advance(){
    if(!this.active)return;
    if(this.flight.phase==='destroyed'){this.driver.abortAdvance('Корабль разрушен при входе в атмосферу');return;}
    if(this.fault){this.gripInteraction?.setActive(false);this.driver.abortAdvance(this.fault);return;}
    try{
      if(this.crew&&!this.crew.safe)throw new Error('Seated crew restraint or closed hatch state was lost');this.portLease?.validateFlight(this.flight);
      const input=this.app.input;if(input?.enabled&&input.wasPressed?.('KeyV'))this.setCameraMode(this.#cameraMode==='cockpit'?'external':'cockpit');
      this.gripInteraction?.update();
      if(this.#cameraMode==='external'){
        if(input?.enabled&&!input.keyboardFocusActive){const m=input.mouse;if((input.pointerLocked||!input.wantPointerLock||this.app.isShot)&&(m?.buttons&4))this.cameraRig.orbit(m.dx,m.dy);if(m?.wheel)this.cameraRig.zoom(m.wheel);}
      }else if(!this.gripInteraction?.active)this.crew?.updateLook(input);
      else if(!this.gripInteraction.dragging&&(input.mouse.buttons&4))this.crew?.updateLook(input,true);
      if(this.crew)this.lookBody.copy(this.crew.lookBody);this.lastStepS=this.driver.step(input);if(this.flight.phase==='free')this.portLease?.beginDeparture(this.flight);else if(this.flight.phase==='capturing')this.portLease?.beginCapture(this.flight);else if(this.flight.phase==='docked'&&this.portLease?.state==='capturing')this.portLease.finishCapture(this.flight);this.steps++;
    }
    catch(error){this._halt(error);}
  }
  _halt(error){if(this.fault)return;this.fault=String(error?.message||error);this.driver.abortAdvance(this.fault);this.app.hud?.notify?.(this.stationClearance?.message||'Управляемый полёт приостановлен: нарушено состояние времени, экипажа или представления.');this.app.events.emit('pilot:fault',this.fault);}
  requestFrame(){if(this.active)this.view.requestFrame(this.app.universe);}
  /** Runs after module updates, before the far camera and render/culling passes. */
  present(){
    if(!this.active)return;
    try{this.view.update(this.app.universe);if(this.#cameraMode==='external'){this.cameraRig.writePose(this._externalEyeBodyM,this._externalLookBody);this.view.applyCamera(this.app.camera,this.app.universe,this._externalEyeBodyM,this._externalLookBody);}else this.view.applyCamera(this.app.camera,this.app.universe,this.eyeBodyM,this.lookBody);if(!this.fault)this.crew?.present();}
    catch(error){this._halt(error);}
  }
  bodyEyeEci(out){return this.view.bodyPointEci(this.eyeBodyM,out);}
  dispose(){
    if(!this.active)return;
    if(this.crew)throw new Error('A seated scenario requires a real crew transfer before leaving the cockpit');
    if(this.portLease?.active&&!this.portLease.transferSafe)throw new Error('Crew transfer hatch must be closed and locked before removing its mate');
    // The driver's real docked-state check runs before any App/view state changes.
    this.portLease?.validateFlight(this.flight);this.driver.dispose();if(this.portLease?.active)this.portLease.releaseDocked(this.flight);this.active=false;this.app.detachPilotContext(this);clearPilotKeys(this.app.input);this.view.dispose();
    this.app.universe.useStationFrame();this.app.universe.update();
    this.app.setMode('observer');this.app.camera.position.copy(this._cameraPosition);this.app.camera.quaternion.copy(this._cameraQuaternion);
    this.app.orbitControls.target.copy(this._observerTarget);this.app.camera.updateMatrixWorld(true);
  }
}
