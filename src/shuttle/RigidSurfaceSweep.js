import {Matrix4,Quaternion,Vector3} from 'three';

function finiteVector(v){return v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=1e6;}
function unitQuaternion(q){return q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<=1e-9;}

/** Continuous SURFACE exclusion for one precisely declared path in a frozen
 * 1-Lipschitz field: linear body translation plus shortest quaternion SLERP.
 * Endpoints alone never certify the interval. Midpoint lower gap pays the
 * maximum translation + angular displacement of EVERY body point in that span.
 *
 * This is not an RK4 trajectory certificate or moving-station/traffic CCD.
 * Using it for such a path requires a separate conservative trajectory/field
 * motion bound. Contact is a sampled triangle witness at fraction, NOT earliest
 * time of impact. Pure enclosure remains a separate solid-containment test.
 */
export class RigidSurfaceSweep{
  constructor(surface,{maxDepth=24,maxSamples=512}={}){
    if(!surface?.position||!surface.query||!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>40||!Number.isInteger(maxSamples)||maxSamples<1)throw new TypeError('Invalid surface sweep or limits');
    this.surface=surface;this.maxDepth=maxDepth;this.maxSamples=maxSamples;this.radiusM=0;
    for(let i=0;i<surface.position.length;i+=3)this.radiusM=Math.max(this.radiusM,Math.hypot(surface.position[i],surface.position[i+1],surface.position[i+2]));
    this.radiusM=this.radiusM*(1+32*Number.EPSILON)+surface.paddingM;
    this._spans=new Float64Array((maxDepth+2)*3);this._from=new Vector3();this._to=new Vector3();this._a=new Quaternion();this._b=new Quaternion();this._p=new Vector3();this._q=new Quaternion();this._delta=new Quaternion();this._arc=new Quaternion();this._scale=new Vector3(1,1,1);this._pose=new Matrix4();
    this.result={status:'unresolved',reason:'not-queried',samples:0,fieldQueries:0,certifiedSpans:0,subdivisions:0,fraction:NaN,clearanceLowerBoundM:NaN,distanceM:NaN,point:new Vector3(),normal:new Vector3(),triangle:-1,part:-1};
  }
  sweep(field,fromPosition,fromQuaternion,toPosition,toQuaternion,marginM=0){
    const r=this.result;r.status='unresolved';r.reason='';r.samples=r.fieldQueries=r.certifiedSpans=r.subdivisions=0;r.fraction=r.clearanceLowerBoundM=r.distanceM=NaN;r.point.set(0,0,0);r.normal.set(0,0,0);r.triangle=r.part=-1;
    if(typeof field!=='function'||!finiteVector(fromPosition)||!finiteVector(toPosition)||!unitQuaternion(fromQuaternion)||!unitQuaternion(toQuaternion)||!Number.isFinite(marginM)||marginM<0||!this.surface.isCurrent()){r.status='invalid';r.reason='invalid-or-stale-path';return r;}
    this._from.copy(fromPosition);this._to.copy(toPosition);this._a.copy(fromQuaternion).normalize();this._b.copy(toQuaternion).normalize();
    // acos(dot) rounds small nonzero turns to zero. Relative quaternion atan2
    // retains that turn, including its long-lever displacement. Exponential-map
    // interpolation also avoids a small-angle dot>=1 early-out in generic SLERP.
    this._delta.copy(this._a).conjugate().multiply(this._b);if(this._delta.w<0)this._delta.set(-this._delta.x,-this._delta.y,-this._delta.z,-this._delta.w);
    const sinHalf=Math.hypot(this._delta.x,this._delta.y,this._delta.z),halfAngle=Math.atan2(sinHalf,this._delta.w),translation=this._from.distanceTo(this._to),angle=2*halfAngle+128*Number.EPSILON,span=this._spans;span[0]=0;span[1]=1;span[2]=0;let pending=1,minimum=Infinity;
    while(pending){const k=(--pending)*3,lo=span[k],hi=span[k+1],depth=span[k+2],mid=(lo+hi)/2;
      if(r.samples>=this.maxSamples){r.reason='sample-budget';return r;}
      this._p.lerpVectors(this._from,this._to,mid);const ratio=sinHalf>0?Math.sin(halfAngle*mid)/sinHalf:mid;this._arc.set(this._delta.x*ratio,this._delta.y*ratio,this._delta.z*ratio,Math.cos(halfAngle*mid));this._q.multiplyQuaternions(this._a,this._arc).normalize();this._pose.compose(this._p,this._q,this._scale);
      const sample=this.surface.query(field,this._pose,marginM);r.samples++;r.fieldQueries+=sample.queries;
      if(sample.status==='contact'){r.status='contact';r.reason='sampled-triangle-point';r.fraction=mid;r.distanceM=sample.distanceM;r.point.copy(sample.point);r.normal.copy(sample.normal);r.triangle=sample.triangle;r.part=sample.part;return r;}
      if(sample.status!=='clear'){r.status=sample.status;r.reason=sample.status==='invalid'?'invalid-surface':'unresolved-surface';r.fraction=mid;return r;}
      // Max displacement from midpoint, not absolute orbital speed. Valid only
      // for this explicit interpolation in a frozen field coordinate system.
      const motion=(translation+this.radiusM*angle)*(hi-lo)/2,guard=this.surface.paddingM+128*Number.EPSILON*(1+motion+Math.abs(sample.clearanceLowerBoundM)),lower=sample.clearanceLowerBoundM-motion-guard;
      if(lower>marginM){minimum=Math.min(minimum,lower);r.certifiedSpans++;continue;}
      if(depth>=this.maxDepth){r.reason='span-depth';r.fraction=mid;return r;}
      const right=pending*3,left=right+3;span[right]=mid;span[right+1]=hi;span[right+2]=depth+1;span[left]=lo;span[left+1]=mid;span[left+2]=depth+1;pending+=2;r.subdivisions++;
    }
    r.status='clear';r.reason='entire-interpolated-surface';r.clearanceLowerBoundM=minimum;return r;
  }
}
