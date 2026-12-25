import {Matrix4,Quaternion,Vector3} from 'three';
import {CubicRigidMotion,evaluateCubic,restrictCubic} from './CubicRigidMotion.js';

/** Surface exclusion for TWO declared cubic/SLERP motions, including a moving
 * geometry-field frame. Common translation cancels at the Bezier controls.
 * Relative translation uses its restricted convex hull. Both rotation levers
 * are paid for every hardware point; relative endpoint SLERP is never assumed.
 * Frozen geometry/1-Lipschitz scalar field in the field frame are required.
 * Not an arbitrary RK4/LVLH trajectory, earliest TOI, containment or force model. */
export class RigidSurfaceMotionSweep{
  constructor(surface,{maxDepth=24,maxSamples=1024}={}){
    if(!surface?.position||typeof surface.query!=='function'||typeof surface.isCurrent!=='function'||!Number.isFinite(surface.paddingM)||surface.paddingM<1e-8||!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>40||!Number.isInteger(maxSamples)||maxSamples<1||maxSamples>65536)throw new RangeError('Invalid moving surface sweep or budgets');
    this.surface=surface;this.maxDepth=maxDepth;this.maxSamples=maxSamples;let radius=0;for(let i=0;i<surface.position.length;i+=3)radius=Math.max(radius,Math.hypot(surface.position[i],surface.position[i+1],surface.position[i+2]));this.radiusM=radius*(1+32*Number.EPSILON)+surface.paddingM;
    this._relative=new Float64Array(12);this._restricted=new Float64Array(12);this._spans=new Float64Array((maxDepth+2)*3);this._centre=new Vector3();this._bodyQ=new Quaternion();this._fieldQ=new Quaternion();this._inverseField=new Quaternion();this._relativeQ=new Quaternion();this._position=new Vector3();this._scale=new Vector3(1,1,1);this._pose=new Matrix4();
    this.result={status:'unresolved',reason:'not-queried',samples:0,surfaceCalls:0,fieldQueries:0,certifiedSpans:0,subdivisions:0,unresolvedSpans:0,firstUnresolvedFraction:NaN,fraction:NaN,timeS:NaN,clearanceLowerBoundM:NaN,distanceM:NaN,point:new Vector3(NaN,NaN,NaN),normal:new Vector3(NaN,NaN,NaN),triangle:-1,part:-1,maxTranslationBoundM:0,maxBodyRotationBoundM:0,maxFieldRotationBoundM:0};Object.freeze(this);
  }
  sweep(field,bodyMotion,fieldMotion,marginM=0){
    const r=this.result;r.status='invalid';r.reason='invalid-or-stale-motion';r.samples=r.surfaceCalls=r.fieldQueries=r.certifiedSpans=r.subdivisions=r.unresolvedSpans=0;r.firstUnresolvedFraction=r.fraction=r.timeS=r.clearanceLowerBoundM=r.distanceM=NaN;r.point.set(NaN,NaN,NaN);r.normal.set(NaN,NaN,NaN);r.triangle=r.part=-1;r.maxTranslationBoundM=r.maxBodyRotationBoundM=r.maxFieldRotationBoundM=0;
    if(typeof field!=='function'||!(bodyMotion instanceof CubicRigidMotion)||!(fieldMotion instanceof CubicRigidMotion)||bodyMotion.frameId!==fieldMotion.frameId||bodyMotion.startTimeS!==fieldMotion.startTimeS||bodyMotion.durationS!==fieldMotion.durationS||!Number.isFinite(marginM)||marginM<0||!this.surface.isCurrent())return r;
    const relative=this._relative,restricted=this._restricted,spans=this._spans;bodyMotion.writeRelativeControls(fieldMotion,relative);
    const coordinateGuard=2048*Number.EPSILON*(1+bodyMotion.magnitudeM+fieldMotion.magnitudeM+this.radiusM);spans[0]=0;spans[1]=1;spans[2]=0;let pending=1,minimum=Infinity,unresolvedReason='';r.status='unresolved';
    while(pending){const at=(--pending)*3,lo=spans[at],hi=spans[at+1],depth=spans[at+2],mid=(lo+hi)/2,width=hi-lo;
      if(r.samples>=this.maxSamples){r.reason='sample-budget';return r;}
      evaluateCubic(relative,mid,this._centre);bodyMotion.sampleRotation(mid,this._bodyQ);fieldMotion.sampleRotation(mid,this._fieldQ);this._inverseField.copy(this._fieldQ).conjugate();this._position.copy(this._centre).applyQuaternion(this._inverseField);this._relativeQ.multiplyQuaternions(this._inverseField,this._bodyQ).normalize();this._pose.compose(this._position,this._relativeQ,this._scale);
      restrictCubic(relative,lo,hi,restricted);let translation=0;for(let i=0;i<12;i+=3)translation=Math.max(translation,Math.hypot(restricted[i]-this._centre.x,restricted[i+1]-this._centre.y,restricted[i+2]-this._centre.z));
      const bodyTurn=2*this.radiusM*Math.sin(Math.min(Math.PI/2,bodyMotion.angleBoundRad*width/4)),fieldLever=this._centre.length()+this.radiusM+coordinateGuard,fieldTurn=2*fieldLever*Math.sin(Math.min(Math.PI/2,fieldMotion.angleBoundRad*width/4)),motion=translation+bodyTurn+fieldTurn+coordinateGuard,guard=this.surface.paddingM+256*Number.EPSILON*(1+1e6+motion+this._centre.length()+this.radiusM);
      r.maxTranslationBoundM=Math.max(r.maxTranslationBoundM,translation+coordinateGuard);r.maxBodyRotationBoundM=Math.max(r.maxBodyRotationBoundM,bodyTurn);r.maxFieldRotationBoundM=Math.max(r.maxFieldRotationBoundM,fieldTurn);
      if(marginM+motion+guard>1e6){r.reason='motion-margin-domain';return r;}
      // Ask spatial subdivision for the gap the ENTIRE interval needs. A loose
      // barely-positive midpoint bound would otherwise force tiny time spans.
      let sample=this.surface.query(field,this._pose,marginM+motion+guard);r.samples++;r.surfaceCalls++;r.fieldQueries+=sample.queries;const spanUnresolved=sample.status==='unresolved';
      if(sample.status==='invalid'){r.status='invalid';r.reason='invalid-surface';r.fraction=mid;r.timeS=bodyMotion.startTimeS+mid*bodyMotion.durationS;return r;}
      if(sample.status==='clear'){const lower=sample.clearanceLowerBoundM-motion-guard;if(lower>marginM){minimum=Math.min(minimum,lower);r.certifiedSpans++;continue;}}
      // An inflated-margin witness is proximity, not a physical crossing. A
      // separate original-margin query is required before reporting contact.
      sample=this.surface.query(field,this._pose,marginM);r.surfaceCalls++;r.fieldQueries+=sample.queries;
      if(sample.status==='contact'){r.status='contact';r.reason='sampled-triangle-point';r.fraction=mid;r.timeS=bodyMotion.startTimeS+mid*bodyMotion.durationS;r.distanceM=sample.distanceM;r.point.copy(sample.point);r.normal.copy(sample.normal);r.triangle=sample.triangle;r.part=sample.part;return r;}
      if(sample.status==='invalid'){r.status='invalid';r.reason='invalid-surface';r.fraction=mid;r.timeS=bodyMotion.startTimeS+mid*bodyMotion.durationS;return r;}
      if(depth>=this.maxDepth){r.unresolvedSpans++;if(!unresolvedReason){unresolvedReason=spanUnresolved||sample.status==='unresolved'?'unresolved-surface':'span-depth';r.firstUnresolvedFraction=mid;}continue;}
      const right=pending*3,left=right+3;spans[right]=mid;spans[right+1]=hi;spans[right+2]=depth+1;spans[left]=lo;spans[left+1]=mid;spans[left+2]=depth+1;pending+=2;r.subdivisions++;
    }
    // A real later witness is useful even when an earlier span was unresolved;
    // it never proves earliest TOI. Any unknown span forbids a clear result.
    if(unresolvedReason){r.status='unresolved';r.reason=unresolvedReason;r.fraction=r.firstUnresolvedFraction;r.timeS=bodyMotion.startTimeS+r.fraction*bodyMotion.durationS;return r;}
    r.status='clear';r.reason='entire-declared-relative-surface';r.clearanceLowerBoundM=minimum;return r;
  }
}
