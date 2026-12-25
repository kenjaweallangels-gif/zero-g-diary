import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {WardroomModel} from './WardroomModel.js';
import {WardroomDrinkModel} from './WardroomDrinkModel.js';
import {WardroomAssembly} from './WardroomAssembly.js';
import {MERIDIAN_WARDROOM as D,WARDROOM_INDEX as P} from '../MeridianLayout.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

/** Station-frame scene/interaction adapter; manual blockage never imparts a player impulse.
 * Placement is a discrete retained-object handoff, not an implemented hand animation or force solver. */
export class WardroomSystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new WardroomModel();this.drinks=new WardroomDrinkModel();this.drinkingIndex=-1;this.assembly=new WardroomAssembly(ctx,this.model);
  const a=this.assembly,g=a.group;g.position.set(D.x,D.y,D.z);zone.group.add(g);g.updateMatrix();this.matrix=g.matrix.clone();this.baseQ=g.quaternion.clone();
  this.targets=a.targets;this.axis=new T.Vector3(1,0,0);this.rotation=new T.Quaternion();this.pivot=new T.Vector3(0,D.hingeY,D.hingeZ);
  this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();this.solids=[];
  const solid=(name,p,half)=>{const c={type:'box',name:'MERIDIAN '+name,center:new T.Vector3(...p).applyMatrix4(this.matrix),halfSize:new T.Vector3(...half),quaternion:this.baseQ.clone()};zone.solids.push(c);this.solids.push(c);return c;};
  solid('wardroom returned back frame',[0,0,.013],[.50,D.trackAcross+.0205,.026]);
  solid('wardroom fixed hinge',[0,D.hingeY,.060],[.46,.070,.018]);
  for(const x of [-.43,.43])solid('wardroom opening stop',[x,D.hingeY+.021,.08125],[.0125,.014,.03425]);
  solid('wardroom fixed indexing plate',[P.plateX,P.plateY,P.plateZ],[P.plateThickness/2,P.plateHeight/2,P.plateWidth/2]);
  solid('wardroom folded-leaf receiving bracket',[0,-.150,.026],[.36,.020,.027]);
  // Include invisible empty slot bodies at their maximum envelope, without per-frame Box3 work.
  a.leaf.updateWorldMatrix(true,true);const inv=a.leaf.matrixWorld.clone().invert(),rel=new T.Matrix4(),box=new T.Box3(),part=new T.Box3();
  a.leaf.traverse(mesh=>{if(!mesh.isMesh)return;mesh.geometry.computeBoundingBox();rel.multiplyMatrices(inv,mesh.matrixWorld);part.copy(mesh.geometry.boundingBox).applyMatrix4(rel);box.union(part);});
  this.localCenter=box.getCenter(new T.Vector3());const half=box.getSize(new T.Vector3()).multiplyScalar(.5);
  this.leafSolid=solid('wardroom moving meal/work leaf',[0,0,0],half.toArray());
  this.probe={type:'box',center:new T.Vector3(),halfSize:half,quaternion:new T.Quaternion()};
  for(const mat of a.parts.materials)interior.mats.bindAssemblyMaterial(mat,zone.set);
  g.traverse(mesh=>{if(!mesh.isMesh)return;mesh.layers.set(INTERIOR_LAYER);mesh.userData.noBatch=true;if(!mesh.isInstancedMesh&&mesh.geometry.attributes.position.count>120){mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry,{indirect:true});mesh.raycast=acceleratedRaycast;}interior.galley?.occluders.push(mesh);});
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.occluders=[zone.group];
  this.hover=null;this.aimAt=-Infinity;this.feedback='';this.feedbackUntil=0;this.update(0,ctx);
 }
 _pose(position,record){
  this.rotation.setFromAxisAngle(this.axis,(1-position)*Math.PI/2);
  record.center.copy(this.localCenter).applyQuaternion(this.rotation).add(this.pivot).applyMatrix4(this.matrix);record.quaternion.copy(this.baseQ).multiply(this.rotation);
 }
 prepare(dt,ctx){
  const m=this.model,p=ctx.player;m.obstructed=false;
  if(!(dt>0)||p?.state.mode!=='iva'||p.iva?.zone!==this.zone||Math.abs(m.hinge.target-m.hinge.position)<1e-6)return;
  this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
  const distance=Math.min(Math.abs(m.hinge.target-m.hinge.position),m.hinge.maxSpeed*Math.min(dt,.5)+.012),sign=Math.sign(m.hinge.target-m.hinge.position);
  for(let i=1;i<=8;i++){
   this._pose(m.hinge.position+sign*distance*i/8,this.probe);
   if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015){m.obstructed=true;break;}
  }
 }
 _drinkReady(){const m=this.model;return this._inReach()&&!this.ctx.player.state.suited&&m.hinge.position===1&&m.hinge.target===1&&!m.hinge.moving&&m.pin.position===0&&!m.pin.moving;}
 update(dt,ctx){
  const h=ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0);this.model.step(h);
  if(this.drinkingIndex>=0){
   const c=this.targets.get(this._aim(true));
   if(!this._drinkReady()||c?.action!=='drink'||c.index!==this.drinkingIndex||this.drinks.reason(this.model.slots[this.drinkingIndex]))this.drinkingIndex=-1;
  }
  this.drinks.update(h,this.model.slots,this.drinkingIndex,this.interior.galley?.model.ambientC??20);
  if(this.drinkingIndex>=0&&this.drinks.reason(this.model.slots[this.drinkingIndex]))this.drinkingIndex=-1;
  this.assembly.update();this._pose(this.model.hinge.position,this.leafSolid);
 }
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObjects(this.occluders,true,this.hits);
  for(let i=0;i<this.hits.length;i++){const mesh=this.hits[i].object;let shown=mesh.material.visible;for(let p=mesh;shown&&p;p=p.parent)shown=p.visible;if(!shown||mesh.userData.noCollide)continue;if(this.targets.has(mesh))this.hover=mesh;break;}return this.hover;
 }
 interact(){
  const mesh=this._aim(true);if(!mesh)return false;const c=this.targets.get(mesh),p=this.ctx.player;
  if(this.ctx.time.paused||this.ctx.time.rate>10)this.feedback='Снимите паузу и установите время не выше ×10';
  else if(c.action==='drink'){
   const packet=this.model.slots[c.index],reason=this.drinks.reason(packet);
   if(this.drinkingIndex===c.index){this.drinkingIndex=-1;this.feedback='Питьё остановлено';}
   else if(p.state.suited)this.feedback='Для питья снимите скафандр в шлюзе';
   else if(!this._drinkReady())this.feedback='Разложите стол и дождитесь фиксации';
   else if(reason)this.feedback=reason==='hot'?'Вода горячая: оставьте пакет остывать на столе':reason==='empty'?'Вода закончилась; оболочка остаётся в держателе':'Здесь можно пить воду только из пакета напитка';
   else{this.drinkingIndex=c.index;this.feedback='Питьё начато · смотрите на пакет · E — остановить';}
  }
  else if(c.action==='fold'){this.drinkingIndex=-1;this.model.command();this.feedback='Ручной стол: движение начато';this.ctx.audio?.play?.('click');}
  else{
   if(this.drinkingIndex===c.index)this.drinkingIndex=-1;
   p.foodInventory??=[];const taking=!!this.model.slots[c.index],ok=this.model.transfer(c.index,p.foodInventory);
   this.feedback=ok?(taking?'Пакет возвращён в личный запас':'Пакет закреплён за запаянные края'):this.model.reason==='crew-full'?'Личный запас заполнен: 4 пакета':this.model.reason==='moving'?'Дождитесь остановки и фиксации стола':'Сначала заберите пакет в камбузе';
   if(ok)this.ctx.audio?.play?.('click');this.assembly.update();
  }
  this.feedbackUntil=performance.now()+3500;return true;
 }
 prompt(){
  if(!this._inReach())return '';const mesh=this._aim(),m=this.model;
  if(mesh&&m.obstructed)return 'Освободите ход стола · E — изменить направление';
  if(mesh&&m.pin.moving)return m.pin.target>0?'Фиксатор освобождается · E — отменить':'Стол остановлен · фиксатор закрывается';
  if(!mesh)return performance.now()<this.feedbackUntil?this.feedback:'';
  const c=this.targets.get(mesh);
  if(c.action==='drink'&&this.drinkingIndex===c.index)return `Питьё: осталось ${Math.round(this.model.slots[c.index].waterKg*1000)} мл · E — остановить`;
  if(performance.now()<this.feedbackUntil)return this.feedback;
  if(c.action==='drink')return this.model.slots[c.index]?.kind==='drink'?`E — пить воду · ${Math.round(this.model.slots[c.index].waterKg*1000)} мл · ${this.drinks.temperature(this.model.slots[c.index]).toFixed(0)} °C`:'Пакет еды: приём пищи ещё не реализован · E по боковой ручке — забрать';
  return c.action==='fold'?'E — разложить / сложить стол':this.model.slots[c.index]?'E — забрать закреплённый пакет':'E — закрепить пакет из личного запаса';
 }
 dispose(){this.assembly.dispose();}
}
