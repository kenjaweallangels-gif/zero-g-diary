import {Vector3,Quaternion} from 'three';
import {volumeDistance} from '../station/interior/Volumes.js';
import {colliderDistance} from './Collision.js';
const finite=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const volumesSupported=new Set(['box','cyl','convex','sphere']),solidsSupported=new Set(['box','cyl','sphere','capsule','prism','compound']);
const clamp=u=>Math.max(0,Math.min(1,u));
const nonnegative=x=>Number.isFinite(x)&&x>=0,unit=q=>q?.isQuaternion&&Number.isFinite(q.lengthSq())&&Math.abs(q.lengthSq()-1)<1e-6;
// Check numeric contracts once per certificate, including children that a
// compound's broad phase could otherwise skip. Geometric consistency of authored
// planes/polygons/conservative child bounds remains their owner's contract.
function fieldIssue(c,containment=false,depth=0){
 if(!c||!(containment?volumesSupported:solidsSupported).has(c.type))return 'unsupported-field';
 let valid=false;
 switch(c.type){
  case 'sphere':valid=finite(c.center)&&nonnegative(containment?c.r:c.radius)&&(!containment||(!c.qi||unit(c.qi))&&(!c.quat||unit(c.quat))&&(c.minY===undefined||Number.isFinite(c.minY))&&(c.minZ===undefined||Number.isFinite(c.minZ)));break;
  case 'cyl':valid=finite(c.a)&&finite(c.b)&&c.a.distanceToSquared(c.b)>1e-20&&nonnegative(c.r);break;
  case 'capsule':valid=finite(c.a)&&finite(c.b)&&nonnegative(c.radius);break;
  case 'box':{const h=containment?c.half:c.halfSize;valid=finite(c.center)&&finite(h)&&h.x>=0&&h.y>=0&&h.z>=0&&(containment?unit(c.quat)&&unit(c.qi):unit(c.quaternion));break;}
  case 'convex':valid=Array.isArray(c.planes)&&c.planes.length>0&&c.planes.every(p=>finite(p.normal)&&Math.abs(p.normal.lengthSq()-1)<1e-6&&Number.isFinite(p.offset));break;
  case 'prism':{const s=c.shape;valid=finite(c.center)&&unit(c.quaternion)&&s&&nonnegative(s.halfDepth)&&s.points?.length>=6&&s.points.length%2===0&&s.planes?.length>=9&&s.planes.length%3===0&&s.points.every(Number.isFinite)&&s.planes.every(Number.isFinite);if(valid)for(let i=0;i<s.planes.length;i+=3)if(Math.abs(Math.hypot(s.planes[i],s.planes[i+1])-1)>1e-6){valid=false;break;}break;}
  case 'compound':{
   valid=depth<12&&finite(c.center)&&unit(c.quaternion)&&Array.isArray(c.children)&&c.children.length>0&&finite(c.localPoint)&&finite(c.childNormal)&&finite(c.bestNormal)&&c.inverse?.isQuaternion;
   if(valid)for(const child of c.children){const issue=fieldIssue(child,false,depth+1);if(issue)return issue;if(!finite(child.bound?.center)||!nonnegative(child.bound.radius))return 'invalid-field';}break;
  }
 }
 return valid?'':'invalid-field';
}
export function crewRoutePose(){return{eye:new Vector3(),bodyBack:new Vector3(),headBack:new Vector3(),look:new Quaternion(),turn:new Quaternion()};}

/** Small metric pose protocol, shared by authoring checks and playback. Eye is
 * linear; head/torso directions rotate on their deterministic shortest arcs.
 * Gaze is independent of the lagging physical head proxy. No full-rig claim. */
export class CrewRoute{
 constructor(poses,{suited=false,maxPointSpeedMps=.30,maxPointAccelerationMps2=.50,maxLookRateRadS=.8}={}){
  if(!Array.isArray(poses)||poses.length<2||![maxPointSpeedMps,maxPointAccelerationMps2,maxLookRateRadS].every(x=>Number.isFinite(x)&&x>0))throw Error('Invalid metric crew route');
  this.suited=!!suited;this.headOffsetM=suited?.16:.10;this.headRadiusM=suited?.20:.13;this.torsoRadiusM=suited?.42:.30;
  this.poses=poses.map(p=>{if(!finite(p.eye)||!finite(p.bodyBack)||!finite(p.headBack)||!p.look?.isQuaternion||!Number.isFinite(p.look.lengthSq())||p.look.lengthSq()<1e-12||Math.abs(p.bodyBack.length()-1)>1e-6||Math.abs(p.headBack.length()-1)>1e-6)throw Error('Route poses need finite eye, unit directions and nonzero gaze');return{eye:p.eye.clone(),bodyBack:p.bodyBack.clone().normalize(),headBack:p.headBack.clone().normalize(),look:p.look.clone().normalize()};});
  this.segments=[];this.durationS=0;
  for(let i=1;i<this.poses.length;i++){
   const a=this.poses[i-1],b=this.poses[i],bodyAngle=a.bodyBack.angleTo(b.bodyBack),headAngle=a.headBack.angleTo(b.headBack),eyeDistance=a.eye.distanceTo(b.eye),pointMotionM=Math.max(eyeDistance+.62*bodyAngle,eyeDistance+this.headOffsetM*headAngle),lookAngle=a.look.angleTo(b.look),accelerationNumerator=5.774*pointMotionM+1.875**2*Math.max(.62*bodyAngle**2,this.headOffsetM*headAngle**2);
   // Quintic easing has max derivative1.875 and second derivative<5.774.
   const durationS=Math.max(.15,1.875*pointMotionM/maxPointSpeedMps,Math.sqrt(accelerationNumerator/maxPointAccelerationMps2),1.875*lookAngle/maxLookRateRadS);
   this.segments.push({a,b,bodyTurn:new Quaternion().setFromUnitVectors(a.bodyBack,b.bodyBack),headTurn:new Quaternion().setFromUnitVectors(a.headBack,b.headBack),pointMotionM,eyeDelta:b.eye.clone().sub(a.eye),durationS});this.durationS+=durationS;
  }
  // A certificate must not outlive silently edited authoring data. Only the
  // caller-owned output/workspace is mutable during playback.
  for(const p of this.poses){Object.freeze(p.eye);Object.freeze(p.bodyBack);Object.freeze(p.headBack);Object.freeze(p.look);Object.freeze(p);}for(const s of this.segments){Object.freeze(s.bodyTurn);Object.freeze(s.headTurn);Object.freeze(s.eyeDelta);Object.freeze(s);}Object.freeze(this.poses);Object.freeze(this.segments);Object.freeze(this);
 }
 sample(index,u,out){const s=this.segments[index],t=clamp(u);out.eye.copy(s.a.eye).addScaledVector(s.eyeDelta,t);out.turn.identity().slerp(s.bodyTurn,t);out.bodyBack.copy(s.a.bodyBack).applyQuaternion(out.turn);out.turn.identity().slerp(s.headTurn,t);out.headBack.copy(s.a.headBack).applyQuaternion(out.turn);out.look.copy(s.a.look).slerp(s.b.look,t);return out;}
}

/** Adaptive interval certificate against the current distance fields. They are
 *1-Lipschitz in point position; each segment has an explicit centre-travel bound.
 * Endpoint clearance minus that bound to the nearest sample covers the interval.
 * This proves only these curves/proxies against these fields, not render meshes,
 * arbitrary poses, moving obstacles during the curve, limbs or force dynamics.
 * Workspace and result are reused, including rechecks after a geometry revision. */
export class CrewRouteValidator{
 constructor({maxDepth=14,maxSamples=16384}={}){
  if(!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>20||!Number.isInteger(maxSamples)||maxSamples<2)throw Error('Invalid route certificate budget');
  this.maxDepth=maxDepth;this.maxSamples=maxSamples;this.stack=new Float64Array((maxDepth+3)*5);this.pose=crewRoutePose();this.centre=new Vector3();this.normal=new Vector3();
  this.result={ok:false,reason:'',samples:0,fieldQueries:0,minimumSampleGapM:Infinity,minimumCertifiedGapM:Infinity,witness:{segment:0,u:0,part:'',obstacle:'',gapM:Infinity,eye:new Vector3(),bodyBack:new Vector3(),headBack:new Vector3()}};
 }
 _witness(index,u,part,obstacle,gap){const w=this.result.witness,p=this.pose;w.segment=index;w.u=u;w.part=part;w.obstacle=obstacle;w.gapM=gap;w.eye.copy(p.eye);w.bodyBack.copy(p.bodyBack);w.headBack.copy(p.headBack);}
 _gap(route,index,u,volumes,solids){
  const r=this.result,p=route.sample(index,u,this.pose);r.samples++;let minimum=Infinity,part='',obstacle='';
  for(let j=0;j<2;j++){
   const radius=j?route.torsoRadiusM:route.headRadiusM,name=j?'torso':'head';this.centre.copy(p.eye).addScaledVector(j?p.bodyBack:p.headBack,j?.62:route.headOffsetM);
   let inside=Infinity;
   for(const v of volumes){if(v.gate&&!v.gate.isOpen)continue;const d=volumeDistance(v,this.centre,this.normal);r.fieldQueries++;if(!Number.isFinite(d)){this._witness(index,u,name,'containment',d);return NaN;}inside=Math.min(inside,d);}
   let gap=volumes.length?-inside-radius:Infinity;if(gap<minimum){minimum=gap;part=name;obstacle='containment';}
   for(const c of solids){gap=colliderDistance(c,this.centre,this.normal)-radius;r.fieldQueries++;if(!Number.isFinite(gap)){this._witness(index,u,name,c.name||c.type,gap);return NaN;}if(gap<minimum){minimum=gap;part=name;obstacle=c.name||c.type;}}
  }
  r.minimumSampleGapM=Math.min(r.minimumSampleGapM,minimum);this._witness(index,u,part,obstacle,minimum);return minimum;
 }
 certify(route,volumes,solids,{marginM=.002,startSegment=0,startU=0}={}){
  const r=this.result;r.ok=false;r.reason='';r.samples=0;r.fieldQueries=0;r.minimumSampleGapM=Infinity;r.minimumCertifiedGapM=Infinity;
  if(!Number.isFinite(marginM)||marginM<0||!Array.isArray(volumes)||!Array.isArray(solids))throw Error('Invalid route distance fields');
  for(const v of volumes){const issue=fieldIssue(v,true);if(issue){r.reason=issue;return r;}}for(const c of solids){const issue=fieldIssue(c);if(issue){r.reason=issue;return r;}}
  if(!Number.isInteger(startSegment)||startSegment<0||startSegment>=route.segments.length||!Number.isFinite(startU)||startU<0||startU>1){r.reason='invalid-range';return r;}
  for(let index=startSegment;index<route.segments.length;index++){
   if(r.samples+2>this.maxSamples){r.reason='unresolved';return r;}
   const first=index===startSegment?clamp(startU):0,g0=this._gap(route,index,first,volumes,solids);if(!Number.isFinite(g0)&&g0!==Infinity){r.reason='invalid-field';return r;}if(g0<marginM){r.reason='collision';return r;}
   const g1=this._gap(route,index,1,volumes,solids);if(!Number.isFinite(g1)&&g1!==Infinity){r.reason='invalid-field';return r;}if(g1<marginM){r.reason='collision';return r;}
   let count=1;this.stack[0]=first;this.stack[1]=1;this.stack[2]=g0;this.stack[3]=g1;this.stack[4]=0;
   while(count){const at=--count*5,left=this.stack[at],right=this.stack[at+1],a=this.stack[at+2],b=this.stack[at+3],depth=this.stack[at+4],bound=Math.min(a,b)-route.segments[index].pointMotionM*(right-left)/2;
    if(bound>=marginM){r.minimumCertifiedGapM=Math.min(r.minimumCertifiedGapM,bound);continue;}
    if(depth>=this.maxDepth||r.samples>=this.maxSamples){r.reason='unresolved';return r;}
    const mid=(left+right)/2,gap=this._gap(route,index,mid,volumes,solids);if(!Number.isFinite(gap)&&gap!==Infinity){r.reason='invalid-field';return r;}if(gap<marginM){r.reason='collision';return r;}
    // Right then left, depth-first. The finite stack holds at most depth+2 nodes.
    let k=count++*5;this.stack[k]=mid;this.stack[k+1]=right;this.stack[k+2]=gap;this.stack[k+3]=b;this.stack[k+4]=depth+1;
    k=count++*5;this.stack[k]=left;this.stack[k+1]=mid;this.stack[k+2]=a;this.stack[k+3]=gap;this.stack[k+4]=depth+1;
   }
  }
  r.ok=true;return r;
 }
}
