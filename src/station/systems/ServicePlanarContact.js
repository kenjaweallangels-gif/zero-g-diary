import * as T from 'three';
import {ServiceSolidMembership} from './ServiceSolidMembership.js';
import {planarTriangleOverlap,planarPolygonArea} from '../../core/PlanarTriangleOverlap.js';

const freeze=value=>{if(value&&typeof value==='object'){for(const v of Object.values(value))freeze(v);Object.freeze(value);}return value;};
/** Cold nominal bearing-patch analysis. Supporting halfspaces keep whole bodies
 * separated; masks consist of clipped cap fragments, never ignored mesh pairs
 * or original whole triangles. No material/preload/force/pressure authority. */
export class ServicePlanarContact{
 #snapshot=null;#revision=0;#normal;#offset;#options;
 constructor(a,b,{id,normalA,offsetA,requireFullA=false,epsilonM=5e-8,areaToleranceM2=1e-12,maxPairTests=100000,maxFragments=20000}={}){
  if(typeof id!=='string'||!id.length||id.length>160||!normalA||!Number.isFinite(normalA.x+normalA.y+normalA.z)||Math.abs(normalA.lengthSq()-1)>1e-10||!Number.isFinite(offsetA)||!Number.isFinite(epsilonM)||epsilonM<=0||!Number.isFinite(areaToleranceM2)||areaToleranceM2<=0||typeof requireFullA!=='boolean'||!Number.isInteger(maxPairTests)||maxPairTests<1||!Number.isInteger(maxFragments)||maxFragments<1)throw new RangeError('Named unit-plane contact and bounded tolerances required');
  for(const m of[a,b])if(!m?.isMesh||m.isInstancedMesh||m.isSkinnedMesh||m.isBatchedMesh||m.children.length)throw new TypeError('Rigid leaf contact meshes required');
  Object.defineProperties(this,{a:{value:a,enumerable:true},b:{value:b,enumerable:true},id:{value:id,enumerable:true}});this.#normal=normalA.clone();this.#offset=offsetA;this.#options=Object.freeze({requireFullA,epsilonM,areaToleranceM2,maxPairTests,maxFragments});this.ma=new ServiceSolidMembership(a);try{this.mb=new ServiceSolidMembership(b);}catch(error){this.ma.dispose();throw error;}
  this.pointResult={status:'invalid',revision:0,fragment:-1,forceQualified:false};this._point=new T.Vector3();this._pointInverse=new T.Matrix4();
  this.disposed=false;this._aPose=new T.Matrix4();this._bPose=new T.Matrix4();this.result={status:'invalid',reason:'not-assessed',id,physicalQualified:false,wholeSceneQualified:false,mayIgnoreOriginalTriangles:false};
 }
 get revision(){return this.#revision;}
 _sourceCurrent(){return !this.disposed&&this.ma.solid.isCurrent()&&this.mb.solid.isCurrent();}
 _posesCurrent(){if(!this._sourceCurrent())return false;for(let i=0;i<16;i++)if(this.a.matrixWorld.elements[i]!==this._aPose.elements[i]||this.b.matrixWorld.elements[i]!==this._bPose.elements[i])return false;return true;}
 isCurrent(revision=this.#revision){return !!this.#snapshot&&revision===this.#revision&&this._posesCurrent();}
 writeSnapshot(){return this.isCurrent()?structuredClone(this.#snapshot):null;}
 _finish(status,reason){const r=this.result;r.status=status;r.reason=reason;if(!this._posesCurrent()){r.status='invalid';r.reason='stale-source-or-pose';}if(r.status!=='nominal-planar-contact'){r.fragments=[];r.contactTriangles=[];this.#snapshot=null;}return r;}
 assess(){
  this.#snapshot=null;this.#revision++;const r=this.result,o=this.#options;Object.assign(r,{id:this.id,physicalQualified:false,wholeSceneQualified:false,mayIgnoreOriginalTriangles:false,status:'invalid',reason:'stale-source',revision:this.#revision,pairTests:0,capAreaAM2:0,capAreaBM2:0,areaM2:0,coverageA:0,coverageB:0,fragments:[],contactTriangles:[],epsilonM:o.epsilonM,areaToleranceM2:o.areaToleranceM2});if(!this._sourceCurrent())return r;this._aPose.copy(this.a.matrixWorld);this._bPose.copy(this.b.matrixWorld);
  for(const m of[this.ma,this.mb]){const s=m.solid.stats;if(s.unqualifiedParts||s.nonManifoldClosedParts||s.ignoredDegenerateTriangles||m.solid.parts.some(p=>p.signedVolumeM3<=0))return this._finish('unresolved','unqualified-oriented-solid');}
  const magnitude=Math.max(...this._aPose.elements.slice(12,15).map(Math.abs),...this._bPose.elements.slice(12,15).map(Math.abs));if(magnitude*Number.EPSILON*64>o.epsilonM)return this._finish('invalid','world-conditioning');
  const normal=this.#normal,origin=normal.clone().multiplyScalar(this.#offset),axis=Math.abs(normal.x)<.8?new T.Vector3(1,0,0):new T.Vector3(0,1,0),u=axis.addScaledVector(normal,-axis.dot(normal)).normalize(),v=new T.Vector3().crossVectors(normal,u),bToA=this._aPose.clone().invert().multiply(this._bPose),extract=(membership,matrix,sign)=>{
   const positions=membership.surface.position,index=membership.surface.index,points=[];let min=Infinity,max=-Infinity;for(let i=0;i<positions.length;i+=3){const p=new T.Vector3().fromArray(positions,i);if(matrix)p.applyMatrix4(matrix);const d=p.dot(normal)-this.#offset;min=Math.min(min,d);max=Math.max(max,d);points.push(p);}
   const caps=[];for(let i=0;i<index.length;i+=3){const p=[points[index[i]],points[index[i+1]],points[index[i+2]]];if(!p.every(p=>Math.abs(p.dot(normal)-this.#offset)<=o.epsilonM))continue;const n=new T.Vector3().crossVectors(p[1].clone().sub(p[0]),p[2].clone().sub(p[0])).normalize();if(n.dot(normal)*sign<1-1e-7)throw new Error('cap-facing');let poly=p.map(p=>{const d=p.clone().sub(origin);return[d.dot(u),d.dot(v)];});let area=planarPolygonArea(poly);if(area<0){[poly[1],poly[2]]=[poly[2],poly[1]];area=-area;}if(!(area>100*o.areaToleranceM2))throw new Error('unresolved-small-cap');caps.push({sourceTriangle:i/3,points:poly,areaM2:area});}return{min,max,caps};
  };
  let a,b;try{a=extract(this.ma,null,1);b=extract(this.mb,bToA,-1);}catch(error){return this._finish('unresolved',error.message);}
  r.supportingHalfspaces={maxAFromPlaneM:a.max,minBFromPlaneM:b.min};if(a.max>o.epsilonM||b.min< -o.epsilonM)return this._finish('unresolved','supporting-halfspace-violation');if(Math.abs(a.max)>o.epsilonM||Math.abs(b.min)>o.epsilonM||!a.caps.length||!b.caps.length)return this._finish('separated','missing-touching-caps');
  r.capAreaAM2=a.caps.reduce((s,t)=>s+t.areaM2,0);r.capAreaBM2=b.caps.reduce((s,t)=>s+t.areaM2,0);const overlap=(x,y)=>{if(r.pairTests>=o.maxPairTests)throw new Error('pair-budget');r.pairTests++;const polygon=planarTriangleOverlap(x.points,y.points),area=planarPolygonArea(polygon);if(!Number.isFinite(area)||area< -o.areaToleranceM2)throw new Error('clipping-arithmetic');return{polygon,area:Math.max(0,area)};};
  const sliverFloor=128*Number.EPSILON*Math.max(r.capAreaAM2,r.capAreaBM2);r.discardedSliverAreaM2=0;let momentX=0,momentY=0;try{
   for(const caps of[a.caps,b.caps])for(let i=0;i<caps.length;i++)for(let j=i+1;j<caps.length;j++)if(overlap(caps[i],caps[j]).area>o.areaToleranceM2)throw new Error('overlapping-source-cap-triangles');
   for(const x of a.caps)for(const y of b.caps){const hit=overlap(x,y);if(hit.area<=sliverFloor){r.discardedSliverAreaM2+=hit.area;continue;}if(r.fragments.length>=o.maxFragments)throw new Error('fragment-budget');r.fragments.push({triangleA:x.sourceTriangle,triangleB:y.sourceTriangle,areaM2:hit.area,polygon:hit.polygon});r.areaM2+=hit.area;
    for(let i=1;i+1<hit.polygon.length;i++){const tri=[hit.polygon[0],hit.polygon[i],hit.polygon[i+1]],area=planarPolygonArea(tri);if(area<=sliverFloor)continue;momentX+=area*(tri[0][0]+tri[1][0]+tri[2][0])/3;momentY+=area*(tri[0][1]+tri[1][1]+tri[2][1])/3;r.contactTriangles.push({triangleA:x.sourceTriangle,triangleB:y.sourceTriangle,areaM2:area,verticesA:tri.map(p=>origin.clone().addScaledVector(u,p[0]).addScaledVector(v,p[1]).toArray())});}
   }
  }catch(error){return this._finish('unresolved',error.message);}
  r.clippedAreaM2=r.areaM2;r.areaM2=r.contactTriangles.reduce((s,t)=>s+t.areaM2,0);r.triangulationResidualM2=r.clippedAreaM2-r.areaM2;if(Math.abs(r.triangulationResidualM2)>o.areaToleranceM2)return this._finish('unresolved','triangulation-area-residual');
  if(r.areaM2<=o.areaToleranceM2)return this._finish('separated','no-positive-bearing-area');if(r.areaM2>Math.min(r.capAreaAM2,r.capAreaBM2)+o.areaToleranceM2)return this._finish('unresolved','area-overcount');r.coverageA=Math.min(1,r.areaM2/r.capAreaAM2);r.coverageB=Math.min(1,r.areaM2/r.capAreaBM2);r.uncoveredAreaAM2=Math.max(0,r.capAreaAM2-r.areaM2);r.uncoveredAreaBM2=Math.max(0,r.capAreaBM2-r.areaM2);
  if(o.requireFullA&&r.capAreaAM2-r.areaM2>o.areaToleranceM2)return this._finish('unresolved','cap-a-not-fully-covered');const centroidA=origin.clone().addScaledVector(u,momentX/r.areaM2).addScaledVector(v,momentY/r.areaM2);r.centroidA=centroidA.toArray();r.centroidWorld=centroidA.clone().applyMatrix4(this._aPose).toArray();r.normalWorld=normal.clone().transformDirection(this._aPose).toArray();r.plane={normalA:normal.toArray(),offsetA:this.#offset,originA:origin.toArray(),uA:u.toArray(),vA:v.toArray()};
  this._finish('nominal-planar-contact','supporting-planes-and-clipped-actual-caps');if(r.status==='nominal-planar-contact')this.#snapshot=freeze(structuredClone({model:'nominal-planar-contact-mask',id:this.id,revision:this.#revision,physicalQualified:false,wholeSceneQualified:false,mayIgnoreOriginalTriangles:false,areaM2:r.areaM2,capAreaAM2:r.capAreaAM2,capAreaBM2:r.capAreaBM2,coverageA:r.coverageA,coverageB:r.coverageB,centroidA:r.centroidA,centroidWorld:r.centroidWorld,normalWorld:r.normalWorld,plane:r.plane,epsilonM:o.epsilonM,areaToleranceM2:o.areaToleranceM2,supportingHalfspaces:r.supportingHalfspaces,fragments:r.fragments,contactTriangles:r.contactTriangles}));return r;
 }
 /** Conservative point query of the clipped mask, not the original cap. */
 classifyMaskPoint(side,sourceTriangle,worldPoint,revision=this.#revision){
  const r=this.pointResult;r.status='invalid';r.fragment=-1;r.revision=revision;r.forceQualified=false;
  if(!this.isCurrent(revision)||(side!=='a'&&side!=='b')||!Number.isInteger(sourceTriangle)||sourceTriangle<0||!Number.isFinite(worldPoint?.x)||!Number.isFinite(worldPoint?.y)||!Number.isFinite(worldPoint?.z))return r;
  const count=(side==='a'?this.ma:this.mb).surface.index.length/3;if(sourceTriangle>=count)return r;const s=this.#snapshot,n=s.plane.normalA,eps=s.epsilonM;
  if(Math.max(Math.abs(worldPoint.x),Math.abs(worldPoint.y),Math.abs(worldPoint.z))*Number.EPSILON*64>eps)return r;
  const p=this._point.copy(worldPoint).applyMatrix4(this._pointInverse.copy(this._aPose).invert());r.status='outside';if(Math.abs(n[0]*p.x+n[1]*p.y+n[2]*p.z-s.plane.offsetA)>eps)return r;let boundary=false;
  for(let i=0;i<s.contactTriangles.length;i++){const t=s.contactTriangles[i];if((side==='a'?t.triangleA:t.triangleB)!==sourceTriangle)continue;let minimum=Infinity,edgeDistance=Infinity;
   for(let j=0;j<3;j++){const a=t.verticesA[j],b=t.verticesA[(j+1)%3],ex=b[0]-a[0],ey=b[1]-a[1],ez=b[2]-a[2],x=p.x-a[0],y=p.y-a[1],z=p.z-a[2],length=Math.hypot(ex,ey,ez);minimum=Math.min(minimum,((ey*z-ez*y)*n[0]+(ez*x-ex*z)*n[1]+(ex*y-ey*x)*n[2])/length);const along=Math.max(0,Math.min(1,(x*ex+y*ey+z*ez)/(length*length)));edgeDistance=Math.min(edgeDistance,Math.hypot(x-along*ex,y-along*ey,z-along*ez));}
   if(minimum>eps){r.status='inside-fragment';r.fragment=i;break;}if(minimum>=0||edgeDistance<=eps)boundary=true;
  }
  if(r.status!=='inside-fragment'&&boundary)r.status='boundary-band';if(!this.isCurrent(revision))r.status='invalid';return r;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.#snapshot=null;this.ma.dispose();this.mb.dispose();}
}
