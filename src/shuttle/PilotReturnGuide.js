import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';
const refused=(code,message)=>Object.assign(new Error(message),{returnGuideCode:code});

/** Authored local corridor assist, not an orbital transfer planner or obstacle
 * avoidance. Commands use the existing finite RCS/mass/fuel and rate-tracked torque;
 * no position, velocity, orientation or clock is assigned by the guide. */
export class PilotReturnGuide{
  constructor({vehicle,readDockState,readSafe,maxAxialM=1000,standOffM=.02}){if(!Number.isFinite(maxAxialM)||maxAxialM<=0||maxAxialM>1000||!Number.isFinite(standOffM)||standOffM<0||standOffM>=maxAxialM)throw new RangeError('Finite local approach limit must be0..1000m and contain the nonnegative stand-off');Object.defineProperty(this,'maxAxialM',{value:maxAxialM,enumerable:true});Object.defineProperty(this,'standOffM',{value:standOffM,enumerable:true});this.vehicle=vehicle;this.readDockState=readDockState;this.readSafe=readSafe;this.active=false;this.reason='';this.reasonCode='';this._pose=new DockPortState();this._position=new Vector3();this._velocity=new Vector3();this._command=new Vector3();this._inverse=new Quaternion();this._error=new Quaternion();this._angle=new Vector3();this._rate=new Vector3();this._rotation=new Vector3();}
  _read(){
    if(this.readSafe(this.vehicle.time)!==true)throw refused('port-unsafe','Return port or cabin safety is not confirmed');
    const p=this._pose;p.r.set(NaN,NaN,NaN);p.v.set(NaN,NaN,NaN);p.attitude.set(NaN,NaN,NaN,NaN);p.omegaBody.set(NaN,NaN,NaN);p.outwardEci.set(NaN,NaN,NaN);this.readDockState(this.vehicle.time,p);
    if(!Number.isFinite(p.r.x)||!Number.isFinite(p.r.y)||!Number.isFinite(p.r.z)||!Number.isFinite(p.v.x)||!Number.isFinite(p.v.y)||!Number.isFinite(p.v.z)||!Number.isFinite(p.omegaBody.x)||!Number.isFinite(p.omegaBody.y)||!Number.isFinite(p.omegaBody.z)||!Number.isFinite(p.attitude.lengthSq())||Math.abs(p.attitude.lengthSq()-1)>1e-6||!Number.isFinite(p.outwardEci.lengthSq())||Math.abs(p.outwardEci.lengthSq()-1)>1e-6)throw refused('invalid-target','Invalid local return target');
    this._position.subVectors(this.vehicle.r,p.r).multiplyScalar(1000);const axial=this._position.dot(p.outwardEci),lateral=this._command.copy(this._position).addScaledVector(p.outwardEci,-axial).length();
    if(axial<-.001)throw refused('behind-port','Vehicle is outside the authored outward local return corridor');
    if(this._position.length()>1000)throw refused('out-of-range','Vehicle is outside the authored outward local return corridor');
    if(lateral>5+Math.max(0,axial)*Math.tan(Math.PI/12))throw refused('outside-corridor','Vehicle is outside the authored outward local return corridor');
    if(axial>this.maxAxialM)throw refused('outside-local-range','Manual approach to the authored close-range staging region is required');return p;
  }
  start(){try{if(this.vehicle.fuelKg<=0)throw refused('no-propellant','No propellant for local return');this._read();this.active=true;this.reason=this.reasonCode='';return true;}catch(error){this.reason=String(error?.message||error);this.reasonCode=error?.returnGuideCode||'target-unavailable';return false;}}
  stop(){this.active=false;this.vehicle.setManual(0);}
  apply(){
    if(!this.active)return;const v=this.vehicle;if(v.fuelKg<=0){this.stop();v.setMode('manual');v.setManual(0);return;}const p=this._read();this._position.negate().addScaledVector(p.outwardEci,this.standOffM);this._velocity.subVectors(p.v,v.v).multiplyScalar(1000);
    const distance=this._position.length(),deceleration=v.rcs.jetThrustN/v.massKg,desiredSpeed=Math.min(1,.5*distance,Math.sqrt(2*deceleration*distance));
    this._command.copy(this._position).multiplyScalar(distance>1e-12?desiredSpeed/distance:0).add(this._velocity).multiplyScalar(v.massKg).applyQuaternion(this._inverse.copy(v.attitude).invert()).multiplyScalar(1/(v.rcs.jetThrustN*4)).clampScalar(-1,1);
    this._error.copy(this._inverse).multiply(p.attitude);const e=this._error,sign=e.w<0?-1:1,s=Math.hypot(e.x,e.y,e.z),scale=s>1e-12?2*Math.atan2(s,Math.abs(e.w))/s*sign:2*sign;
    this._angle.set(e.x*scale,e.y*scale,e.z*scale);this._rate.copy(p.omegaBody).applyQuaternion(p.attitude).applyQuaternion(this._inverse).sub(v.omega);
    for(let i=0;i<3;i++)this._rotation.setComponent(i,v.inertia[i]*(.08*this._angle.getComponent(i)+.6*this._rate.getComponent(i))/(v.rcs.jetThrustN*v.rcs.armM*4));this._rotation.clampScalar(-1,1);
    v.setMode('manual');v.setManual(0,this._command.x,this._command.y,this._command.z,this._rotation.x,this._rotation.y,this._rotation.z);
  }
}
