import { Matrix4, Quaternion, Vector3 } from 'three';
import { BoundedActuator } from './BoundedActuator.js';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';
import {CommonRoomLightsModel} from '../station/systems/CommonRoomLightsModel.js';

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const toward=(x,target,amount)=>x+clamp(target-x,-amount,amount);
const closed=a=>a.position===0&&a.velocity===0;
const opened=a=>a.position===1&&a.velocity===0;
// Isothermal ideal-air proxy, 293 K: short coupling only; the long tunnel stays pressurised.
const AIR_RT=287*293,AIR_VOLUME=.85,AIR_BANK_VOLUME=2,AIR_FILL_KPA_S=8,AIR_RECOVER_END_KPA=.1;
const COMPRESSOR_WATTS=20000,COMPRESSOR_EFFICIENCY=.6;

/** Single owner of TelescopeDrive.update. Angles/rates are radians, positions metres, power W.
 * The common transform is T(pivot) Rz(baseRoll) Ry(actualAz) Rx(actualEl); optical trim is NOT a crew rotation.
 * Servos are prescribed kinematics with assumed inertia/work accounting, not coupled station dynamics.
 * Caller must validate the swept geometry and call setClearanceBlocked before an unsafe command. */
export class GondolaController {
  constructor(drive,options={}) {
    if(!drive||typeof drive.update!=='function')throw new TypeError('A TelescopeDrive is required');
    if(!Number.isFinite(drive.actualAz)||!Number.isFinite(drive.actualEl)
      ||Math.abs(drive.actualAz)>L.parkAngleTolerance||Math.abs(drive.actualEl)>L.parkAngleTolerance
      ||Math.abs(drive.azVelocity)>L.parkSpeedTolerance||Math.abs(drive.elVelocity)>L.parkSpeedTolerance)
      throw new RangeError('Attach the occupied-gondola controller only to a stationary parked drive');
    this.drive=drive;
    // Whole occupied gondola has slower, narrower limits than the old unoccupied instrument.
    drive.minAz=L.minAz;drive.maxAz=L.maxAz;drive.minEl=L.minEl;drive.maxEl=L.maxEl;
    drive.maxSpeed=L.maxSpeed;drive.maxAcceleration=L.maxAcceleration;
    this.hatches={station:new BoundedActuator(0,0,1,L.hatchSpeed,L.hatchAcceleration),
      gondola:new BoundedActuator(0,0,1,L.hatchSpeed,L.hatchAcceleration)};
    this.chair=new BoundedActuator(0,0,Math.PI/2,.8,1.2);
    this.bridge=new BoundedActuator(0,0,1,L.bridge.speedMps/L.bridge.stroke,L.bridge.accelerationMps2/L.bridge.stroke);
    this.state='PARKED';this.reason='';this.crewSeated=false;this.restrained=false;this.dockCaptured=false;
    this.pressureKpa=L.pressureKpa;this.stationPressureKpa=L.pressureKpa;
    this.bridgePressureKpa=0;this.bridgeChamberM3=AIR_VOLUME;this.pumpWatts=0;
    this.mainPower=options.mainPower!==false;this.backupEnabled=options.backupEnabled!==false;
    this.resources={backupWh:L.resources.backupWh,oxygenKg:L.resources.oxygenKg,co2CapacityKg:L.resources.co2CapacityKg,
      sessionSeconds:0,sessionRemainingSeconds:L.resources.maxSessionSeconds,manualEnergyJ:0,
      motorWorkJ:0,brakeDissipationJ:0,electricalWh:0,consumptionWatts:0,exhausted:false,
      airbankKg:20,airDrawnKg:0,airRecoveredKg:0,airLostKg:0,compressorWorkJ:0};
    this.cabinLights=new CommonRoomLightsModel({fixtureCount:2});
    this.cabinLights.supplyPower=this.powered;
    this._fullCabinLightWatts=this.cabinLights.requestedWatts;
    this._lightSupply={supplyPower:this.powered};
    this.reactionTorqueStation=new Vector3();this.angularVelocityStation=new Vector3();
    this.matrix=new Matrix4();this.inverseMatrix=new Matrix4();this.quaternion=new Quaternion();
    this.baseQuaternion=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),L.baseRoll);
    this.pivot=new Vector3().fromArray(L.pivot);this._one=new Vector3(1,1,1);
    this._x=new Vector3(1,0,0);this._y=new Vector3(0,1,0);this._q=new Quaternion();this._offset=new Vector3();
    this._eye=new Vector3().fromArray(L.seatEye);this._timer=0;this._returnRequested=false;
    this._clearanceBlocked=false;this._clearanceReason='';this.skippedTimeS=0;
    if(options.initialDocked){
      // Initial assembled standby configuration, not a commanded motion or free supply of air.
      const air=this.stationPressureKpa*1000*AIR_VOLUME/AIR_RT;
      this.resources.airbankKg-=air;this.resources.airDrawnKg+=air;
      this.bridgePressureKpa=this.stationPressureKpa;this.dockCaptured=true;this.state='BOARDING';
      this.bridge.position=this.bridge.target=1;
      for(const hatch of [this.hatches.station,this.hatches.gondola])hatch.position=hatch.target=1;
    }
    this.drive.setBlocked(true,'gondola-docked');this._syncTransform();
  }
  get hatchFraction(){return Math.min(this.hatches.station.position,this.hatches.gondola.position);}
  get bridgeFraction(){return this.bridge.position;}
  get airbankKg(){return this.resources.airbankKg;}
  get airbankPressureKpa(){return this.resources.airbankKg*AIR_RT/(AIR_BANK_VOLUME*1000);}
  get reservoiredAirKg(){return this.resources.airRecoveredKg;}
  get parked(){const d=this.drive;return Math.abs(d.actualAz)<L.parkAngleTolerance&&Math.abs(d.actualEl)<L.parkAngleTolerance
    &&Math.abs(d.azVelocity)<L.parkSpeedTolerance&&Math.abs(d.elVelocity)<L.parkSpeedTolerance;}
  get canBoard(){return this.state==='BOARDING'&&this.parked&&this.dockCaptured&&opened(this.bridge)
    &&opened(this.hatches.station)&&opened(this.hatches.gondola)
    &&Math.abs(this.bridgePressureKpa-this.stationPressureKpa)<=L.pressureToleranceKpa
    &&Math.abs(this.pressureKpa-this.stationPressureKpa)<=L.pressureToleranceKpa;}
  get canRotate(){return (this.state==='READY'||this.state==='RETURNING'||this.state==='STOPPING')
    &&!this.dockCaptured&&closed(this.bridge)
    &&closed(this.hatches.station)&&closed(this.hatches.gondola)&&!this._clearanceBlocked;}
  get powered(){return this.mainPower||(this.backupEnabled&&this.resources.backupWh>0);}
  get cabinLightOutput(){return this.powered?this.cabinLights.outputFraction:0;}
  requestBoard(){
    if(this.canBoard)return true;
    // A camera/menu change must not cancel an already safe mechanical preparation.
    if(!this.crewSeated&&['DOCK_EXTENDING','DOCK_CAPTURING','EQUALIZING','HATCHES_OPENING'].includes(this.state))return true;
    if(this.crewSeated)return this.requestReturn();
    if(!this.parked||this.state!=='PARKED'){this.reason='park-required';return false;}
    if(!this.powered){this.reason='power-required';return false;}
    this.reason='';this._setState('DOCK_EXTENDING');return true;
  }
  requestCloseCabin(){
    if(!this.canBoard||this.crewSeated||!this.powered)return false;
    this._returnRequested=false;this.reason='';this._setState('CLOSING_FOR_SEAT');return true;
  }
  setCrewSeated(seated){this.crewSeated=!!seated;return true;}
  setRestrained(restrained){this.restrained=!!restrained&&this.crewSeated;return true;}
  requestObserve(){
    if(this.state==='READY')return true;
    if(this.state==='STOPPED'&&!this._clearanceBlocked&&this.powered){this._returnRequested=false;this.reason='';this.drive.manual(0,0);this._setState('READY');return true;}
    if(!this.canBoard||!this.powered)return false;
    this.reason='';this._returnRequested=false;this.resources.sessionSeconds=0;
    this._setState('HATCHES_CLOSING');return true;
  }
  requestReturn(){
    this._returnRequested=true;
    if(this.canBoard)return true;
    if(['CLOSING_FOR_SEAT','SEALED_FOR_SEAT','CHAIR_ALIGNING','CHAIR_EXIT'].includes(this.state)){
      if(this.state==='SEALED_FOR_SEAT'||this.state==='CHAIR_ALIGNING')this._setState('CHAIR_EXIT');
      return true;
    }
    if(this.state==='BRIDGE_RECOVERING'||this.state==='DOCK_RELEASING'){
      this._setState('EQUALIZING');return true;
    }
    if(this.state==='READY'||this.state==='STOPPED'||this.state==='STOPPING'){
      this.drive.park();this._setState('RETURNING');return true;
    }
    // Closing/release/retraction finish safely before parking and extending again.
    return this.state==='RETURNING'||this.state==='HATCHES_CLOSING'||this.state==='DOCK_RELEASING'
      ||this.state==='BRIDGE_RETRACTING'||this.state==='DOCK_EXTENDING'||this.state==='DOCK_CAPTURING'
      ||this.state==='EQUALIZING'||this.state==='HATCHES_OPENING';
  }
  /** Only the explicit player recovery/teleport path may release a crew member away from the dock.
   * The vacated machine still parks and docks with its actual bounded pose; this never teleports it. */
  releaseCrewForRecovery(){
    this.crewSeated=false;this.restrained=false;this.reason='crew-recovery';
    this.requestReturn();return true;
  }
  evacuateForRecovery(){return this.releaseCrewForRecovery();}
  emergencyStop(){
    this.reason='emergency-stop';this._returnRequested=false;
    if(this.state==='READY'||this.state==='RETURNING'){
      this.drive.manual(0,0);this._setState('STOPPING');
    }
  }
  setPower(main,backup=this.backupEnabled){
    this.mainPower=!!main;this.backupEnabled=!!backup;
    if(!this.mainPower&&this.crewSeated){this.reason='backup-return';this.requestReturn();}
  }
  setClearanceBlocked(blocked,reason='clearance'){
    this._clearanceBlocked=!!blocked;this._clearanceReason=blocked?reason:'';
  }
  /** Continual crank effort, not an instantaneous rescue. Human input is capped at 100 W.
   * The small energy buffer powers manual axis return only; optical motors remain frozen. */
  crankReturn(dt){
    if(!this.crewSeated||!this.restrained||!Number.isFinite(dt)||dt<=0)return false;
    this.resources.manualEnergyJ=Math.min(1000,this.resources.manualEnergyJ+L.resources.manualInputWatts*Math.min(dt,L.maxFrameStep));
    this.requestReturn();return true;
  }
  update(dt){
    if(!Number.isFinite(dt)||dt<=0)return this;
    const elapsed=Math.min(dt,L.maxFrameStep);this.skippedTimeS+=Math.max(0,dt-elapsed);
    const steps=Math.ceil(elapsed/L.integrationStep),h=elapsed/steps;
    for(let i=0;i<steps;i++)this._step(h);
    this._syncTransform();return this;
  }
  _setState(state){this.state=state;this._timer=0;}
  _step(h){
    const d=this.drive,r=this.resources;
    this.pumpWatts=0;
    if((this.crewSeated||this.crewPresent)&&!this.canBoard){
      r.sessionSeconds+=h;r.sessionRemainingSeconds=Math.max(0,L.resources.maxSessionSeconds-r.sessionSeconds);
      r.oxygenKg=Math.max(0,r.oxygenKg-L.resources.oxygenKgPerS*h);
      r.co2CapacityKg=Math.max(0,r.co2CapacityKg-L.resources.co2KgPerS*h);
      if(r.sessionRemainingSeconds===0||r.oxygenKg<L.resources.returnReserveOxygenKg
        ||r.co2CapacityKg<L.resources.returnReserveCo2Kg||(!this.mainPower&&r.backupWh<L.resources.returnReserveWh)){
        this.reason='session-reserve';this.requestReturn();
      }
    }
    r.exhausted=r.oxygenKg===0||r.co2CapacityKg===0;
    if(this.powered)this._sequence(h);
    else if(r.manualEnergyJ>0){
      // A continued crank can operate the screw bridge/latch/hatch gear after axis return.
      // Their 40 W manual load is a declared lumped proxy, not a detailed pressure-seal mechanism.
      this._sequence(h);r.manualEnergyJ=Math.max(0,r.manualEnergyJ-40*h);
    }
    const oldAzV=d.azVelocity,oldElV=d.elVelocity;
    const permit=this.canRotate;
    if(this._clearanceBlocked){this.reason=this._clearanceReason;}
    // Unexpected physical interlock is a hard mechanical constraint, not a motor braking claim.
    if(!permit){
      d.setBlocked(true,this._clearanceReason||'gondola-interlock');
    }else d.setBlocked(false);
    if(this.state==='RETURNING')d.park();
    if(this.state==='STOPPING')d.manual(0,0);
    d.independentOptics=true;d.opticalEnabled=closed(this.hatches.station)&&closed(this.hatches.gondola)&&closed(this.bridge)&&!this.dockCaptured;
    if(this.powered)d.update(h);
    else {
      this._unpoweredAxes(h,permit&&this.state==='RETURNING'&&r.manualEnergyJ>0);
      // update(0) synchronises attitude/optical ray without moving unpowered optical mechanisms.
      d.update(0);
    }
    const tauAz=L.inertiaAzKgM2*(d.azVelocity-oldAzV)/h,tauEl=L.inertiaElKgM2*(d.elVelocity-oldElV)/h;
    const meanAzV=(oldAzV+d.azVelocity)*.5,meanElV=(oldElV+d.elVelocity)*.5;
    const azWork=tauAz*meanAzV*h,elWork=tauEl*meanElV*h;
    const inputWork=Math.max(0,azWork)+Math.max(0,elWork);
    r.motorWorkJ+=inputWork;r.brakeDissipationJ+=Math.max(0,-azWork)+Math.max(0,-elWork);
    this.reactionTorqueStation.set(-Math.cos(d.actualAz)*tauEl,-tauAz,Math.sin(d.actualAz)*tauEl);
    const motorActive=Math.abs(d.azVelocity)+Math.abs(d.elVelocity)>1e-6;
    this._lightSupply.supplyPower=this.powered;this.cabinLights.update(h,this._lightSupply);
    // The existing nominal20/220 W budgets include the two full-output lamps.
    // Replace that component, never charge the lamp ledger a second time.
    r.consumptionWatts=this.powered?(this.crewSeated?L.resources.baseWatts:20)
      -this._fullCabinLightWatts+this.cabinLights.powerWatts
      +(motorActive?L.resources.motorIdleWatts:0)+inputWork/(h*L.resources.motorEfficiency)+this.pumpWatts:0;
    const wh=r.consumptionWatts*h/3600;r.electricalWh+=wh;
    if(!this.mainPower&&this.backupEnabled)r.backupWh=Math.max(0,r.backupWh-wh);
    if(this.state==='RETURNING'&&this.parked&&!this._clearanceBlocked)this._setState('DOCK_EXTENDING');
    if(this.state==='STOPPING'&&Math.abs(d.azVelocity)+Math.abs(d.elVelocity)<1e-7)this._setState('STOPPED');
  }
  _sequence(h){
    const a=this.hatches.station,b=this.hatches.gondola;
    switch(this.state){
      case 'DOCK_EXTENDING':
        if(!this.parked||!closed(a)||!closed(b)){this.reason='park-and-seal-required';break;}
        this.bridge.command(1);this.bridge.step(h);
        if(opened(this.bridge))this._setState('DOCK_CAPTURING');break;
      case 'DOCK_CAPTURING':
        if(!this.parked||!opened(this.bridge))break;
        this._timer+=h;if(this._timer>=L.captureSeconds){this.dockCaptured=true;this._setState('EQUALIZING');}break;
      case 'EQUALIZING':
        if(!this.dockCaptured||!this.parked||!closed(a)||!closed(b))break;
        this._fillBridgeAir(h);
        if(Math.abs(this.pressureKpa-this.stationPressureKpa)>L.pressureToleranceKpa){this.reason='cabin-pressure-mismatch';break;}
        if(Math.abs(this.bridgePressureKpa-this.stationPressureKpa)<=.01)this._setState('HATCHES_OPENING');break;
      case 'HATCHES_OPENING':
        if(!this.dockCaptured||!this.parked||!opened(this.bridge)
          ||Math.abs(this.pressureKpa-this.stationPressureKpa)>L.pressureToleranceKpa)break;
        if(Math.abs(this.bridgePressureKpa-this.stationPressureKpa)>L.pressureToleranceKpa)break;
        a.command(1);b.command(1);a.step(h);b.step(h);
        if(opened(a)&&opened(b))this._setState('BOARDING');break;
      case 'CHAIR_EXIT':
        this.chair.command(Math.PI/2);this.chair.step(h);
        if(this.chair.position===Math.PI/2&&this.chair.velocity===0)this._setState('HATCHES_OPENING');break;
      case 'CLOSING_FOR_SEAT':
        a.command(0);b.command(0);a.step(h);b.step(h);
        if(closed(a)&&closed(b))this._setState(this._returnRequested?'CHAIR_EXIT':'SEALED_FOR_SEAT');break;
      case 'CHAIR_ALIGNING':
        if(!this.crewSeated||!this.restrained||!closed(a)||!closed(b))break;
        this.chair.command(0);this.chair.step(h);
        if(this.chair.position===0&&this.chair.velocity===0)this._setState('BRIDGE_RECOVERING');break;
      case 'HATCHES_CLOSING':
        a.command(0);b.command(0);a.step(h);b.step(h);
        if(closed(a)&&closed(b))this._setState(this._returnRequested?'EQUALIZING':'BRIDGE_RECOVERING');break;
      case 'BRIDGE_RECOVERING':
        if(!closed(a)||!closed(b)||!this.dockCaptured)break;
        this._recoverBridgeAir(h);
        if(this.bridgePressureKpa<=AIR_RECOVER_END_KPA+1e-8)this._setState('DOCK_RELEASING');break;
      case 'DOCK_RELEASING':
        if(!closed(a)||!closed(b)||this.bridgePressureKpa>.5)break;
        this._timer+=h;if(this._timer>=L.releaseSeconds){
          // The small residual escapes when the disconnected sleeve opens to vacuum; it is counted.
          this.resources.airLostKg+=this.bridgePressureKpa*1000*AIR_VOLUME/AIR_RT;this.bridgePressureKpa=0;
          this.dockCaptured=false;this._setState('BRIDGE_RETRACTING');
        }break;
      case 'BRIDGE_RETRACTING':
        if(!closed(a)||!closed(b)||this.dockCaptured)break;
        this.bridge.command(0);this.bridge.step(h);
        if(closed(this.bridge)){this._setState(this._returnRequested?'RETURNING':'READY');if(this._returnRequested)this.drive.park();else this.drive.manual(0,0);}break;
    }
  }
  _fillBridgeAir(h){
    const r=this.resources,p=this.bridgePressureKpa,bankP=this.airbankPressureKpa;
    const delta=Math.min(AIR_FILL_KPA_S*h,Math.max(0,this.stationPressureKpa-p));
    // A valve cannot push gas uphill or create a fresh supply after the finite airbank is depleted.
    const equilibriumKg=Math.max(0,(bankP-p)*1000/(AIR_RT*(1/AIR_BANK_VOLUME+1/AIR_VOLUME)));
    const mass=Math.min(delta*1000*AIR_VOLUME/AIR_RT,r.airbankKg,equilibriumKg);
    r.airbankKg-=mass;r.airDrawnKg+=mass;this.bridgePressureKpa+=mass*AIR_RT/(1000*AIR_VOLUME);
    if(mass<=1e-12&&p<this.stationPressureKpa-L.pressureToleranceKpa)this.reason='airbank-depleted';
  }
  _recoverBridgeAir(h){
    if(!this.powered)return;
    const r=this.resources,p=this.bridgePressureKpa;
    const requested=Math.max(0,Math.min(AIR_FILL_KPA_S*h,p-AIR_RECOVER_END_KPA))*1000*AIR_VOLUME/AIR_RT;
    if(requested<=0)return;
    // Conservative outlet/inlet pressures bound isothermal compressor work for this substep.
    const inlet=Math.max(AIR_RECOVER_END_KPA,p-requested*AIR_RT/(1000*AIR_VOLUME));
    const outlet=(r.airbankKg+requested)*AIR_RT/(1000*AIR_BANK_VOLUME);
    const joulesPerKg=AIR_RT*Math.max(0,Math.log(Math.max(1,outlet/inlet)))/COMPRESSOR_EFFICIENCY;
    const mass=Math.min(requested,COMPRESSOR_WATTS*h/Math.max(joulesPerKg,1));
    const work=mass*joulesPerKg;
    r.airbankKg+=mass;r.airRecoveredKg+=mass;r.compressorWorkJ+=work;
    this.bridgePressureKpa=Math.max(AIR_RECOVER_END_KPA,p-mass*AIR_RT/(1000*AIR_VOLUME));
    this.pumpWatts=work/h;
  }
  _unpoweredAxes(h,cranking){
    const d=this.drive,r=this.resources;
    const oldEnergy=.5*(L.inertiaAzKgM2*d.azVelocity*d.azVelocity+L.inertiaElKgM2*d.elVelocity*d.elVelocity);
    for(let axis=0;axis<2;axis++){
      const pos=axis?'actualEl':'actualAz',vel=axis?'elVelocity':'azVelocity';
      const acceleration=cranking?L.manualMaxAcceleration:L.maxAcceleration;
      const wanted=cranking?Math.sign(-d[pos])*Math.min(L.manualMaxSpeed,Math.abs(d[pos])*3,Math.sqrt(2*acceleration*Math.abs(d[pos]))):0;
      const next=toward(d[vel],wanted,acceleration*h);
      d[pos]=clamp(d[pos]+(d[vel]+next)*.5*h,axis?L.minEl:L.minAz,axis?L.maxEl:L.maxAz);d[vel]=next;
      if(Math.abs(d[pos])<1e-8&&Math.abs(d[vel])<acceleration*h){d[pos]=0;d[vel]=0;}
    }
    if(cranking){
      const energy=.5*(L.inertiaAzKgM2*d.azVelocity*d.azVelocity+L.inertiaElKgM2*d.elVelocity*d.elVelocity);
      const friction=50*(Math.abs(d.azVelocity)+Math.abs(d.elVelocity))*h;
      r.manualEnergyJ=Math.max(0,r.manualEnergyJ-(Math.max(0,energy-oldEnergy)+friction)/.5);
    }
  }
  _syncTransform(){
    const d=this.drive;
    this.quaternion.setFromAxisAngle(this._y,d.actualAz).multiply(this._q.setFromAxisAngle(this._x,d.actualEl));
    this.quaternion.premultiply(this.baseQuaternion);
    this.matrix.compose(this.pivot,this.quaternion,this._one);this.inverseMatrix.copy(this.matrix).invert();
    this.angularVelocityStation.set(Math.cos(d.actualAz)*d.elVelocity,d.azVelocity,-Math.sin(d.actualAz)*d.elVelocity).applyQuaternion(this.baseQuaternion);
  }
  pointToStation(local,out){return out.copy(local).applyMatrix4(this.matrix);}
  pointToLocal(station,out){return out.copy(station).applyMatrix4(this.inverseMatrix);}
  pointVelocity(local,out){
    this._offset.copy(local).applyQuaternion(this.quaternion);
    return out.crossVectors(this.angularVelocityStation,this._offset);
  }
  seatPose(outPosition,outQuaternion,outVelocity){
    this.pointToStation(this._eye,outPosition);outQuaternion.copy(this.quaternion);
    if(outVelocity)this.pointVelocity(this._eye,outVelocity);
    return outPosition;
  }
}
