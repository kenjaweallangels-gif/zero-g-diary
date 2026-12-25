import {createReusableStationProxyMotionWindow} from './StationProxyMotionWindow.js';
import {RigidSurfaceField} from './RigidSurfaceField.js';
import {RigidSolidClassifier} from './RigidSolidClassifier.js';
import {BoundedProxyIntervalExclusion} from './BoundedProxyIntervalExclusion.js';
import {StationStepPartition} from './StationStepPartition.js';
import {ExclusionWorkBudget} from './ExclusionWorkBudget.js';

/** Ordinary source-flight owner of the existing numerical station exclusion.
 * Only a clear pending step may publish pose, fuel and time. A possible contact
 * or an unresolved query pauses at the accepted prefix; neither is a solved
 * impact. Attached/capture constraints and visiting ships remain separate. */
export class PilotStationClearance {
  constructor({app,flight,hardware}={}){
    if(!app?.ready||app.pilotContext?.flight!==flight||flight.phase!=='docked'||flight.freeStepGateActive||!hardware?.isObject3D)throw new Error('Station clearance requires the actual initially docked flight');
    this.app=app;this.flight=flight;this.surface=this.solid=this.partition=this.window=null;this.active=false;this.disposed=false;this.frame=-1;this.checks=0;this.clearedChecks=0;this.status='arming';this.message='';this.detail='';this.minimumClearanceM=Infinity;this.checkedTrialSerial=0;this.partitionInfo={};this.windowInfo={};
    // These are finite operation limits shared by every microstep of a frame,
    // using the previously checked ample-quota configuration, not an FPS claim.
    this.budget=new ExclusionWorkBudget({fieldQueries:100000,seeds:100000,triangleTests:1000000,fieldNodes:10000000,primitiveWork:10000000,reserveFieldWork:true});
    this._assess=(vehicle,serial)=>this.assess(vehicle,serial);
    try{
      this.surface=new RigidSurfaceField(hardware,{maxQueries:300000,maxTriangleDepth:26,paddingM:1e-7,triangleCacheSlots:4096,rootRefinementSlots:1024,shareProxyFieldGuards:true});
      this.solid=new RigidSolidClassifier(this.surface,{projectionBounds:true});
      this.assessor=new BoundedProxyIntervalExclusion(this.solid,{reuseBoundary:true,shareCertifiedFieldGuards:true,shareWindowFieldGuard:true,shareWindowEntryGuards:true,reuseSurfaceTriangles:true,reuseSurfaceRootRefinement:true});
      this.partition=new StationStepPartition({step:flight.vehicle,trajectory:app.orbit.maneuver,trial:true,reusable:true});
      this.window=createReusableStationProxyMotionWindow({station:app.station,observatory:app.observatory,startTimeS:app.orbit.simTime,endTimeS:app.orbit.simTime+1/120,frameId:app.frameCount,fieldOptions:{cacheFixedBounds:true,prismBounds:true,boxBounds:true,nodeIntervals:true,boxKernel:true,prismKernel:true,nearestCandidate:true}});
      flight.claimFreeStepGate(this,this._assess);this.active=true;this.status='armed';
    }catch(error){this._disposeResources();throw error;}
  }
  _refuse(detail){this.status='halted';this.detail=String(detail);this.message='Свободный путь корабля не подтверждён. Полёт приостановлен.';return this.message;}
  assess(vehicle,serial){
    this.checks++;
    if(!this.active||this.disposed||vehicle!==this.flight.vehicle||!vehicle.isTrialStepCurrent(serial))return this._refuse('invalid-flight-trial');
    try{
      const a=this.app;
      if(this.frame!==a.frameCount){
        if(!this.window.refresh(a.frameCount,a.orbit.simTime,a.time.sim))return this._refuse(this.window.writeInfo(this.windowInfo).reason);
        if(!this.budget.begin(a.frameCount))return this._refuse('work-frame-did-not-advance');
        this.frame=a.frameCount;
      }
      if(!this.partition.refresh()||this.partition.sourceSerial!==serial)return this._refuse(this.partition.writeInfo(this.partitionInfo).reason);
      const info=this.partition.writeInfo(this.partitionInfo);
      if(info.status!=='resolved')return this._refuse(info.reason);
      for(let i=0;i<info.count;i++){
        const interval=this.partition.interval(i);
        if(!interval||interval.sourceSerial!==serial)return this._refuse('missing-current-trial-span');
        const result=this.assessor.query(this.window,interval,.001,this.budget,this.window.revision,interval.revision);
        if(result.status!=='clear-bounded-proxy-window')return this._refuse(result.reason);
        this.minimumClearanceM=Math.min(this.minimumClearanceM,result.clearanceLowerBoundM);
      }
      if(!vehicle.isTrialStepCurrent(serial))return this._refuse('trial-changed-before-clearance-return');
      this.checkedTrialSerial=serial;this.clearedChecks++;this.status='clear';return true;
    }catch(error){return this._refuse(error?.message||error);}
  }
  writeInfo(out){
    if(!out||typeof out!=='object')throw new TypeError('Caller-owned station clearance info required');
    out.active=this.active;out.status=this.status;out.message=this.message;out.detail=this.detail;out.frame=this.frame;out.checks=this.checks;out.clearedChecks=this.clearedChecks;out.checkedTrialSerial=this.checkedTrialSerial;out.minimumClearanceM=this.minimumClearanceM;return out;
  }
  _disposeResources(){this.partition?.dispose();this.window?.dispose();this.solid?.dispose();this.surface?.dispose();this.disposed=true;}
  dispose(){
    if(this.disposed)return;
    if(this.flight.phase!=='docked')throw new Error('A free or capturing craft must retain its station clearance owner');
    if(this.active&&!this.flight.releaseFreeStepGate(this))throw new Error('Station clearance lost its flight gate');
    this.active=false;this._disposeResources();this.status='disposed';
  }
}
