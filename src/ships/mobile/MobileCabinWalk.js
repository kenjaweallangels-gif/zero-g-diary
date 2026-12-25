import * as T from 'three';import {MeshBVH} from 'three-mesh-bvh';import {MOBILE_LAYOUT as L,validateInspectionHatches} from './MobileCraftLayout.js';
// Deliberately limited inspection proxy: upright 0.55 x 1.80 x 0.55m box, fixed deck.
// It is neither the ordinary player nor an articulated/force-bearing astronaut.
export class MobileCabinWalk{
 constructor(model){
  this.model=model;this.position=new T.Vector3(0,L.floorY,2.1);this.body=new T.Box3();this.entries=[];this.point=new T.Vector3();this.inverseRoot=new T.Matrix4();this.relative=new T.Matrix4();
  this.callbacks={intersectsBounds:b=>this.body.intersectsBox(b),intersectsTriangle:t=>this.body.intersectsTriangle(t)};
  model.root.updateMatrixWorld(true);this.inverseRoot.copy(model.root.matrixWorld).invert();
  for(const mesh of model.objects.values()){
   if(mesh.userData.noCollide)continue;const geometry=mesh.geometry.clone().applyMatrix4(this.relative.multiplyMatrices(this.inverseRoot,mesh.matrixWorld));geometry.computeBoundingBox();
   this.entries.push({mesh,geometry,tree:new MeshBVH(geometry,{indirect:true}),door:mesh.userData.id.endsWith('-hatch')});
  }
  this.place(0,2.1);
 }
 refreshDoors(){
  this.model.root.updateMatrixWorld(true);this.inverseRoot.copy(this.model.root.matrixWorld).invert();
  for(const e of this.entries){if(!e.door)continue;const source=e.mesh.geometry.attributes.position,p=e.geometry.attributes.position;this.relative.multiplyMatrices(this.inverseRoot,e.mesh.matrixWorld);
   for(let i=0;i<p.count;i++){this.point.fromBufferAttribute(source,i).applyMatrix4(this.relative);p.setXYZ(i,this.point.x,this.point.y,this.point.z);}p.needsUpdate=true;e.tree.refit();e.geometry.computeBoundingBox();
  }
 }
 blocked(x,z){
  // Initial placements are only inside the cabin. Meshes, including glazing, block motion.
  if(!Number.isFinite(x+z)||Math.abs(x)>1.7||z< -4.05||z>2.65)return true;
  // A 2mm sole inset avoids treating nominal deck contact as material penetration.
  this.body.min.set(x-.275,L.floorY+.002,z-.275);this.body.max.set(x+.275,L.floorY+1.80,z+.275);
  for(const e of this.entries)if(this.body.intersectsBox(e.geometry.boundingBox)&&e.tree.shapecast(this.callbacks))return true;
  return false;
 }
 place(x,z){if(this.blocked(x,z))throw new RangeError('Inspection standing placement blocked');this.position.set(x,L.floorY,z);}
 move(dx,dz){
  if(!Number.isFinite(dx)||!Number.isFinite(dz)||Math.hypot(dx,dz)>100)throw new RangeError('Invalid inspection movement');
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.04)),sx=dx/steps,sz=dz/steps;
  for(let i=0;i<steps;i++){
   if(!this.blocked(this.position.x+sx,this.position.z))this.position.x+=sx;
   if(!this.blocked(this.position.x,this.position.z+sz))this.position.z+=sz;
  }
  return this.position;
 }
 eye(target){return target.set(this.position.x,this.position.y+1.64,this.position.z);}
 setHatches(inner,outer){
  validateInspectionHatches(inner,outer);
  const previousInner=-this.model.doorPivots.inner.rotation.y/(Math.PI/2),previousOuter=this.model.doorPivots.outer.rotation.y/(Math.PI/2);
  // Do not change which hatch is open in one direct transition.
  if(previousInner>0&&outer>0||previousOuter>0&&inner>0)return false;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(inner-previousInner),Math.abs(outer-previousOuter))*90));
  for(let i=1;i<=steps;i++){
   this.model.setHatches(previousInner+(inner-previousInner)*i/steps,previousOuter+(outer-previousOuter)*i/steps);this.refreshDoors();
   if(this.blocked(this.position.x,this.position.z)){this.model.setHatches(previousInner,previousOuter);this.refreshDoors();return false;}
  }
  return true;
 }
 dispose(){for(const e of this.entries)e.geometry.dispose();this.entries.length=0;}
}
