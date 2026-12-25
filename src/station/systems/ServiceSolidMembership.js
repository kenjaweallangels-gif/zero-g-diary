import * as T from 'three';
import {RigidSurfaceField} from '../../shuttle/RigidSurfaceField.js';
import {RigidSolidClassifier} from '../../shuttle/RigidSolidClassifier.js';

/** World-frame adapter to the existing frozen per-part winding classifier.
 * Outside points/vertices are only initial occupancy prerequisites, never a
 * whole-volume or motion certificate. Boundary/open/budget cases stay unresolved.
 * Owns the snapshot, not the borrowed render geometry; queries reuse storage. */
export class ServiceSolidMembership{
 constructor(root,{maxVertexTests=20000,...classifierOptions}={}){
  if(!Number.isInteger(maxVertexTests)||maxVertexTests<1)throw new RangeError('Positive vertex budget required');
  this.root=root;this.maxVertexTests=maxVertexTests;this.surface=new RigidSurfaceField(root,{paddingM:1e-8});
  try{this.solid=new RigidSolidClassifier(this.surface,classifierOptions);}catch(error){this.surface.dispose();throw error;}
  this.disposed=false;this._pose=new T.Matrix4();this._inverse=new T.Matrix4();this._meshPose=new T.Matrix4();this._world=new T.Vector3();this._local=new T.Vector3();
  this.pointResult={status:'invalid',reason:'not-queried',part:-1,winding:NaN,triangleTests:0,worldPoint:new T.Vector3(),localPoint:new T.Vector3(),pointOnly:true};
  this.vertexResult={status:'invalid',reason:'not-queried',testedVertices:0,insideVertices:0,unresolvedVertices:0,triangleTests:0,vertex:-1,worldPoint:new T.Vector3(),verticesOnly:true};
 }
 _begin(){if(this.disposed||!this.solid.isCurrent())return false;const e=this.root.matrixWorld.elements;if(Math.max(Math.abs(e[12]),Math.abs(e[13]),Math.abs(e[14]))*Number.EPSILON*64>this.solid.boundaryGuardM)return false;this._pose.copy(this.root.matrixWorld);this._inverse.copy(this._pose).invert();return true;}
 _end(){if(this.disposed||!this.solid.isCurrent())return false;for(let i=0;i<16;i++)if(this.root.matrixWorld.elements[i]!==this._pose.elements[i])return false;return true;}
 _point(point){this._local.copy(point).applyMatrix4(this._inverse);return this.solid.classifyPoint(this._local);}
 classifyWorldPoint(point){
  const r=this.pointResult;r.status='invalid';r.reason='invalid-point-or-stale-source';r.part=-1;r.winding=NaN;r.triangleTests=0;r.worldPoint.set(NaN,NaN,NaN);r.localPoint.set(NaN,NaN,NaN);
  if(!Number.isFinite(point?.x)||!Number.isFinite(point?.y)||!Number.isFinite(point?.z)||!this._begin())return r;
  const q=this._point(point);r.status=q.status;r.reason=q.reason;r.part=q.part;r.winding=q.winding;r.triangleTests=q.triangleTests;r.worldPoint.copy(point);r.localPoint.copy(this._local);
  if(!this._end()){r.status='invalid';r.reason='source-changed-during-query';}return r;
 }
 assessMeshVertices(mesh){
  const r=this.vertexResult;r.status='invalid';r.reason='invalid-mesh-or-stale-source';r.testedVertices=r.insideVertices=r.unresolvedVertices=r.triangleTests=0;r.vertex=-1;r.worldPoint.set(NaN,NaN,NaN);
  const g=mesh?.geometry,p=g?.attributes?.position;if(!mesh?.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.isBatchedMesh||!p||p.isInterleavedBufferAttribute||p.count<1||p.itemSize!==3||!this._begin())return r;
  const morph=mesh.morphTargetInfluences;if(morph)for(let i=0;i<morph.length;i++)if(morph[i]!==0)return r;
  mesh.updateWorldMatrix(true,false);this._meshPose.copy(mesh.matrixWorld);if(!this._meshPose.elements.every(Number.isFinite))return r;const version=p.version;let status='outside-vertices',reason='all-tested-vertices-outside';
  for(let i=0;i<p.count;i++){
   if(r.testedVertices>=this.maxVertexTests){status='unresolved';reason='vertex-budget';break;}
   this._world.fromBufferAttribute(p,i).applyMatrix4(this._meshPose);const q=this._point(this._world);r.testedVertices++;r.triangleTests+=q.triangleTests;
   if(q.status==='invalid'){status='invalid';reason=q.reason;break;}
   if(q.status==='inside'){r.insideVertices++;r.vertex=i;r.worldPoint.copy(this._world);status='inside-vertex';reason='vertex-inside-target-material';break;}
   if(q.status!=='outside'){r.unresolvedVertices++;status='unresolved';reason=q.reason;}
  }
  mesh.updateWorldMatrix(true,false);let current=mesh.geometry===g&&g.attributes.position===p&&p.version===version&&this._end();for(let i=0;i<16;i++)if(mesh.matrixWorld.elements[i]!==this._meshPose.elements[i])current=false;
  r.status=current?status:'invalid';r.reason=current?reason:'source-changed-during-query';return r;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.solid.dispose();this.surface.dispose();}
}
