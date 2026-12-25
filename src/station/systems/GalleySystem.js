import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {GalleyModel} from './GalleyModel.js';
import {GalleyAssembly} from './GalleyAssembly.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';
import {MERIDIAN_GALLEY} from '../MeridianLayout.js';

const REASONS={'no-power':'Нет питания на шине','no-water-supply':'Линия ВЕКТОРА не подключена','stop-dispensing':'Сначала остановите дозирование',
 'dock-occupied':'Сначала освободите гнездо пакета','no-packages':'Запас пакетов исчерпан','connect-package':'Сначала установите пакет',
 'package-full':'Пакет уже заполнен','no-water':'Запас воды исчерпан','stop-warmer':'Сначала выключите подогреватель',
 'meal-required':'Нужен пакет еды','open-warmer':'Сначала полностью откройте крышку','rehydrate-meal':'Сначала залейте воду в пакет',
 'place-meal':'Пакет не закреплён в подогревателе','close-warmer':'Закройте крышку','no-package':'Пакета нет','stop-appliance':'Сначала остановите выдачу или подогрев'};

/** Scene adapter. The shared VECTOR bus owns physics stepping; room update only handles geometry.
 * Galley initial water/food is authored launched cargo, not a refill duplicated from the WPA. */
export class GalleySystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new GalleyModel();this.assembly=new GalleyAssembly(ctx,this.model);
  this.assembly.group.position.set(MERIDIAN_GALLEY.x,MERIDIAN_GALLEY.y,MERIDIAN_GALLEY.z);zone.group.add(this.assembly.group);this.assembly.group.updateMatrix();this.matrix=this.assembly.group.matrix.clone();this.quaternion=this.assembly.group.quaternion.clone();
  this.targets=this.assembly.targets;this.solids=[];
  const solid=(name,p,half)=>{const record={type:'box',name:'MERIDIAN '+name,center:new T.Vector3(...p).applyMatrix4(this.matrix),halfSize:new T.Vector3(...half),quaternion:this.quaternion.clone()};zone.solids.push(record);this.solids.push(record);return record;};
  const frame=this.assembly.bay.userData.frameProfile;
  solid('galley mounting backplane',[0,0,-.37],[1.03,frame.outerHalfHeight,.012]);
  for(const side of [-1,1]){
   solid('galley side frame',[side*1.025,0,-.14],[.025,frame.outerHalfHeight,.22]);solid('galley cross frame',[0,side*(frame.outerHalfHeight-.02),-.14],[1,.02,.22]);solid('warmer returned side',[-.525+side*.425,-.22,-.12],[.011,.28,.215]);
   for(const x of [-.96,.96])solid('galley track clamp',[x,side*(frame.outerHalfHeight+frame.trackAcross+frame.rail.width/2+.008)/2,frame.rail.standOff],[.04,(frame.trackAcross+frame.rail.width/2+.008-frame.outerHalfHeight)/2,.016]);
  }
  solid('warmer contact heating plate',[-.525,-.22,-.24],[.365,.225,.018]);
  solid('warmer control enclosure',[-.525,.46,-.10],[.425,.195,.19]);
  const commandRail=this.assembly.commandRail,railShape=commandRail.geometry.userData.formedCover;
  solid('warmer command rail',commandRail.position.toArray(),[railShape.width/2,railShape.height/2,railShape.depth/2]);
  solid('dispenser controller and heater',[.525,.385,-.114],[.436,.316,.226]);
  const utility=this.assembly.dispenserUtility,utilityShape=utility.geometry.userData.formedCover;solid('dispenser fixed manifold',utility.position.toArray(),[utilityShape.width/2,utilityShape.height/2,utilityShape.depth/2]);
  for(const module of this.assembly.readoutModules)solid(`${module.kind} readout assembly`,module.frontEnvelope.center,module.frontEnvelope.half);
  solid('metered outlet upper line',[.525,-.02,.095],[.004,.004,.075]);solid('metered outlet drop',[.525,-.055,.17],[.004,.039,.004]);
  solid('guarded needle carrier',[.525,-.110,.17],[.022,.0325,.022]);solid('retained package ledge',[.525,-.418,.155],[.115,.0125,.035]);
  for(const part of [...this.assembly.captureRails,...this.assembly.captureArms])solid(part.mesh.name,part.center,part.half);
  solid('closed food cassettes',[0,-.65,-.15],[1.025,.131,.205]);
  this.lidSolid=solid('captured warmer door',[-.525,-.22,.12],[.425,.28,.016]);
  this.lidHandleSolid=solid('warmer pull grip',[-.525,-.02,.195],[.175,.016,.016]);
  this.probe={...this.lidSolid,center:this.lidSolid.center.clone(),quaternion:this.lidSolid.quaternion.clone()};
  this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();this.lidQ=new T.Quaternion();this.axis=new T.Vector3(1,0,0);
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.occluders=[];
  this._hover=null;this._aimAt=-Infinity;this.feedback='';this.feedbackUntil=0;
  this.environmentInput={supplyPower:false};
  for(const material of this.assembly.parts.materials)interior.mats.bindAssemblyMaterial(material,zone.set);
  this.assembly.group.traverse(m=>{if(m.isMesh||m.isLight)m.layers.set(INTERIOR_LAYER);if(m.isMesh)m.userData.noBatch=true;});
  zone.group.updateMatrixWorld(true);zone.group.traverse(mesh=>{if(mesh.isMesh&&!mesh.userData.noCollide){
   if(!mesh.isInstancedMesh&&mesh.geometry.attributes.position.count>120){mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry,{indirect:true});mesh.raycast=acceleratedRaycast;}
   this.occluders.push(mesh);
  }});
  const bus=interior.vectorSystems?.model;this.disconnect=bus?.connectConsumer('meridian-galley',this.model,{water:true});if(!bus)this.model.supplyPower=false;
  this.update(0,ctx);
 }
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this._aimAt<100)return this._hover;this._aimAt=now;this._hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObjects(this.occluders,false,this.hits);
  for(let i=0;i<this.hits.length;i++){
   const mesh=this.hits[i].object;let shown=mesh.material.visible;for(let parent=mesh;shown&&parent;parent=parent.parent)shown=parent.visible;
   if(!shown)continue;if(this.targets.has(mesh))this._hover=mesh;break;
  }return this._hover;
 }
 interact(){
  const mesh=this._aim(true);if(!mesh)return false;const control=this.targets.get(mesh),player=this.ctx.player;
  if(this.ctx.time.paused||this.ctx.time.rate>10)this.feedback='Снимите паузу и установите ход времени не выше ×10';
  else if(control.action==='take'&&(player.foodInventory?.length||0)>=4)this.feedback='Личный запас заполнен: 4 пакета';
  else{
   const ok=this.model.command(control.action);this.feedback=ok?`${control.label}: команда принята`:(REASONS[this.model.reason]||'Действие недоступно');
   if(ok&&control.action==='take'){player.foodInventory??=[];player.foodInventory.push(this.model.lastTaken);this.feedback=`В личном запасе ${player.foodInventory.length} / 4 пакетов`;}
   if(ok)this.ctx.audio?.play?.('click');
  }
  this.feedbackUntil=performance.now()+4500;this.assembly.update(true);return true;
 }
 prompt(){if(!this._inReach())return '';const mesh=this._aim();if(performance.now()<this.feedbackUntil)return this.feedback;if(!mesh)return '';const c=this.targets.get(mesh);return `E — ${c.label}`;}
 _lidPose(position,record,handle=false){
  const angle=position*1.35,c=Math.cos(angle),s=Math.sin(angle),y=handle ? .48 : .28,z=handle ? .075 : 0;
  record.center.set(-.525,-.50+y*c-z*s,.12+y*s+z*c).applyMatrix4(this.matrix);
  this.lidQ.setFromAxisAngle(this.axis,angle);record.quaternion.copy(this.quaternion).multiply(this.lidQ);
 }
 prepare(dt,ctx){
  const m=this.model,p=ctx.player;m.lidObstructed=false;if(!(dt>0)||p?.state.mode!=='iva'||p.iva?.zone!==this.zone||Math.abs(m.lid.target-m.lid.position)<1e-6)return;
  this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
  const distance=Math.min(Math.abs(m.lid.target-m.lid.position),m.lid.maxSpeed*Math.min(dt,.5)+.012),direction=Math.sign(m.lid.target-m.lid.position);
  for(let i=1;i<=8;i++){
   this._lidPose(m.lid.position+direction*distance*i/8,this.probe);
   if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015){m.lidObstructed=true;break;}
   this.probe.halfSize=this.lidHandleSolid.halfSize;this._lidPose(m.lid.position+direction*distance*i/8,this.probe,true);
   const blocked=colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015;this.probe.halfSize=this.lidSolid.halfSize;
   if(blocked){m.lidObstructed=true;break;}
  }
 }
 update(dt,ctx){
  if(!this.disconnect)this.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0),this.environmentInput);
  this.assembly.update();this._lidPose(this.model.lid.position,this.lidSolid);this._lidPose(this.model.lid.position,this.lidHandleSolid,true);
 }
 dispose(){this.disconnect?.();this.assembly.dispose();}
}
