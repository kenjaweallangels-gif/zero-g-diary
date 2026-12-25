import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {CommonRoomLightsModel} from './CommonRoomLightsModel.js';
import {CommonRoomLightsAssembly} from './CommonRoomLightsAssembly.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {MERIDIAN_COMMON_LIGHTS as D} from '../MeridianLayout.js';

/** Shared bus owns electrical stepping. This adapter owns only scene resources,
 * real switch interaction and the existing room's bounded illumination proxies. */
export class CommonRoomLightsSystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new CommonRoomLightsModel({fixtureCount:zone.commonLampCount});
  this.assembly=new CommonRoomLightsAssembly(ctx,this.model);zone.group.add(this.assembly.group);this.targets=new Set();this.assembly.selector.traverse(m=>{if(m.isMesh)this.targets.add(m);});
  for(const mat of this.assembly.parts.materials)interior.mats.bindAssemblyMaterial(mat,zone.set);
  this.assembly.group.traverse(m=>{if(!m.isMesh)return;m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;if(!m.isInstancedMesh&&m.geometry.attributes.position.count>120){m.geometry.boundsTree??=new MeshBVH(m.geometry,{indirect:true});m.raycast=acceleratedRaycast;}interior.galley?.occluders.push(m);interior.quarters?.occluders.push(m);});
  this.solids=[];for(const [x,top]of [[D.x,true],[D.x,false],[D.secondX,false]]){
   const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),top?Math.PI/2:-Math.PI/2),origin=new T.Vector3(x,D.y+(top?D.wall:-D.wall),0);
   const solid=(name,p,half)=>{const c={type:'box',name,center:new T.Vector3(...p).applyQuaternion(rotation).add(origin),halfSize:new T.Vector3(...half),quaternion:rotation.clone()};zone.solids.push(c);this.solids.push(c);};
   solid('MERIDIAN retained service-bay guard',[0,0,.002],[.5,.806,.018]);if(top){solid('MERIDIAN common-light controller',[0,0,.051],[.27,.19,.040]);solid('MERIDIAN manual light selector',[-.17,-.055,.107],[.075,.075,.016]);}
  }
  this.bus=interior.vectorSystems?.model;this.disconnect=this.bus?.connectConsumer('meridian-common-lamps',this.model);this.model.supplyPower=this.bus?.busLive===true;
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.hover=null;this.aimAt=-Infinity;
  this.owned=new Set();this.environment=[];this.liteMaterials=[];this.glows=[];this.noSupply={supplyPower:false};this.bound=false;this.update(0,ctx);
 }
 /** Called after preset conversion/material variants, before shader compilation. */
 afterMaterials(){
  if(this.bound)return;this.bound=true;const seen=new Set(),copies=new Map();
  this.zone.group.traverse(mesh=>{
   if(!mesh.isMesh||mesh.userData.interiorBucket?.startsWith('egress:'))return;
   const isLamp=mesh.userData.interiorBucket==='roomLamp:glow';
   // Preserve emergency/global unlit markings; control only named room diffusers.
   if(mesh.material===this.interior.mats.glow&&!isLamp)return;
   const bind=original=>{
    let material=original;
    if(isLamp||this.interior.lite){if(!copies.has(original)){const clone=original.clone();clone.onBeforeCompile=original.onBeforeCompile;clone.customProgramCacheKey=original.customProgramCacheKey;copies.set(original,clone);this.owned.add(clone);}material=copies.get(original);}
    if(!seen.has(material)){seen.add(material);if(isLamp)this.glows.push({material,color:material.color.clone()});else if(this.interior.lite&&material.color)this.liteMaterials.push({material,color:material.color.clone()});else if(material.envMap)this.environment.push({material,base:material.envMapIntensity});}
    return material;
   };
   mesh.material=Array.isArray(mesh.material)?mesh.material.map(bind):bind(mesh.material);
  });this.update(0,this.ctx);
 }
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObject(this.zone.group,true,this.hits);
  for(const hit of this.hits){let shown=hit.object.material.visible;for(let p=hit.object;shown&&p;p=p.parent)shown=p.visible;if(!shown)continue;if(this.targets.has(hit.object))this.hover=hit.object;break;}return this.hover;
 }
 interact(){if(!this._aim(true))return false;if(!this.ctx.time.paused&&this.ctx.time.rate<=10){this.model.command();this.ctx.audio?.play?.('click');}return true;}
 prompt(){if(!this._aim())return '';if(this.ctx.time.paused||this.ctx.time.rate>10)return 'Общий свет: снимите паузу, ход времени не выше ×10';return `E — общий свет: ${['отключён','ночной','рабочий'][this.model.selector.target]} → следующий режим`;}
 update(dt,ctx){
  if(!this.disconnect)this.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0),this.noSupply);
  const fraction=this.model.outputFraction;this.zone.lightIntensity=fraction;
  for(let i=0;i<this.glows.length;i++){const p=this.glows[i];p.material.color.copy(p.color).multiplyScalar(fraction);}
  // Local PMREM/baked-light response is an approximation. Direct window sunlight stays independent.
  for(let i=0;i<this.environment.length;i++){const p=this.environment[i];p.material.envMapIntensity=p.base*(.02+.98*fraction);}
  for(let i=0;i<this.liteMaterials.length;i++){const p=this.liteMaterials[i];p.material.color.copy(p.color).multiplyScalar(.06+.94*fraction);}
  this.assembly.update();
 }
 dispose(){this.disconnect?.();this.assembly.dispose();for(const m of this.owned)m.dispose();}
}
