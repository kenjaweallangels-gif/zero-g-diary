import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';
const DEG=180/Math.PI;
const finite3=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const unitQ=q=>finite3(q)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<1e-6;

/** Read-only cockpit sample, at the vehicle's accepted physical time. The
 * interface point is offset from CoM: include both omega cross offset terms.
 * No call to capture.ready(), no change to guidance, fuel, clock or live Orbit.
 * All vectors and the caller's output are retained across samples. */
export class PilotTelemetry{
  constructor(flight,{dockOffsetM=flight?.capture?.config.offsetM??4}={}){
    if(typeof flight?.readDockState!=='function'||!flight.vehicle||!Number.isFinite(dockOffsetM)||dockOffsetM<=0)throw new TypeError('Physical flight and docking offset are required');
    this.flight=flight;this.dockOffsetM=dockOffsetM;this._pose=new DockPortState();
    this._offset=new Vector3();this._targetOffset=new Vector3();this._delta=new Vector3();this._velocity=new Vector3();this._omega=new Vector3();this._targetOmega=new Vector3();this._scratch=new Vector3();this._inverse=new Quaternion();this._drift=new Vector3();this._forward=new Vector3();this._right=new Vector3();this._up=new Vector3();
  }
  sample(out){
    const f=this.flight,v=f.vehicle,p=this._pose;
    out.valid=false;out.time=v.time;out.phase=f.phase;out.mode=v.mode;out.returnActive=!!f.returnGuide?.active;
    out.fuelKg=v.fuelKg;out.massKg=v.massKg;out.mainForceN=v.mainForceN;out.rcsThrustN=v.rcs.totalThrustN;out.flowKgS=v.massFlowKgS;out.throttle=v.throttle;
    out.rangeM=out.axialM=out.rightM=out.upM=out.closingMps=out.lateralMps=out.angleDeg=out.relativeRateDegS=NaN;
    out.rightMps=out.upMps=out.axialMps=out.nosePitchDeg=out.noseYawDeg=out.bankDeg=NaN;
    try{
      if(!Number.isFinite(v.time)||Math.abs(v.time-f.time)>1e-8||!finite3(v.r)||!finite3(v.v)||!finite3(v.omega)||!unitQ(v.attitude))return out;
      // Poison all provider outputs to reject a partial/stale write as well as
      // a thrown provider. A successful later sample may recover the display.
      p.r.set(NaN,NaN,NaN);p.v.set(NaN,NaN,NaN);p.attitude.set(NaN,NaN,NaN,NaN);p.omegaBody.set(NaN,NaN,NaN);p.outwardEci.set(NaN,NaN,NaN);
      f.readDockState(v.time,p);
      if(!finite3(p.r)||!finite3(p.v)||!finite3(p.omegaBody)||!unitQ(p.attitude)||!finite3(p.outwardEci)||Math.abs(p.outwardEci.lengthSq()-1)>1e-6)return out;
      this._offset.set(0,0,-this.dockOffsetM).applyQuaternion(v.attitude);
      this._targetOffset.set(0,0,-this.dockOffsetM).applyQuaternion(p.attitude);
      this._omega.copy(v.omega).applyQuaternion(v.attitude);this._targetOmega.copy(p.omegaBody).applyQuaternion(p.attitude);
      this._delta.subVectors(v.r,p.r).multiplyScalar(1000).add(this._offset).sub(this._targetOffset);
      this._velocity.subVectors(v.v,p.v).multiplyScalar(1000).add(this._scratch.crossVectors(this._omega,this._offset)).sub(this._scratch.crossVectors(this._targetOmega,this._targetOffset));
      out.rangeM=this._delta.length();out.closingMps=-this._velocity.dot(p.outwardEci);
      out.lateralMps=this._scratch.copy(this._velocity).addScaledVector(p.outwardEci,out.closingMps).length();
      this._inverse.copy(p.attitude).invert();
      // Offset rates in the rotating port axes differ from the instantaneous
      // relative interface velocity. A co-rotating offset must show zero drift.
      this._drift.copy(this._velocity).sub(this._scratch.crossVectors(this._targetOmega,this._delta)).applyQuaternion(this._inverse);
      out.rightMps=this._drift.x;out.upMps=this._drift.y;out.axialMps=this._drift.z;
      this._delta.applyQuaternion(this._inverse);out.axialM=this._delta.z;out.rightM=this._delta.x;out.upM=this._delta.y;
      this._forward.set(0,0,-1).applyQuaternion(v.attitude).applyQuaternion(this._inverse);
      out.nosePitchDeg=Math.asin(Math.max(-1,Math.min(1,this._forward.y)))*DEG;
      out.noseYawDeg=Math.hypot(this._forward.x,this._forward.z)>1e-9?Math.atan2(this._forward.x,-this._forward.z)*DEG:NaN;
      // YXZ pointing chart in the actual rotating port frame. Right bank means
      // body +X below the port horizon; roll/yaw are undefined at a pointing pole.
      this._right.set(1,0,0).applyQuaternion(v.attitude).applyQuaternion(this._inverse);
      this._up.set(0,1,0).applyQuaternion(v.attitude).applyQuaternion(this._inverse);
      out.bankDeg=Math.hypot(this._right.y,this._up.y)>1e-9?Math.atan2(-this._right.y,this._up.y)*DEG:NaN;
      out.angleDeg=v.attitude.angleTo(p.attitude)*DEG;out.relativeRateDegS=this._omega.sub(this._targetOmega).length()*DEG;
      out.valid=true;
    }catch{ /* A display failure never changes the physical flight. */ }
    return out;
  }
}
