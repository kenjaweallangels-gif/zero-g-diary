import * as T from 'three';

// Original implementation of fixed-orientation separating-axis time intervals.
// Reference: https://www.geometrictools.com/Documentation/MethodOfSeparatingAxes.pdf
export const SWEEP_START_CONTACT=1,SWEEP_END_CONTACT=2;

/** Surface contact only, not solid containment or rotation. A result is owned by
 * this instance and overwritten on the next query. Invalid input always blocks.
 * Boundary permissions are explicit per part pair; persistent contact blocks.
 * All scratch storage is allocated once, never per query. */
export class LinearTriangleSweep{
 constructor({epsilonM=5e-8}={}){
  if(!Number.isFinite(epsilonM)||epsilonM<=0)throw new RangeError('Invalid sweep tolerance');
  this.epsilonM=epsilonM;this.edgesA=[new T.Vector3(),new T.Vector3(),new T.Vector3()];this.edgesB=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
  this.na=new T.Vector3();this.nb=new T.Vector3();this.axis=new T.Vector3();this.points=new Array(6);
  this.result={kind:'clear',blocked:false,enter:Infinity,exit:-Infinity,epsilonM};
 }
 test(moving,fixed,delta,policy=0){
  this.moving=moving;this.fixed=fixed;this.delta=delta;this.lo=0;this.hi=1;this.bad=false;
  if(!moving?.a||!moving.b||!moving.c||!fixed?.a||!fixed.b||!fixed.c||!delta)return this._invalid();
  const p=this.points;p[0]=moving.a;p[1]=moving.b;p[2]=moving.c;p[3]=fixed.a;p[4]=fixed.b;p[5]=fixed.c;
  if(!Number.isInteger(policy)||policy<0||policy>3||!Number.isFinite(delta.x)||!Number.isFinite(delta.y)||!Number.isFinite(delta.z))return this._invalid();
  for(let i=0;i<6;i++)if(!Number.isFinite(p[i].x)||!Number.isFinite(p[i].y)||!Number.isFinite(p[i].z))return this._invalid();
  let magnitude=Math.max(Math.abs(delta.x),Math.abs(delta.y),Math.abs(delta.z));for(let i=0;i<6;i++)magnitude=Math.max(magnitude,Math.abs(p[i].x),Math.abs(p[i].y),Math.abs(p[i].z));
  // Refuse precision loss rather than certifying distant render coordinates.
  if(magnitude*Number.EPSILON*64>this.epsilonM)return this._invalid();
  const a=this.edgesA,b=this.edgesB;a[0].subVectors(moving.b,moving.a);a[1].subVectors(moving.c,moving.b);a[2].subVectors(moving.a,moving.c);
  b[0].subVectors(fixed.b,fixed.a);b[1].subVectors(fixed.c,fixed.b);b[2].subVectors(fixed.a,fixed.c);
  this.na.crossVectors(a[0],a[1]);this.nb.crossVectors(b[0],b[1]);
  if(!(this.na.lengthSq()>0&&this.nb.lengthSq()>0))return this._invalid();
  if(!this._clip(this.na)||!this._clip(this.nb))return this.bad?this._invalid():this._clear();
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)if(!this._clip(this.axis.crossVectors(a[i],b[j])))return this.bad?this._invalid():this._clear();
  // Coplanar triangles also require in-plane edge normals. These extra axes
  // cannot separate triangles which actually intersect in the noncoplanar case.
  for(let i=0;i<3;i++)if(!this._clip(this.axis.crossVectors(this.na,a[i]))||!this._clip(this.axis.crossVectors(this.nb,b[i])))return this.bad?this._invalid():this._clear();
  const r=this.result,length=Math.hypot(delta.x,delta.y,delta.z);if(!Number.isFinite(length))return this._invalid();
  r.enter=this.lo;r.exit=this.hi;r.kind='contact';r.blocked=true;
  const boundary=Math.min(1e-3,4*this.epsilonM/Math.max(length,Number.MIN_VALUE)+64*Number.EPSILON);
  if(length>8*this.epsilonM&&this.hi<=boundary&&(policy&SWEEP_START_CONTACT)){r.kind='start-contact';r.blocked=false;}
  else if(length>8*this.epsilonM&&this.lo>=1-boundary&&(policy&SWEEP_END_CONTACT)){r.kind='end-contact';r.blocked=false;}
  return r;
 }
 _clip(direction){
  const axis=this.axis,length=direction.length();if(length===0)return true;
  if(!Number.isFinite(length)){this.bad=true;return false;}axis.copy(direction).multiplyScalar(1/length);
  const p=this.points;
  const a1=this._project(p[1]),a2=this._project(p[2]),b0=this._project(p[3]),b1=this._project(p[4]),b2=this._project(p[5]),amin=Math.min(0,a1,a2),amax=Math.max(0,a1,a2),bmin=Math.min(b0,b1,b2),bmax=Math.max(b0,b1,b2),speed=this.delta.x*axis.x+this.delta.y*axis.y+this.delta.z*axis.z,eps=this.epsilonM;
  if(!Number.isFinite(amin+amax+bmin+bmax+speed)){this.bad=true;return false;}
  if(speed===0)return amin<=bmax+eps&&amax>=bmin-eps;
  let enter=(bmin-eps-amax)/speed,exit=(bmax+eps-amin)/speed;if(enter>exit){const swap=enter;enter=exit;exit=swap;}
  this.lo=Math.max(this.lo,enter);this.hi=Math.min(this.hi,exit);return this.lo<=this.hi;
 }
 _project(v){const o=this.points[0],axis=this.axis;return(v.x-o.x)*axis.x+(v.y-o.y)*axis.y+(v.z-o.z)*axis.z;}
 _invalid(){const r=this.result;r.kind='invalid';r.blocked=true;r.enter=0;r.exit=1;return r;}
 _clear(){const r=this.result;r.kind='clear';r.blocked=false;r.enter=Infinity;r.exit=-Infinity;return r;}
}
