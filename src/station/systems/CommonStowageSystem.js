import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {CommonStowageModel} from './CommonStowageModel.js';
import {CommonStowageAssembly} from './CommonStowageAssembly.js';
import {COMMON_STOWAGE as D} from '../CommonStowageLayout.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

/** Scene adapter for passive packed supplies. A blocked cassette stops in place;
 * it never pushes the astronaut or consumes electrical power. */
export class CommonStowageSystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.zone=zone;this.model=new CommonStowageModel();this.assembly=new CommonStowageAssembly(ctx,this.model);
  const a=this.assembly;zone.group.add(a.group);a.group.updateMatrixWorld(true);
  this.records=[];
  for(let i=0;i<a.bays.length;i++){
   const bay=a.bays[i],matrix=bay.root.matrix.clone(),rotation=bay.root.quaternion.clone();
   const solid=(name,p,half)=>{const c={type:'box',name:'MERIDIAN '+name,center:new T.Vector3(...p).applyMatrix4(matrix),halfSize:new T.Vector3(...half),quaternion:rotation.clone()};zone.solids.push(c);return c;};
   for(const side of [-1,1]){
    solid('common storage side',[side*(D.width-D.sheet)/2,0,-D.depth/2],[D.sheet/2,D.height/2,D.depth/2]);
    solid('common storage return',[0,side*(D.height-D.sheet)/2,-D.depth/2],[(D.width-2*D.sheet)/2,D.sheet/2,D.depth/2]);
   }
   solid('common storage rear',[0,0,-D.depth+D.sheet/2],[(D.width-2*D.sheet)/2,(D.height-2*D.sheet)/2,D.sheet/2]);
   solid('common storage strike',[.486,0,.014],[.006,.015,.015]);
   const moving=solid('retained common cargo cassette',[0,0,D.movingCenterZ],[D.movingHalfX,D.movingHalfY,D.movingHalfZ]);
   this.records.push({matrix,rotation,moving});
  }
  for(const material of a.parts.materials)interior.mats.bindAssemblyMaterial(material,zone.set);
  a.group.traverse(mesh=>{if(!mesh.isMesh)return;mesh.layers.set(INTERIOR_LAYER);mesh.userData.noBatch=true;
   if(!mesh.isInstancedMesh&&mesh.geometry.attributes.position.count>120){mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry,{indirect:true});mesh.raycast=acceleratedRaycast;}
   interior.galley?.occluders.push(mesh);interior.quarters?.occluders.push(mesh);
  });
  this.probe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(D.movingHalfX,D.movingHalfY,D.movingHalfZ),quaternion:new T.Quaternion()};
  this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();
  this.disconnect=interior.vectorSystems?.model.connectConsumer('meridian-common-stowage',this.model);
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.hover=null;this.aimAt=-Infinity;this.update(0,ctx);
 }
 _pose(index,position,out){const r=this.records[index];out.center.set(0,0,D.movingCenterZ+position).applyMatrix4(r.matrix);out.quaternion.copy(r.rotation);}
 prepare(dt,ctx){
  const p=ctx.player;
  for(let i=0;i<this.model.bays.length;i++){
   const b=this.model.bays[i],s=b.slide;b.obstructed=false;
   if(!(dt>0)||p?.state.mode!=='iva'||p.iva?.zone!==this.zone)continue;
   this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
   const distance=Math.min(Math.abs(s.target-s.position),s.maxSpeed*Math.min(dt,.5)+.012),sign=Math.sign(s.target-s.position);
   for(let k=1;k<=8&&distance>0;k++){
    this._pose(i,s.position+sign*distance*k/8,this.probe);
    if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015){b.obstructed=true;break;}
   }
  }
 }
 update(dt,ctx){if(!this.disconnect)this.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0));this.assembly.update();for(let i=0;i<this.records.length;i++)this._pose(i,this.model.bays[i].slide.position,this.records[i].moving);}
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObject(this.zone.group,true,this.hits);
  for(let i=0;i<this.hits.length;i++){const mesh=this.hits[i].object;let shown=mesh.material.visible;for(let p=mesh;shown&&p;p=p.parent)shown=p.visible;if(!shown||mesh.userData.noCollide)continue;if(this.assembly.targets.has(mesh))this.hover=mesh;break;}return this.hover;
 }
 interact(){const hit=this._aim(true);if(!hit)return false;if(!this.ctx.time.paused&&this.ctx.time.rate<=10){this.model.command(this.assembly.targets.get(hit));this.ctx.audio?.play?.('click');}return true;}
 prompt(){
  const hit=this._aim();if(!hit)return '';
  if(this.ctx.time.paused||this.ctx.time.rate>10)return 'Кассета: снимите паузу, время не выше ×10';
  const b=this.model.bays[this.assembly.targets.get(hit)];
  return b.obstructed?'Освободите ход кассеты · E — изменить направление':`E — ${b.spec.title.toLowerCase()}: ${b.slide.target>0?'закрыть':'выдвинуть'} · ${b.items.length} закреплённых пакетов`;
 }
 dispose(){this.disconnect?.();this.assembly.dispose();}
}
