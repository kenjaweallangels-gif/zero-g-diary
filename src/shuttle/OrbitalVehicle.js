import {Vector3,Quaternion} from 'three';
import {RcsBank} from './RcsBank.js';

const G0=9.80665,N=30,TRIAL_STATE=429,clamp=(v,a,b)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):0;
const finiteVector=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

/** Physical prototype used by the explicit App pilot diagnostic.
 * ECI r/v are km,km/s; attitude maps body to ECI, omega is body rad/s.
 * Optional environmental force acts at CoM and owns separate impulse/work/dissipation.
 * Fuel is an ideal point mass at CoM: dry principal inertia stays fixed. Slosh,
 * surface detection/manifolds, plume/valve dynamics, moving CoM and gravity-gradient
 * torque are absent. Optional external joint and surface owners supply wrenches.
 * Defaults describe an authored test vehicle, not measured Dragon/Soyuz hardware. */
export class OrbitalVehicle {
  #stepData=null;#stepAvailable=false;#stepSerial=0;#stepStartS=NaN;#stepDurationS=NaN;#stepEndS=NaN;#stepReason='capture-disabled';#captureSteps=false;
  #journalOwner=null;#journalWriter=null;
  #revision=0;#trialModel=null;#trialBase=null;#trialCompare=null;#trialData=null;#trialReady=false;#trialSerial=0;#trialRevision=0;#trialGravity=null;#trialEnvironment=null;#trialMode='';#trialJournal=null;#trialWriter=null;#trialCapture=false;#trialH=NaN;#trialStart=NaN;#trialEnd=NaN;#trialReason='not-prepared';
  constructor({gravity,environmentForce=null,dryMassKg=7000,fuelKg=1800,inertia=[15000,15000,9000],mainThrustN=20000,mainIspS=320,maxStepS=.05,rcs={}}={}) {
    if(typeof gravity!=='function')throw new TypeError('An ECI gravity callback is required');
    if(environmentForce!==null&&typeof environmentForce!=='function')throw new TypeError('Pure environmental force callback required');
    this.environmentForce=environmentForce;this.environmentImpulseNs=new Vector3();this.environmentWorkJ=0;this.environmentDissipatedJ=0;
    this._environment={forceEciN:new Vector3(),dissipatedPowerW:0};this._environmentRates=new Float64Array(20);this._environmentStage=0;
    if(!Number.isFinite(dryMassKg)||dryMassKg<=0||!Number.isFinite(fuelKg)||fuelKg<0||!Number.isFinite(mainThrustN)||mainThrustN<0||!Number.isFinite(mainIspS)||mainIspS<=0||!Number.isFinite(maxStepS)||maxStepS<=0||maxStepS>.1||inertia.length!==3||!inertia.every(v=>Number.isFinite(v)&&v>0))throw new RangeError('Invalid vehicle hardware');
    if(inertia.some((v,i)=>v>inertia[(i+1)%3]+inertia[(i+2)%3]))throw new RangeError('Impossible principal inertia');
    this.gravity=gravity;this.dryMassKg=dryMassKg;this.fuelKg=fuelKg;this.inertia=Float64Array.from(inertia);this.mainThrustN=mainThrustN;this.mainIspS=mainIspS;this.maxStepS=maxStepS;
    this.r=new Vector3();this.v=new Vector3();this.attitude=new Quaternion();this.omega=new Vector3();this.time=0;this.initialized=false;
    this.rcs=new RcsBank(rcs);this.mode='manual';this.holdAttitude=new Quaternion();this.throttle=0;this.translation=new Vector3();this.rotation=new Vector3();
    this.forceBody=new Vector3();this.torqueBody=new Vector3();this.massFlowKgS=0;this.mainForceN=0;this.consumedKg=0;this.mainImpulseNs=0;this.rcsImpulseNs=0;
    this._requestedForce=new Vector3();this._requestedTorque=new Vector3();this._error=new Quaternion();this._position=new Vector3();this._gravity=new Vector3();this._force=new Vector3();this._q=new Quaternion();
    this.externalImpulseNs=new Vector3();this.externalAngularImpulseNms=new Vector3();this.externalWorkJ=0;this.externalDissipatedJ=0;
    this._wrenchOwner=null;this._wrenchProvider=null;this._wrench={forceEciN:new Vector3(),torqueBodyNm:new Vector3(),dissipatedPowerW:0};
    // Passive surface response and the exclusive joint/capture each own their
    // forces and accepted-step ledgers. A contact must not be attributed to the
    // capture spring's impulse/work or charged to its finite mechanical store.
    this.contactImpulseNs=new Vector3();this.contactAngularImpulseNms=new Vector3();this.contactWorkJ=0;this.contactDissipatedJ=0;
    this._contactOwner=null;this._contactProvider=null;this._contact={forceEciN:new Vector3(),torqueBodyNm:new Vector3(),dissipatedPowerW:0};
    this._stageVelocity=new Vector3();this._stageOmega=new Vector3();this._externalTorqueEci=new Vector3();
    this._y=new Float64Array(N);this._temp=new Float64Array(N);this._k=Array.from({length:4},()=>new Float64Array(N));
  }
  get massKg(){return this.dryMassKg+this.fuelKg;}
  /** Cold opt-in one-substep transaction. Gravity/environment callbacks must be pure functions of
   * supplied r/t. External/capture/contact providers are deliberately refused:
   * their independent mutable state has no trial contract yet. A pure environmental force has a separate accepted-step ledger; it supplies no contact or journal authority. */
  prepareTrialStep(h, splitAtFuelBoundary=false){
    this.#trialReady=false;this.#trialSerial++;this.#trialReason='invalid-trial';
    if(typeof splitAtFuelBoundary!=='boolean')throw new TypeError('Boolean trial fuel split flag required');
    if(!this.initialized||!Number.isFinite(h)||h<=0||h>this.maxStepS||!Number.isFinite(this.time+h)||!(this.time+h>this.time))throw new RangeError('Trial requires one positive representable physical substep');
    if(this._wrenchOwner||this._contactOwner||this._wrenchProvider||this._contactProvider)throw new Error('Trial does not support owned external/contact wrenches');
    if(typeof this.gravity!=='function'||this.mode!=='manual'&&this.mode!=='rate-damp'&&this.mode!=='attitude-hold'||this.rcs.count!==24||this.rcs.positions.length!==72||this.rcs.directions.length!==72||this.rcs.columns.length!==144||this.rcs.norms.length!==24||this.rcs.levels.length!==24||this.rcs.residual.length!==6||this.inertia.length!==3||!(this.dryMassKg>0&&this.mainIspS>0&&this.mainThrustN>=0&&this.fuelKg>=0&&this.maxStepS>0&&this.maxStepS<=.1&&this.rcs.armM>0&&this.rcs.jetThrustN>0&&this.rcs.ispS>0))throw new Error('Unsupported trial physics configuration');
    for(let i=0;i<3;i++)if(!(this.inertia[i]>0)||this.inertia[i]>this.inertia[(i+1)%3]+this.inertia[(i+2)%3])throw new RangeError('Impossible trial inertia');
    if(!this.#trialModel){
      this.#trialModel=new OrbitalVehicle({gravity:this.gravity,environmentForce:this.environmentForce,dryMassKg:this.dryMassKg,fuelKg:this.fuelKg,inertia:Array.from(this.inertia),mainThrustN:this.mainThrustN,mainIspS:this.mainIspS,maxStepS:this.maxStepS,rcs:{armM:this.rcs.armM,jetThrustN:this.rcs.jetThrustN,ispS:this.rcs.ispS,positionsM:this.rcs.positions}}).setStepCapture();
      this.#trialBase=new Float64Array(TRIAL_STATE);this.#trialCompare=new Float64Array(TRIAL_STATE);this.#trialData=new Float64Array(6*N);
    }
    this.#writeTrialState(this.#trialBase);if(!this.#trialBase.every(Number.isFinite))throw new RangeError('Nonfinite live trial state');
    const s=this.#trialModel,b=this.rcs,c=s.rcs;this.#trialRevision=this.#revision;this.#trialGravity=this.gravity;this.#trialEnvironment=this.environmentForce;this.#trialMode=this.mode;this.#trialJournal=this.#journalOwner;this.#trialWriter=this.#journalWriter;this.#trialCapture=this.#captureSteps;
    s.gravity=this.gravity;s.environmentForce=this.environmentForce;s.environmentImpulseNs.copy(this.environmentImpulseNs);s.environmentWorkJ=this.environmentWorkJ;s.environmentDissipatedJ=this.environmentDissipatedJ;s.dryMassKg=this.dryMassKg;s.inertia.set(this.inertia);s.mainThrustN=this.mainThrustN;s.mainIspS=this.mainIspS;s.maxStepS=this.maxStepS;
    c.armM=b.armM;c.jetThrustN=b.jetThrustN;c.ispS=b.ispS;c.positions.set(b.positions);c.directions.set(b.directions);c.columns.set(b.columns);c.norms.set(b.norms);
    // Copy published values exactly into the private working model. Calling
    // public setState here would allocate its validation array and renormalise
    // an already published quaternion before the real RK4 even begins.
    s.r.copy(this.r);s.v.copy(this.v);s.attitude.copy(this.attitude);s.omega.copy(this.omega);s.time=this.time;s.fuelKg=this.fuelKg;s.initialized=true;s.mode=this.mode;s.holdAttitude.copy(this.holdAttitude);s.throttle=this.throttle;s.translation.copy(this.translation);s.rotation.copy(this.rotation);
    s.consumedKg=this.consumedKg;s.mainImpulseNs=this.mainImpulseNs;s.rcsImpulseNs=this.rcsImpulseNs;s.externalImpulseNs.copy(this.externalImpulseNs);s.externalAngularImpulseNms.copy(this.externalAngularImpulseNms);s.externalWorkJ=this.externalWorkJ;s.externalDissipatedJ=this.externalDissipatedJ;s.contactImpulseNs.copy(this.contactImpulseNs);s.contactAngularImpulseNms.copy(this.contactAngularImpulseNms);s.contactWorkJ=this.contactWorkJ;s.contactDissipatedJ=this.contactDissipatedJ;s._error.copy(this._error);s._requestedForce.copy(this._requestedForce);s._requestedTorque.copy(this._requestedTorque);
    try{
      if(s.fuelKg<1e-10)s.fuelKg=0;s._actuators();
      if(s.massFlowKgS>0&&h>s.fuelKg/s.massFlowKgS){if(!splitAtFuelBoundary)throw new RangeError('Trial crosses a fuel-depletion boundary; split explicitly');h=s.fuelKg/s.massFlowKgS;}
      if(!(h>0&&this.time+h>this.time))throw new RangeError('Fuel split has no representable physical duration');
      this.#trialStart=this.time;this.#trialH=h;this.#trialEnd=this.time+h;
      s._integrate(h);if(s.fuelKg<1e-10){s.fuelKg=0;s._actuators();}this.#trialData.set(s.#stepData);
      if(!s.#stepAvailable||!this.#trialData.every(Number.isFinite)||Math.hypot(this.#trialData[156],this.#trialData[157],this.#trialData[158],this.#trialData[159])<1e-12)throw new Error('Trial produced no finite RK4 record');
      this.#trialReady=true;if(!this.isTrialStepCurrent(this.#trialSerial)){this.#trialReady=false;throw new Error('Live state changed during trial gravity evaluation');}
      this.#trialReason='ready';return this.#trialSerial;
    }catch(error){this.#trialReady=false;this.#trialReason=String(error?.message||error);throw error;}
  }
  get trialWorkspaceBytes(){return (this.#trialBase?.byteLength||0)+(this.#trialCompare?.byteLength||0)+(this.#trialData?.byteLength||0);}
  #writeTrialState(out){
    this.r.toArray(out,0);this.v.toArray(out,3);this.attitude.toArray(out,6);this.omega.toArray(out,10);out[13]=this.fuelKg;this.externalImpulseNs.toArray(out,14);this.externalAngularImpulseNms.toArray(out,17);out[20]=this.externalWorkJ;out[21]=this.externalDissipatedJ;this.contactImpulseNs.toArray(out,22);this.contactAngularImpulseNms.toArray(out,25);out[28]=this.contactWorkJ;out[29]=this.contactDissipatedJ;
    out[30]=this.time;out[31]=this.consumedKg;out[32]=this.mainImpulseNs;out[33]=this.rcsImpulseNs;out[34]=this.dryMassKg;out[35]=this.mainThrustN;out[36]=this.mainIspS;out[37]=this.maxStepS;out.set(this.inertia,38);out[41]=this.throttle;this.translation.toArray(out,42);this.rotation.toArray(out,45);this.holdAttitude.toArray(out,48);this.forceBody.toArray(out,52);this.torqueBody.toArray(out,55);out[58]=this.massFlowKgS;out[59]=this.mainForceN;
    const b=this.rcs;b.force.toArray(out,60);b.torque.toArray(out,63);out[66]=b.totalThrustN;out[67]=b.massFlowKgS;out[68]=b.armM;out[69]=b.jetThrustN;out[70]=b.ispS;out[71]=b.count;out.set(b.levels,72);out.set(b.residual,96);out.set(b.positions,102);out.set(b.directions,174);out.set(b.columns,246);out.set(b.norms,390);this._requestedForce.toArray(out,414);this._requestedTorque.toArray(out,417);this._error.toArray(out,420);this.environmentImpulseNs.toArray(out,424);out[427]=this.environmentWorkJ;out[428]=this.environmentDissipatedJ;return out;
  }
  isTrialStepCurrent(serial){
    if(!this.#trialReady||serial!==this.#trialSerial)return false;
    const b=this.rcs;let valid=this.#revision===this.#trialRevision&&this.gravity===this.#trialGravity&&this.environmentForce===this.#trialEnvironment&&this.mode===this.#trialMode&&this.#journalOwner===this.#trialJournal&&this.#journalWriter===this.#trialWriter&&this.#captureSteps===this.#trialCapture&&!this._wrenchOwner&&!this._contactOwner&&!this._wrenchProvider&&!this._contactProvider&&this.inertia?.length===3&&b?.positions?.length===72&&b.directions?.length===72&&b.columns?.length===144&&b.norms?.length===24&&b.levels?.length===24&&b.residual?.length===6;
    if(valid){try{this.#writeTrialState(this.#trialCompare);for(let i=0;i<TRIAL_STATE;i++)if(!Object.is(this.#trialBase[i],this.#trialCompare[i])){valid=false;break;}}catch{valid=false;}}
    if(!valid){this.#trialReady=false;this.#trialReason='stale-trial';}return valid;
  }
  writeTrialStep(out){
    if(!(out?.data instanceof Float64Array)||out.data.length!==6*N)throw new RangeError('Caller-owned180-component Float64 trial record required');
    out.data.fill(NaN);out.format='orbital-vehicle-rk4-trial-v1';out.status='unavailable';out.reason=this.#trialReason;out.serial=this.#trialSerial;out.startTimeS=out.durationS=out.endTimeS=NaN;
    if(!this.isTrialStepCurrent(this.#trialSerial)){out.reason=this.#trialReason;return out;}out.data.set(this.#trialData);out.status='ready';out.reason='uncommitted-physical-trial';out.startTimeS=this.#trialStart;out.durationS=this.#trialH;out.endTimeS=this.#trialEnd;return out;
  }
  discardTrialStep(serial){if(!this.#trialReady||serial!==this.#trialSerial)return false;this.#trialReady=false;this.#trialReason='discarded';return true;}
  releaseTrialWorkspace(){if(this.#trialReady)throw new Error('Discard or commit the pending trial first');this.#trialModel=this.#trialBase=this.#trialCompare=this.#trialData=null;}
  /** Publish already computed state once, without repeating gravity/forces. The
   * caller separately owns geometry/history clearance and its validity check. */
  commitTrialStep(serial){
    if(!this.isTrialStepCurrent(serial))return false;const s=this.#trialModel;
    this.#journalWriter?.begin(this.#trialData,this.#trialStart,this.#trialH);
    this.r.copy(s.r);this.v.copy(s.v);this.attitude.copy(s.attitude);this.omega.copy(s.omega);this.fuelKg=s.fuelKg;this.time=s.time;this.consumedKg=s.consumedKg;this.mainImpulseNs=s.mainImpulseNs;this.rcsImpulseNs=s.rcsImpulseNs;
    this.externalImpulseNs.copy(s.externalImpulseNs);this.externalAngularImpulseNms.copy(s.externalAngularImpulseNms);this.externalWorkJ=s.externalWorkJ;this.externalDissipatedJ=s.externalDissipatedJ;this.contactImpulseNs.copy(s.contactImpulseNs);this.contactAngularImpulseNms.copy(s.contactAngularImpulseNms);this.contactWorkJ=s.contactWorkJ;this.contactDissipatedJ=s.contactDissipatedJ;this.environmentImpulseNs.copy(s.environmentImpulseNs);this.environmentWorkJ=s.environmentWorkJ;this.environmentDissipatedJ=s.environmentDissipatedJ;
    this.forceBody.copy(s.forceBody);this.torqueBody.copy(s.torqueBody);this.massFlowKgS=s.massFlowKgS;this.mainForceN=s.mainForceN;this.rcs.force.copy(s.rcs.force);this.rcs.torque.copy(s.rcs.torque);this.rcs.totalThrustN=s.rcs.totalThrustN;this.rcs.massFlowKgS=s.rcs.massFlowKgS;this.rcs.levels.set(s.rcs.levels);this.rcs.residual.set(s.rcs.residual);this._requestedForce.copy(s._requestedForce);this._requestedTorque.copy(s._requestedTorque);this._error.copy(s._error);this._y.set(s._y);for(let i=0;i<4;i++)this._k[i].set(s._k[i]);this.#revision++;
    this.#journalWriter?.end(this._k,this._y,this.time);
    if(this.#captureSteps){this.#stepData.set(this.#trialData);this.#stepStartS=this.#trialStart;this.#stepDurationS=this.#trialH;this.#stepEndS=this.time;this.#stepSerial++;this.#stepAvailable=true;this.#stepReason='last-accepted-rk4-substep';}
    this.#trialReady=false;this.#trialReason='committed';return true;
  }
  /** Opt-in diagnostic capture of the LAST accepted RK4 substep, not the whole
   * caller step(dt). No force callbacks, trial/rejection gate or dense physical
   * trajectory are added. One1440-byte buffer is allocated on first enable. */
  setStepCapture(enabled=true){
    if(typeof enabled!=='boolean')throw new TypeError('Boolean step capture flag required');
    if(enabled===this.#captureSteps)return this;
    if(enabled&&!this.#stepData)this.#stepData=new Float64Array(6*N);
    this.#captureSteps=enabled;this.#stepAvailable=false;this.#stepReason=enabled?'no-accepted-substep':'capture-disabled';return this;
  }
  get stepCaptureEnabled(){return this.#captureSteps;}
  get stepCaptureBytes(){return this.#stepData?.byteLength||0;}
  /** Optional read-only diagnostic tap, independent of last-step capture. The
   * trusted writer copies constructor-owned buffers; it must not throw, change
   * the vehicle or call forces. No observer is installed in ordinary gameplay. */
  claimStepJournal(owner,writer){
    if(!owner||!writer||!['begin','end','invalidate'].every(k=>typeof writer[k]==='function')||this.#journalOwner&&this.#journalOwner!==owner)throw new Error('Vehicle step journal is already owned or invalid');
    this.#journalOwner=owner;this.#journalWriter=writer;return true;
  }
  releaseStepJournal(owner){if(this.#journalOwner!==owner)return false;this.#journalWriter.invalidate('journal-released');this.#journalOwner=null;this.#journalWriter=null;return true;}
  /** Caller-owned180 Float64s: y0[30], k1..k4[4x30], raw RK4 y1[30].
   * State units/layout match _derivative, including both force ledgers. Public
   * attitude is normalised and fuel clamped AFTER raw y1. Outputs are poisoned
   * when disabled/reseeded/failed; copied historical records own their data. */
  writeLastStep(out){
    if(!(out?.data instanceof Float64Array)||out.data.length!==6*N)throw new RangeError('Caller-owned180-component Float64 step record required');
    out.data.fill(NaN);out.format='orbital-vehicle-rk4-v1';out.status='unavailable';out.reason=this.#stepReason;out.serial=this.#stepSerial;out.startTimeS=out.durationS=out.endTimeS=NaN;
    if(!this.#captureSteps||!this.#stepAvailable)return out;
    out.data.set(this.#stepData);out.startTimeS=this.#stepStartS;out.durationS=this.#stepDurationS;out.endTimeS=this.#stepEndS;out.status='available';out.reason='last-accepted-rk4-substep';return out;
  }
  setState({r,v,attitude,omega,time=0,fuelKg=this.fuelKg}) {
    if(this._wrenchOwner||this._contactOwner)throw new Error('An external force owner must release before reseeding vehicle state');
    if(!finiteVector(r)||r.lengthSq()===0||!finiteVector(v)||!Number.isFinite(time)||!Number.isFinite(fuelKg)||fuelKg<0||(omega&&!finiteVector(omega))||(attitude&&(![attitude.x,attitude.y,attitude.z,attitude.w].every(Number.isFinite)||attitude.lengthSq()<1e-20)))throw new RangeError('Invalid ECI initial state');
    this.#stepAvailable=false;this.#stepReason=this.#captureSteps?'state-reseeded':'capture-disabled';
    this.#journalWriter?.invalidate('state-reseeded');
    this.r.copy(r);this.v.copy(v);this.attitude.copy(attitude||this._q.identity()).normalize();this.omega.copy(omega||this._force.set(0,0,0));this.time=time;this.fuelKg=fuelKg;this.initialized=true;
    this.#revision++;
    this.consumedKg=0;this.mainImpulseNs=0;this.rcsImpulseNs=0;this.externalImpulseNs.set(0,0,0);this.externalAngularImpulseNms.set(0,0,0);this.externalWorkJ=0;this.externalDissipatedJ=0;
    this.contactImpulseNs.set(0,0,0);this.contactAngularImpulseNms.set(0,0,0);this.contactWorkJ=0;this.contactDissipatedJ=0;this.environmentImpulseNs.set(0,0,0);this.environmentWorkJ=0;this.environmentDissipatedJ=0;return this;
  }
  get externalWrenchOwner(){return this._wrenchOwner;}
  /** One exclusive joint/capture owner, alongside the passive surface channel.
   * Stage inputs are read-only scratch values;
   * the provider writes finite forces/torques and nonnegative dissipated power.
   * RK4 integrates work/impulse on accepted steps, never in callback side effects. */
  claimExternalWrench(owner,provider){
    if(!owner||typeof provider!=='function'||this._wrenchOwner&&this._wrenchOwner!==owner)throw new Error('External mechanical wrench is already owned or invalid');
    this._wrenchOwner=owner;this._wrenchProvider=provider;
    this.#revision++;
  }
  releaseExternalWrench(owner){if(this._wrenchOwner!==owner)return false;this._wrenchOwner=null;this._wrenchProvider=null;this.#revision++;return true;}
  get contactWrenchOwner(){return this._contactOwner;}
  /** One passive surface-force channel alongside the existing exclusive joint.
   * Same read-only ECI/body stage contract; this API supplies no contact model,
   * geometry/CCD or reaction dynamics. The provider must justify its loss power. */
  claimContactWrench(owner,provider){
    if(!owner||typeof provider!=='function'||this._contactOwner&&this._contactOwner!==owner)throw new Error('Surface mechanical wrench is already owned or invalid');
    this._contactOwner=owner;this._contactProvider=provider;
    this.#revision++;
  }
  releaseContactWrench(owner){if(this._contactOwner!==owner)return false;this._contactOwner=null;this._contactProvider=null;this.#revision++;return true;}
  setManual(throttle,tx=0,ty=0,tz=0,rx=0,ry=0,rz=0) {
    this.throttle=clamp(throttle,0,1);this.translation.set(clamp(tx,-1,1),clamp(ty,-1,1),clamp(tz,-1,1));this.rotation.set(clamp(rx,-1,1),clamp(ry,-1,1),clamp(rz,-1,1));this.#revision++;return this;
  }
  setMode(mode,attitude=null) {
    if(!['manual','rate-damp','attitude-hold'].includes(mode))throw new RangeError('Unknown vehicle mode');
    if(attitude&&(![attitude.x,attitude.y,attitude.z,attitude.w].every(Number.isFinite)||attitude.lengthSq()<1e-20))throw new RangeError('Invalid hold attitude');
    this.mode=mode;if(mode==='attitude-hold')this.holdAttitude.copy(attitude||this.attitude).normalize();this.#revision++;return this;
  }
  _actuators() {
    this.forceBody.set(0,0,0);this.torqueBody.set(0,0,0);this.massFlowKgS=0;this.mainForceN=0;
    if(this.fuelKg<=0){this.rcs.clear();return;}
    const force=this._requestedForce.copy(this.translation).multiplyScalar(this.rcs.jetThrustN*4),torque=this._requestedTorque;
    if(this.mode==='manual')torque.copy(this.rotation).multiplyScalar(this.rcs.jetThrustN*this.rcs.armM*4);
    else {
      torque.set(0,0,0);
      if(this.mode==='attitude-hold') {
        const q=this._error.copy(this.attitude).invert().multiply(this.holdAttitude),sign=q.w<0?-1:1,s=Math.hypot(q.x,q.y,q.z),scale=s>1e-12?2*Math.atan2(s,Math.abs(q.w))/s*sign:2*sign;
        torque.set(q.x*scale,q.y*scale,q.z*scale).multiplyScalar(.04);
      }
      for(let i=0;i<3;i++)torque.setComponent(i,(torque.getComponent(i)-.4*this.omega.getComponent(i))*this.inertia[i]);
      const limit=this.rcs.jetThrustN*this.rcs.armM*4;torque.clampScalar(-limit,limit);
    }
    this.rcs.solve(force,torque);this.forceBody.copy(this.rcs.force);this.torqueBody.copy(this.rcs.torque);
    this.mainForceN=this.mainThrustN*this.throttle;this.forceBody.z-=this.mainForceN;
    this.massFlowKgS=this.rcs.massFlowKgS+this.mainForceN/(this.mainIspS*G0);
  }
  _derivative(y,t,out) {
    this._position.set(y[0],y[1],y[2]);this.gravity(this._position,t,this._gravity);
    const x=y[6],qY=y[7],z=y[8],w=y[9],wx=y[10],wy=y[11],wz=y[12],I=this.inertia;
    this._q.set(x,qY,z,w).normalize();this._force.copy(this.forceBody).applyQuaternion(this._q).multiplyScalar(.001/(this.dryMassKg+Math.max(0,y[13])));
    const wrench=this._wrench;wrench.forceEciN.set(0,0,0);wrench.torqueBodyNm.set(0,0,0);wrench.dissipatedPowerW=0;
    const contact=this._contact;contact.forceEciN.set(0,0,0);contact.torqueBodyNm.set(0,0,0);contact.dissipatedPowerW=0;
    if(this._wrenchProvider||this._contactProvider||this.environmentForce){this._stageVelocity.set(y[3],y[4],y[5]);this._stageOmega.set(wx,wy,wz);}
    if(this._wrenchProvider){
      wrench.forceEciN.set(NaN,NaN,NaN);wrench.torqueBodyNm.set(NaN,NaN,NaN);wrench.dissipatedPowerW=NaN;
      this._wrenchProvider(this._position,this._stageVelocity,this._q,this._stageOmega,t,wrench);
      if(!finiteVector(wrench.forceEciN)||!finiteVector(wrench.torqueBodyNm)||!Number.isFinite(wrench.dissipatedPowerW)||wrench.dissipatedPowerW<0)throw new Error('External wrench provider returned invalid mechanical data');
      this._force.addScaledVector(wrench.forceEciN,.001/(this.dryMassKg+Math.max(0,y[13])));
    }
    if(this._contactProvider){
      contact.forceEciN.set(NaN,NaN,NaN);contact.torqueBodyNm.set(NaN,NaN,NaN);contact.dissipatedPowerW=NaN;
      this._contactProvider(this._position,this._stageVelocity,this._q,this._stageOmega,t,contact);
      if(!finiteVector(contact.forceEciN)||!finiteVector(contact.torqueBodyNm)||!Number.isFinite(contact.dissipatedPowerW)||contact.dissipatedPowerW<0)throw new Error('Surface wrench provider returned invalid mechanical data');
      this._force.addScaledVector(contact.forceEciN,.001/(this.dryMassKg+Math.max(0,y[13])));
    }
    // Independent environmental impulse/work ledger: never charged to a joint or contact owner.
    const environment=this._environment,rates=this._environmentRates,index=this._environmentStage*5;
    environment.forceEciN.set(0,0,0);environment.dissipatedPowerW=0;
    if(this.environmentForce){
      environment.forceEciN.set(NaN,NaN,NaN);environment.dissipatedPowerW=NaN;
      this.environmentForce(this._position,this._stageVelocity,this._q,t,environment);
      if(!finiteVector(environment.forceEciN)||!Number.isFinite(environment.dissipatedPowerW)||environment.dissipatedPowerW<0)throw new Error('Environmental force returned invalid mechanical data');
      this._force.addScaledVector(environment.forceEciN,.001/(this.dryMassKg+Math.max(0,y[13])));
    }
    rates[index]=environment.forceEciN.x;rates[index+1]=environment.forceEciN.y;rates[index+2]=environment.forceEciN.z;
    rates[index+3]=1000*(environment.forceEciN.x*y[3]+environment.forceEciN.y*y[4]+environment.forceEciN.z*y[5]);rates[index+4]=environment.dissipatedPowerW;
    out[0]=y[3];out[1]=y[4];out[2]=y[5];out[3]=this._gravity.x+this._force.x;out[4]=this._gravity.y+this._force.y;out[5]=this._gravity.z+this._force.z;
    out[6]=.5*(w*wx+qY*wz-z*wy);out[7]=.5*(w*wy+z*wx-x*wz);out[8]=.5*(w*wz+x*wy-qY*wx);out[9]=-.5*(x*wx+qY*wy+z*wz);
    out[10]=(this.torqueBody.x+wrench.torqueBodyNm.x+(I[1]-I[2])*wy*wz)/I[0];out[11]=(this.torqueBody.y+wrench.torqueBodyNm.y+(I[2]-I[0])*wz*wx)/I[1];out[12]=(this.torqueBody.z+wrench.torqueBodyNm.z+(I[0]-I[1])*wx*wy)/I[2];out[13]=-this.massFlowKgS;
    if(this._contactProvider){out[10]+=contact.torqueBodyNm.x/I[0];out[11]+=contact.torqueBodyNm.y/I[1];out[12]+=contact.torqueBodyNm.z/I[2];}
    wrench.forceEciN.toArray(out,14);this._externalTorqueEci.copy(wrench.torqueBodyNm).applyQuaternion(this._q).toArray(out,17);
    out[20]=wrench.forceEciN.x*y[3]*1000+wrench.forceEciN.y*y[4]*1000+wrench.forceEciN.z*y[5]*1000+wrench.torqueBodyNm.x*wx+wrench.torqueBodyNm.y*wy+wrench.torqueBodyNm.z*wz;out[21]=wrench.dissipatedPowerW;
    contact.forceEciN.toArray(out,22);this._externalTorqueEci.copy(contact.torqueBodyNm).applyQuaternion(this._q).toArray(out,25);
    out[28]=contact.forceEciN.x*y[3]*1000+contact.forceEciN.y*y[4]*1000+contact.forceEciN.z*y[5]*1000+contact.torqueBodyNm.x*wx+contact.torqueBodyNm.y*wy+contact.torqueBodyNm.z*wz;out[29]=contact.dissipatedPowerW;
  }
  _integrate(h) {
    const y=this._y,temp=this._temp,k=this._k;
    this.r.toArray(y,0);this.v.toArray(y,3);this.attitude.toArray(y,6);this.omega.toArray(y,10);y[13]=this.fuelKg;this.externalImpulseNs.toArray(y,14);this.externalAngularImpulseNms.toArray(y,17);y[20]=this.externalWorkJ;y[21]=this.externalDissipatedJ;
    this.contactImpulseNs.toArray(y,22);this.contactAngularImpulseNms.toArray(y,25);y[28]=this.contactWorkJ;y[29]=this.contactDissipatedJ;
    if(this.#captureSteps){this.#stepAvailable=false;this.#stepReason='substep-incomplete';this.#stepStartS=this.time;this.#stepDurationS=h;this.#stepData.set(y,0);}
    this.#journalWriter?.begin(y,this.time,h);
    this._environmentStage=0;this._derivative(y,this.time,k[0]);for(let i=0;i<N;i++)temp[i]=y[i]+h*.5*k[0][i];
    this._environmentStage=1;this._derivative(temp,this.time+h*.5,k[1]);for(let i=0;i<N;i++)temp[i]=y[i]+h*.5*k[1][i];
    this._environmentStage=2;this._derivative(temp,this.time+h*.5,k[2]);for(let i=0;i<N;i++)temp[i]=y[i]+h*k[2][i];
    this._environmentStage=3;this._derivative(temp,this.time+h,k[3]);for(let i=0;i<N;i++)y[i]+=h/6*(k[0][i]+2*k[1][i]+2*k[2][i]+k[3][i]);
    this.r.fromArray(y,0);this.v.fromArray(y,3);this.attitude.fromArray(y,6).normalize();this.omega.fromArray(y,10);this.fuelKg=Math.max(0,y[13]);this.time+=h;this.externalImpulseNs.fromArray(y,14);this.externalAngularImpulseNms.fromArray(y,17);this.externalWorkJ=y[20];this.externalDissipatedJ=y[21];
    this.contactImpulseNs.fromArray(y,22);this.contactAngularImpulseNms.fromArray(y,25);this.contactWorkJ=y[28];this.contactDissipatedJ=y[29];
    const er=this._environmentRates,weight=h/6;
    for(let i=0;i<5;i++){
      const increment=weight*(er[i]+2*er[5+i]+2*er[10+i]+er[15+i]);
      if(i<3)this.environmentImpulseNs.setComponent(i,this.environmentImpulseNs.getComponent(i)+increment);
      else if(i===3)this.environmentWorkJ+=increment;else this.environmentDissipatedJ+=increment;
    }
    this.consumedKg+=this.massFlowKgS*h;this.mainImpulseNs+=this.mainForceN*h;this.rcsImpulseNs+=this.rcs.totalThrustN*h;
    this.#revision++;
    this.#journalWriter?.end(k,y,this.time);
    if(this.#captureSteps){
      for(let j=0;j<4;j++)this.#stepData.set(k[j],(j+1)*N);this.#stepData.set(y,5*N);this.#stepEndS=this.time;this.#stepSerial++;
      this.#stepAvailable=h>0&&this.#stepEndS>this.#stepStartS&&Number.isFinite(this.#stepEndS)&&this.#stepData.every(Number.isFinite);this.#stepReason=this.#stepAvailable?'last-accepted-rk4-substep':'nonfinite-or-unrepresentable-substep';
    }
  }
  /** Pilot-time steps only. Caller must handle time warp/jumps explicitly; silently
   * clipping elapsed time would corrupt rendezvous and propellant accounting. */
  step(dt) {
    if(!this.initialized)throw new Error('Vehicle must be initialized before stepping');
    if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Pilot step must be0..1s; time warp is not yet implemented');
    let left=dt;while(left>0) {
      if(this.fuelKg<1e-10)this.fuelKg=0;this._actuators();let h=Math.min(left,this.maxStepS);
      if(this.massFlowKgS>0)h=Math.min(h,this.fuelKg/this.massFlowKgS);
      this._integrate(h);left-=h;
    }
    if(dt>0&&this.fuelKg<1e-10){this.fuelKg=0;this._actuators();}
    return dt;
  }
  /** Explicit synchronous free-flight gate. The assessor reads the pending
   * trial and returns exactly true to accept; every other value/throw rejects.
   * Each accepted RK4/fuel-boundary prefix is published once. On failure the
   * caller must reconcile its clock to time before presenting the world.
   * No default collider, force response or external-owner replay is installed. */
  stepTrial(dt, assess){
    if(!this.initialized||!Number.isFinite(dt)||dt<0||dt>1||typeof assess!=='function')throw new RangeError('Invalid gated pilot step');
    let left=dt;
    while(left>0){
      const serial=this.prepareTrialStep(Math.min(left,this.maxStepS),true),h=this.#trialH;
      try{
        const decision=assess(this,serial);
        if(decision!==true)throw new Error(typeof decision==='string'?decision:'Free-flight trial rejected by its assessor');
        if(!this.commitTrialStep(serial))throw new Error('Free-flight trial became stale before acceptance');
      }catch(error){this.discardTrialStep(serial);throw error;}
      left-=h;
    }
    return dt;
  }
}
