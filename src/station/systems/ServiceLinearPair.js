import * as T from 'three';
import {MeshLinearSurfaceSweep} from '../../core/MeshLinearSurfaceSweep.js';
import {ServiceSolidMembership} from './ServiceSolidMembership.js';

/** Cold nominal-fill assessment of two strictly separated rigid leaf meshes.
 * Combines both initial occupancy directions with initial/whole linear surface
 * tests. Contact/open/budget cases cannot clear. No physical service action,
 * material law, rotation, whole scene, pressure or force qualification. */
export class ServiceLinearPair{
 constructor(moving,fixed,{epsilonM=5e-8,maxSurfaceTriangleTests=1000000,maxVertexTests=20000,maxMembershipTriangleTests=300000}={}){
  for(const mesh of[moving,fixed])if(!mesh?.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.isBatchedMesh||mesh.children.length)throw new TypeError('Rigid leaf meshes required');
  this.moving=moving;this.fixed=fixed;this.sweep=new MeshLinearSurfaceSweep({epsilonM,maxTriangleTests:maxSurfaceTriangleTests});
  this.movingMembership=new ServiceSolidMembership(moving,{maxVertexTests,maxTriangleTests:maxMembershipTriangleTests});
  try{this.fixedMembership=new ServiceSolidMembership(fixed,{maxVertexTests,maxTriangleTests:maxMembershipTriangleTests});}catch(error){this.movingMembership.dispose();throw error;}
  this.disposed=false;this._movingPose=new T.Matrix4();this._fixedPose=new T.Matrix4();this._delta=new T.Vector3();this._zero=new T.Vector3();
  this.result={status:'invalid',reason:'not-queried',testedVertices:0,membershipTriangleTests:0,surfaceTriangleTests:0,first:null,physicalQualified:false,wholeSceneQualified:false,fillRule:'per-part-nonzero-winding'};
 }
 _current(){return !this.disposed&&this.movingMembership.solid.isCurrent()&&this.fixedMembership.solid.isCurrent();}
 _finish(status,reason,first=null){const r=this.result;r.status=status;r.reason=reason;r.first=first;if(!this._current()){r.status='invalid';r.reason='stale-source';return r;}for(let i=0;i<16;i++)if(this.moving.matrixWorld.elements[i]!==this._movingPose.elements[i]||this.fixed.matrixWorld.elements[i]!==this._fixedPose.elements[i]){r.status='invalid';r.reason='source-pose-changed-during-assessment';break;}return r;}
 assess(deltaWorld){
  const r=this.result;r.status='invalid';r.reason='invalid-displacement-or-source';r.testedVertices=r.membershipTriangleTests=r.surfaceTriangleTests=0;r.first=null;
  if(!Number.isFinite(deltaWorld?.x)||!Number.isFinite(deltaWorld?.y)||!Number.isFinite(deltaWorld?.z)||!this._current())return r;
  this._delta.copy(deltaWorld);this._movingPose.copy(this.moving.matrixWorld);this._fixedPose.copy(this.fixed.matrixWorld);
  for(const membership of[this.movingMembership,this.fixedMembership]){const s=membership.solid.stats;if(s.unqualifiedParts||s.nonManifoldClosedParts||s.ignoredDegenerateTriangles)return this._finish('unresolved','unqualified-solid-topology');}
  for(let side=0;side<2;side++){
   const membership=side?this.movingMembership:this.fixedMembership,mesh=side?this.fixed:this.moving,q=membership.assessMeshVertices(mesh);r.testedVertices+=q.testedVertices;r.membershipTriangleTests+=q.triangleTests;
   if(q.status==='inside-vertex')return this._finish('contained-overlap',side?'fixed-vertex-inside-moving':'moving-vertex-inside-fixed',{side,vertex:q.vertex,worldPoint:q.worldPoint.toArray()});
   if(q.status!=='outside-vertices')return this._finish(q.status==='invalid'?'invalid':'unresolved','initial-membership:'+q.reason);
  }
  const initial=this.sweep.test(this.moving,this.fixed,this._zero);r.surfaceTriangleTests+=initial.triangleTests;
  if(initial.blocked)return this._finish(initial.kind==='triangle-budget'?'unresolved':initial.kind.startsWith('invalid')?'invalid':'initial-surface-contact','initial-surfaces:'+initial.kind,initial.first??null);
  const motion=this.sweep.test(this.moving,this.fixed,this._delta);r.surfaceTriangleTests+=motion.triangleTests;
  if(motion.blocked)return this._finish(motion.kind==='triangle-budget'?'unresolved':motion.kind.startsWith('invalid')?'invalid':'swept-surface-contact','linear-surfaces:'+motion.kind,motion.first??null);
  return this._finish('clear-nominal-linear-pair','bidirectional-initial-membership-and-all-linear-surfaces-clear');
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.movingMembership.dispose();this.fixedMembership.dispose();this.sweep=null;}
}
