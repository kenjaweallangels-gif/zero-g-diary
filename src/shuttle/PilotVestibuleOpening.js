import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';
import {PILOT_MATE_COLLAR as M} from './PilotMateCollar.js';

const finite3=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const unit=q=>finite3(q)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<1e-8;
const POSITION_TOLERANCE_M=2e-6,VELOCITY_TOLERANCE_MPS=2e-7,ANGLE_TOLERANCE_RAD=2e-7;

/** Geometric control volume during the authored coaxial separation stroke.
 * The virtual polygonal curtain spans station face z=0 to the translated mate
 * seal at z=x. Moving neck/leaf/hardware volumes stay constant; V=V0+A*x.
 * Curtain area is perimeter*x, NOT a calibrated vacuum orifice or seal proof.
 * A is also dV/dx for future uniform-pressure work; no force is applied here.
 * Free/capture/off-axis poses are unsupported, never coerced to this volume. */
export class PilotVestibuleOpening{
 #pose=new DockPortState();#inverse=new Quaternion();#relative=new Quaternion();
 #offset=new Vector3();#local=new Vector3();#velocity=new Vector3();#omega=new Vector3();#scratch=new Vector3();
 constructor({design,hardware,flight,readClosure}={}){
  const n=design?.facets,join=design?.profile?.findIndex(p=>p[0]===M.sealInnerM&&p[1]===0),after=design?.profile?.[join+1];
  if(design?.kind!=='closed-design-primary-envelope'||n!==M.facets||join<0||after?.[0]!==M.sealInnerM||after?.[1]!==M.landFrontM||hardware?.kind!=='closed-design-hardware-ledger'||hardware.primaryVoidUpperM3!==design.primaryVoidUpperM3||!Number.isFinite(hardware.netGeometryM3)||hardware.netGeometryM3<=0||Math.abs(hardware.netGeometryM3+hardware.displacementM3-design.primaryVoidUpperM3)>1e-10||flight?.releaseStrokeM!==M.releaseStrokeM||typeof flight?.readDockState!=='function'||typeof readClosure!=='function')throw new RangeError('Matching closed H1 design and real constrained flight are required');
  const area=n*Math.tan(Math.PI/n)*M.sealInnerM**2,perimeter=2*n*Math.tan(Math.PI/n)*M.sealInnerM;
  Object.defineProperties(this,{flight:{value:flight},readClosure:{value:readClosure},config:{value:Object.freeze({closedVolumeM3:hardware.netGeometryM3,areaM2:area,perimeterM:perimeter,curtainApothemM:M.sealInnerM,maxStrokeM:M.releaseStrokeM,facets:n}),enumerable:true}});
 }
 writeState(time,out){
  out.time=time;out.valid=false;out.reason='clock';out.strokeM=out.measuredStrokeM=out.strokeRateMps=out.controlVolumeM3=out.volumeRateM3S=out.geometricOpeningM2=NaN;out.poseResidualM=out.velocityResidualMps=NaN;
  out.dVolumeDStrokeM2=this.config.areaM2;out.curtainPerimeterM=this.config.perimeterM;out.flowQualified=false;out.pressureQualified=false;
  const f=this.flight,v=f.vehicle;if(!Number.isFinite(time)||f.time!==time||v.time!==time)return out;
  out.reason='unsupported-flight-phase';if(f.phase!=='docked'&&f.phase!=='unlatching'&&f.phase!=='relatching')return out;
  let closure;try{closure=this.readClosure();}catch{out.reason='boundary-error';return out;}
  out.reason='open-or-unowned-boundary';if(closure?.portOwned!==true||closure.shipClosed!==true||closure.stationClosed!==true)return out;
  out.reason='invalid-pose';const p=this.#pose;p.r.set(NaN,NaN,NaN);p.v.set(NaN,NaN,NaN);p.attitude.set(NaN,NaN,NaN,NaN);p.omegaBody.set(NaN,NaN,NaN);
  try{f.readDockState(time,p);}catch{out.reason='dock-provider-error';return out;}
  if(!finite3(p.r)||!finite3(p.v)||!finite3(p.omegaBody)||!unit(p.attitude)||!finite3(v.r)||!finite3(v.v)||!finite3(v.omega)||!unit(v.attitude))return out;
  this.#inverse.copy(p.attitude).invert();this.#relative.copy(this.#inverse).multiply(v.attitude);
  const q=this.#relative,angle=2*Math.atan2(Math.hypot(q.x,q.y,q.z),Math.abs(q.w));
  this.#offset.subVectors(v.r,p.r).multiplyScalar(1000);this.#local.copy(this.#offset).applyQuaternion(this.#inverse);
  this.#omega.copy(p.omegaBody).applyQuaternion(p.attitude);this.#velocity.subVectors(v.v,p.v).multiplyScalar(1000).sub(this.#scratch.crossVectors(this.#omega,this.#offset)).applyQuaternion(this.#inverse);
  this.#scratch.copy(v.omega).applyQuaternion(v.attitude).sub(this.#omega);
  const x=f.releaseStrokeM*(1-f.latch.position),rate=-f.releaseStrokeM*f.latch.velocity,c=this.config;
  out.measuredStrokeM=this.#local.z;out.poseResidualM=Math.hypot(this.#local.x,this.#local.y,this.#local.z-x);out.velocityResidualMps=Math.hypot(this.#velocity.x,this.#velocity.y,this.#velocity.z-rate);
  out.reason='unsupported-pose';if(!Number.isFinite(x)||!Number.isFinite(rate)||x<0||x>c.maxStrokeM||f.phase==='docked'&&(x!==0||rate!==0)||angle>ANGLE_TOLERANCE_RAD||this.#scratch.length()>ANGLE_TOLERANCE_RAD||out.poseResidualM>POSITION_TOLERANCE_M||out.velocityResidualMps>VELOCITY_TOLERANCE_MPS)return out;
  out.valid=true;out.reason='';out.strokeM=x;out.strokeRateMps=rate;out.controlVolumeM3=c.closedVolumeM3+c.areaM2*x;out.volumeRateM3S=c.areaM2*rate;out.geometricOpeningM2=c.perimeterM*x;return out;
 }
}
