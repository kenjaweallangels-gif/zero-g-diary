import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {WaterProcessor} from './WaterProcessor.js';
import {ServiceWaterRack} from './ServiceWaterRack.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

const ACTIONS=Object.freeze({power:'Питание',feed:'Подача воды',pump:'Циркуляционный насос',heater:'Нагрев контура',drain:'Осушить контур',drawer:'Выдвинуть / закрыть каретку',filter:'Заменить комплект фильтров'});
const REASONS=Object.freeze({'close-service-drawer':'Сначала закройте каретку','power-or-enclosure':'Нужно питание и закрытая каретка',
 'wet-powered-loop-required':'Нужен заполненный контур с питанием','isolate-power':'Сначала отключите питание','close-feed-valve':'Перекройте подачу и дождитесь закрытия клапана',
 'reject-tank-full':'Дренажная ёмкость заполнена','isolate-bleed-drain':'Отключите питание, перекройте подачу и осушите контур',
 'open-isolated-drawer':'Сначала полностью выдвиньте осушенную каретку','no-spare-filter':'Запас сменных комплектов исчерпан',
 'no-water-reserve':'Резерв воды исчерпан','isolate-air-before-service':'Выключите вентилятор и очистку CO₂, дождитесь остановки','no-sorbent':'Запас сорбента исчерпан'});

/** One mounted, isolated finite-inventory skid. It does not silently refill the station's crew supply.
 * Local service dynamics follow the existing occupied-mechanism rule: pause / time rate >10 fixes them;
 * orbital jumps do not synthesize or rewind maintenance. Ordinary simulation time <=10 is integrated.
 * Static proxy records and the moving tray record are created before Interior.solidsFor caches them. */
export class ServiceWaterSystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new WaterProcessor();
  this.rack=new ServiceWaterRack(ctx,this.model,{withStores:true});
  this.controls=new Map([...this.rack.targets].map(([mesh,action])=>[mesh,{model:this.model,action,label:ACTIONS[action]}]));
  this.environmentInput={sunVisible:1,crewPresent:false};
  // Bay 6, starboard. Front +Z becomes station -Z. Shoes meet the closed bay mounting plane.
  this.rack.group.position.set(27.525,-8,.83);this.rack.group.rotation.y=Math.PI;zone.group.add(this.rack.group);
  this.rack.group.updateMatrix();this.matrix=this.rack.group.matrix.clone();this.inverse=this.matrix.clone().invert();
  this.quaternion=this.rack.group.quaternion.clone();
  // Closed mounting plates and load rails replace the old one-sided decorative bay backplanes.
  for(const x of [0,1.05]){
   this.rack.box(this.rack.group,[x,0,-.465],[1.04,1.64,.03],this.rack.mats.paint,'Closed service bay mounting plane');
   for(const y of [-.77,.77])this.rack.box(this.rack.group,[x,y,-.444],[1.02,.08,.012],this.rack.mats.frame,'Continuous load rail under mounting shoes');
  }
  this.rack.captureInventory();
  for(const material of this.rack.materials)interior.mats.bindAssemblyMaterial(material,zone.set);
  this.rack.group.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;m.castShadow=false;m.receiveShadow=false;}});
  this.rack.group.updateMatrixWorld(true);
  this.fixed=[];
  const solid=(name,p,half)=>{const s={type:'box',name,center:new T.Vector3(...p).applyMatrix4(this.matrix),halfSize:new T.Vector3(...half),quaternion:this.quaternion.clone()};zone.solids.push(s);return s;};
  this.fixed.push(solid('WR-01 fixed enclosure and frame',[0,0,-.17],[.52,.82,.28]),solid('WR-01 finite reservoir frame',[1.05,0,-.17],[.52,.82,.28]));
  this.traySolid=solid('WR-01 moving maintenance tray',[0,-.2,-.11],[.36,.51,.20]);
  this.probe={...this.traySolid,center:this.traySolid.center.clone()};
  this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.local=new T.Vector3();this.normal=new T.Vector3();
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.occluders=[];
  // Include the actual room geometry, so a case or neighbouring panel can hide a control.
  zone.group.traverse(m=>{if(m.isMesh&&!m.userData.noCollide)this.occluders.push(m);});
  this._aimAt=-Infinity;this._hover=null;this._feedback='';this._feedbackUntil=0;
  this.update(0,ctx);
 }
 _inReachContext(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this._aimAt<100)return this._hover;this._aimAt=now;this._hover=null;
  if(!this._inReachContext())return null;
  if(!this.lifeSupport){this.local.copy(this.ctx.player.position).applyMatrix4(this.inverse);if(this.local.z<.1||this.local.z>1.65||Math.abs(this.local.x)>.9)return null;}
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;
  this.ray.intersectObjects(this.occluders,false,this.hits);
  const hit=this.hits[0];if(hit&&this.controls.has(hit.object))this._hover=hit.object;
  return this._hover;
 }
 interact(){
  const mesh=this._aim(true);if(!mesh)return false;
  if(this.ctx.time.paused){this._feedback='Снимите паузу для обслуживания';}
  else {
   const info=this.controls.get(mesh),ok=info.model.command(info.action);
   this._feedback=ok?`${info.label}: команда принята`:(REASONS[info.model.reason]||'Действие заблокировано');
   if(ok)this.ctx.audio?.play?.('click');
  }
  this._feedbackUntil=performance.now()+5500;this.rack._labelAt=-Infinity;if(this.interior.vectorSystems)this.interior.vectorSystems._labelAt=-Infinity;this.rack.update();return true;
 }
 prompt(){
  if(!this._inReachContext())return '';
  const mesh=this._aim(),m=this.model;
  if(this.ctx.time.rate>10)return 'WR-01 · местные механизмы фиксированы при ходе времени выше ×10';
  if(m.drawerObstructed)return 'Каретка остановлена: освободите место перед ней';
  if(performance.now()<this._feedbackUntil)return this._feedback;
  if(!mesh)return '';const info=this.controls.get(mesh),source=info.model;
  return `E — ${info.label} · ${source.pressureKpa.toFixed(1)} кПа · ${source.temperatureC.toFixed(1)} °C`;
 }
 _obstructed(dt){
  const m=this.model,p=this.ctx.player;if(!this._inReachContext()||Math.abs(m.drawer.target-m.drawer.position)<1e-6)return false;
  // Conservative two-sphere crew proxy, as in EyeContact. Stop before moving into the crew;
  // opening is never implemented as a teleport/push out of the aisle.
  const next=m.drawer.position+Math.sign(m.drawer.target-m.drawer.position)*Math.min(Math.abs(m.drawer.target-m.drawer.position),m.drawer.maxSpeed*dt+.012);
  this.probe.center.set(0,-.2,-.11+next).applyMatrix4(this.matrix);
  this.back.set(0,0,1).applyQuaternion(p.body.quaternion);
  this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);
  this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
  return colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015;
 }
 update(dt,ctx){
  const elapsed=ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0);
  this.model.drawerObstructed=this._obstructed(Math.min(elapsed,.25));
  if(this.lifeSupport){
   this.environmentInput.sunVisible=ctx.orbit?.local?.sunVisible??1;
   this.environmentInput.crewPresent=ctx.player?.iva?.zone===this.zone&&!ctx.player?.state.suited;
   this.lifeSupport.update(elapsed,this.environmentInput);
  }else this.model.update(elapsed);
  this.rack.update();
  this.traySolid.center.set(0,-.2,-.11+this.model.drawer.position).applyMatrix4(this.matrix);
 }
 registerControls(controls){
  for(const [mesh,info] of controls)this.controls.set(mesh,info);
  this.occluders.length=0;this.zone.group.traverse(m=>{if(m.isMesh&&!m.userData.noCollide){
   if(!m.isInstancedMesh&&m.geometry.attributes.position.count>120){m.geometry.boundsTree??=new MeshBVH(m.geometry,{indirect:true});m.raycast=acceleratedRaycast;}
   this.occluders.push(m);
  }});
 }
 dispose(){this.rack.dispose();}
}
