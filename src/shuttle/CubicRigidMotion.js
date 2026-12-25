import {Quaternion} from 'three';
const finiteQ=q=>q?.isQuaternion&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<=1e-9;

/** A DECLARED motion, not a fitted/certified numerical ODE trajectory: cubic
 * Bezier translation in shared local metres and shortest quaternion SLERP.
 * Both bodies must use the same coordinate-time interval and inertial axes.
 * Constructor copies inputs; configuration and owned buffers are read-only.
 * Output vectors/buffers belong to the caller. No sample-time allocations. */
export class CubicRigidMotion{
  #controls;#from;#delta;#sinHalf;#halfAngle;#arc;
  constructor({positions,fromQuaternion,toQuaternion,startTimeS=0,durationS=1,frameId='local-inertial-metres'}={}){
    if(typeof frameId!=='string'||!frameId||frameId.length>128||!positions||positions.length!==12||!finiteQ(fromQuaternion)||!finiteQ(toQuaternion)||!Number.isFinite(startTimeS)||!Number.isFinite(durationS)||durationS<=0||!Number.isFinite(startTimeS+durationS)||!(startTimeS+durationS>startTimeS))throw new RangeError('Invalid declared cubic rigid motion');
    this.#controls=Float64Array.from(positions);this.startTimeS=startTimeS;this.frameId=frameId;this.durationS=durationS;this.magnitudeM=1;
    for(let i=0;i<12;i++){const x=this.#controls[i];if(!Number.isFinite(x)||Math.abs(x)>1e6)throw new RangeError('Motion control outside local metre domain');this.magnitudeM=Math.max(this.magnitudeM,Math.abs(x));}
    this.#from=fromQuaternion.clone().normalize();this.#delta=this.#from.clone().conjugate().multiply(toQuaternion.clone().normalize());if(this.#delta.w<0)this.#delta.set(-this.#delta.x,-this.#delta.y,-this.#delta.z,-this.#delta.w);
    this.#sinHalf=Math.hypot(this.#delta.x,this.#delta.y,this.#delta.z);this.#halfAngle=Math.atan2(this.#sinHalf,this.#delta.w);this.angleBoundRad=2*this.#halfAngle+128*Number.EPSILON;
    this.#arc=new Quaternion();Object.freeze(this);
  }
  writeControls(out){if(out?.length!==12)throw new RangeError('Twelve caller-owned control components required');for(let i=0;i<12;i++)out[i]=this.#controls[i];return out;}
  writeRelativeControls(other,out){if(!(other instanceof CubicRigidMotion)||out?.length!==12)throw new RangeError('Invalid relative control output');for(let i=0;i<12;i++)out[i]=this.#controls[i]-other.#controls[i];return out;}
  sampleRotation(fraction,out){
    if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw new RangeError('Motion fraction outside0..1');const scale=this.#sinHalf>0?Math.sin(this.#halfAngle*fraction)/this.#sinHalf:fraction;this.#arc.set(this.#delta.x*scale,this.#delta.y*scale,this.#delta.z*scale,Math.cos(this.#halfAngle*fraction));return out.multiplyQuaternions(this.#from,this.#arc).normalize();
  }
  sample(fraction,outPosition,outQuaternion){
    if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw new RangeError('Motion fraction outside0..1');evaluateCubic(this.#controls,fraction,outPosition);this.sampleRotation(fraction,outQuaternion);return outPosition;
  }
}

/** Stable Bernstein evaluation; arbitrary output only needs set(x,y,z). */
export function evaluateCubic(controls,u,out){const v=1-u,a=v*v*v,b=3*v*v*u,c=3*v*u*u,d=u*u*u;return out.set(a*controls[0]+b*controls[3]+c*controls[6]+d*controls[9],a*controls[1]+b*controls[4]+c*controls[7]+d*controls[10],a*controls[2]+b*controls[5]+c*controls[8]+d*controls[11]);}

/** Four control points for the EXACT declared cubic restricted to [lo,hi].
 * Endpoint derivative conversion is algebraically equivalent to de Casteljau.
 * Explicit arithmetic padding remains the sweep's responsibility. */
export function restrictCubic(controls,lo,hi,out){
  const a=1-lo,b=1-hi,span=(hi-lo)/3;
  for(let k=0;k<3;k++){
    const p0=controls[k],p1=controls[k+3],p2=controls[k+6],p3=controls[k+9],first=a*a*a*p0+3*a*a*lo*p1+3*a*lo*lo*p2+lo*lo*lo*p3,last=b*b*b*p0+3*b*b*hi*p1+3*b*hi*hi*p2+hi*hi*hi*p3,da=3*(a*a*(p1-p0)+2*a*lo*(p2-p1)+lo*lo*(p3-p2)),db=3*(b*b*(p1-p0)+2*b*hi*(p2-p1)+hi*hi*(p3-p2));
    out[k]=first;out[k+3]=first+span*da;out[k+6]=last-span*db;out[k+9]=last;
  }return out;
}
