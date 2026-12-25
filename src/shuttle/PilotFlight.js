import {Vector3,Quaternion} from 'three';
import {BoundedActuator} from '../observatory/BoundedActuator.js';
import {DockPortState} from './DockPortState.js';
import {PilotSoftCapture} from './PilotSoftCapture.js';
import {PilotReturnGuide} from './PilotReturnGuide.js';

/** Dock/free/capture lifecycle around OrbitalVehicle, also used by App diagnostics.
 * Attached pose is an authoritative external constraint; station recoil/contact
 * dynamics are not solved here. Spring impulse is a bounded authored release,
 * not a fuel burn. Optional capture is an equivalent bounded mechanical wrench;
 * detailed contact/hardware fit and the station reaction dynamics remain open. */
export class PilotFlight {
  #freeStepOwner=null;#freeStepAssessor=null;
  constructor({vehicle,readDockState,time=0,springSpeedMps=.1,releaseStrokeM=0,readDepartureSafe=null,captureConfig=null,readCaptureSafe=null,returnConfig=null}={}){
    if(!vehicle||vehicle.initialized)throw new Error('A fresh uninitialized vehicle is required; this is not a recapture API');
    if(typeof readDockState!=='function'||!Number.isFinite(time)||!Number.isFinite(springSpeedMps)||springSpeedMps<0||springSpeedMps>1||!Number.isFinite(releaseStrokeM)||releaseStrokeM<0||releaseStrokeM>.25||readDepartureSafe!==null&&typeof readDepartureSafe!=='function')throw new RangeError('Invalid flight initialization');
    this.vehicle=vehicle;this.readDockState=readDockState;this.readDepartureSafe=readDepartureSafe;this.time=time;this.springSpeedMps=springSpeedMps;Object.defineProperty(this,'releaseStrokeM',{value:releaseStrokeM,enumerable:true});this._strokeOffset=new Vector3();this._strokeOmega=new Vector3();this._strokeVelocity=new Vector3();this.phase='docked';this.pose=new DockPortState();this.latch=new BoundedActuator(1,0,1,.35,.7);
    this.release={time:NaN,r:new Vector3(),vBefore:new Vector3(),vAfter:new Vector3(),attitude:new Quaternion(),omegaBody:new Vector3(),outwardEci:new Vector3(),impulseNs:0,energyJ:0,fuelKg:0};
    this.capture=captureConfig===null?null:new PilotSoftCapture({vehicle,latch:this.latch,readDockState,readSafe:readCaptureSafe,config:captureConfig});
    this.returnGuide=this.capture?new PilotReturnGuide({...returnConfig,vehicle,readDockState,readSafe:readCaptureSafe}):null;
    this.readDockState(time,this.pose);vehicle.setState({r:this.pose.r,v:this.pose.v,attitude:this.pose.attitude,omega:this.pose.omegaBody,time});this._inhibit();
  }
  _departureAllowed(){if(!this.readDepartureSafe)return true;try{return this.readDepartureSafe()===true;}catch{return false;}}
  /** Opt-in free-flight trials only. Attached/capture constraints retain their
   * existing integrators; this gate does not claim to cover those phases. */
  claimFreeStepGate(owner,assess){
    if(!owner||typeof assess!=='function'||this.#freeStepOwner&&this.#freeStepOwner!==owner)throw new Error('Free-flight step gate is already owned or invalid');
    this.#freeStepOwner=owner;this.#freeStepAssessor=assess;
  }
  releaseFreeStepGate(owner){if(!owner||owner!==this.#freeStepOwner)return false;this.#freeStepOwner=this.#freeStepAssessor=null;return true;}
  get freeStepGateActive(){return this.#freeStepOwner!==null;}
  _freeStep(dt){try{return this.#freeStepAssessor?this.vehicle.stepTrial(dt,this.#freeStepAssessor):this.vehicle.step(dt);}finally{this.time=this.vehicle.time;}}
  requestUndock(){if(!['docked','relatching'].includes(this.phase)||!this._departureAllowed())return false;this.latch.command(0);this.phase='unlatching';return true;}
  cancelUndock(){if(this.phase!=='unlatching')return false;this.latch.command(1);this.phase='relatching';return true;}
  requestReturnGuide(){if(this.phase!=='free'||!this.returnGuide)return false;if(this.returnGuide.active){this.returnGuide.stop();return true;}return this.returnGuide.start();}
  requestCapture(){if(this.phase!=='free'||!this.capture||!this.capture.begin())return false;this.returnGuide.stop();this.vehicle.setMode('manual');this._inhibit();this.phase='capturing';return true;}
  setManual(throttle,tx=0,ty=0,tz=0,rx=0,ry=0,rz=0){if(this.phase!=='free'){this._inhibit();return false;}if(throttle||tx||ty||tz||rx||ry||rz)this.returnGuide?.stop();this.vehicle.setManual(throttle,tx,ty,tz,rx,ry,rz);return true;}
  setControlMode(mode,attitude=null){if(this.phase!=='free')return false;this.returnGuide?.stop();this.vehicle.setMode(mode,attitude);return true;}
  _inhibit(){const v=this.vehicle;v.setManual(0);v.forceBody.set(0,0,0);v.torqueBody.set(0,0,0);v.mainForceN=0;v.massFlowKgS=0;v.rcs.clear();}
  destroyForAtmosphere(entry){if(!entry?.destroyed||entry.time!==this.vehicle.time||!['docked','unlatching','relatching','free','capturing'].includes(this.phase))throw new Error('Destruction requires an accepted flight endpoint');this.returnGuide?.stop();this._inhibit();this.phase='destroyed';this.entryDestruction=entry;return true;}
  _attached(){
    const v=this.vehicle,p=this.pose;this.readDockState(this.time,p);
    v.r.copy(p.r);v.v.copy(p.v);v.attitude.copy(p.attitude);v.omega.copy(p.omegaBody);
    // Authored axial separation while the external dock constraint still owns
    // the craft. Include BOTH stroke speed and rotation of the added offset.
    // Zero stroke preserves all legacy fixtures. Motor work/reaction is not
    // solved; free propagation begins only after the complete stroke.
    if(this.releaseStrokeM&&(this.phase==='unlatching'||this.phase==='relatching')){
      const offset=this.releaseStrokeM*(1-this.latch.position),speed=-this.releaseStrokeM*this.latch.velocity;
      this._strokeOffset.copy(p.outwardEci).multiplyScalar(offset);this._strokeOmega.copy(p.omegaBody).applyQuaternion(p.attitude);this._strokeVelocity.crossVectors(this._strokeOmega,this._strokeOffset).addScaledVector(p.outwardEci,speed);v.r.addScaledVector(this._strokeOffset,.001);v.v.addScaledVector(this._strokeVelocity,.001);
    }
    v.time=this.time;this._inhibit();
  }
  _release(){
    const v=this.vehicle,p=this.pose,r=this.release;r.time=this.time;r.r.copy(v.r);r.vBefore.copy(v.v);r.attitude.copy(v.attitude);r.omegaBody.copy(v.omega);r.outwardEci.copy(p.outwardEci);r.fuelKg=v.fuelKg;
    v.v.addScaledVector(p.outwardEci,this.springSpeedMps*.001);r.vAfter.copy(v.v);r.impulseNs=v.massKg*this.springSpeedMps;r.energyJ=.5*v.massKg*this.springSpeedMps**2;
    v.setMode('manual');this._inhibit();this.phase='free';
  }
  step(dt){
    if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Pilot clock step must be0..1s');
    if(this.phase==='destroyed'){this._inhibit();return 0;}
    if(dt===0)return 0;
    if(this.phase==='free'){if(this.returnGuide?.active){let remaining=dt;while(remaining>0){const h=Math.min(remaining,1/120);this.returnGuide.apply();this._freeStep(h);remaining-=h;}}else this._freeStep(dt);return dt;}
    if(this.phase==='capturing'){
      let remaining=dt;while(remaining>0&&this.phase==='capturing'){const h=Math.min(remaining,1/240);this._inhibit();const complete=this.capture.step(h);this.time=this.vehicle.time;remaining-=h;if(complete)this.phase='docked';}
      if(this.phase==='docked'){this.time+=remaining;this._attached();}return dt;
    }
    let left=dt;
    // Bound latch steps to1/240s (common steps at30/60/120Hz); sample the joint pose
    // only at this call's end or the exact release tick. Free flight uses its own RK4.
    while(left>0&&this.phase!=='free'){
      // Losing a supplied cabin/crew interlock cancels the release and restores
      // the attached latch. The default null provider preserves legacy fixtures.
      if(this.phase==='unlatching'&&!this._departureAllowed()){this.latch.command(1);this.phase='relatching';}
      if(this.phase==='docked'){this.time+=left;left=0;break;}
      const h=Math.min(left,1/240);this.time+=h;this.latch.step(h);left-=h;
      if(this.phase==='unlatching'&&this.latch.position===0&&this.latch.velocity===0){
        this._attached();
        // Providers may depend on the endpoint time. Recheck after the final
        // latch microstep, before any spring impulse or free-state transition.
        if(this._departureAllowed())this._release();else{this.latch.command(1);this.phase='relatching';}
      }
      else if(this.phase==='relatching'&&this.latch.position===1&&this.latch.velocity===0)this.phase='docked';
    }
    if(this.phase!=='free')this._attached();
    // Subtracting four1/240s latch ticks from1/60s can leave a positive
    // roundoff remnant. Do not run a phantom RK4 when its endpoint is the SAME
    // representable coordinate time; every representable remainder is retained.
    else if(left>0&&this.time+left>this.time)this._freeStep(left);
    return dt;
  }
}
