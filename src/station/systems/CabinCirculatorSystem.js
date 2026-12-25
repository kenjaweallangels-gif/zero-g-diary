import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {CabinCirculatorModel} from './CabinCirculatorModel.js';
import {CabinCirculatorAssembly} from './CabinCirculatorAssembly.js';
import {MERIDIAN_CIRCULATOR as D} from '../MeridianLayout.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

/** Retained overhead unit. The shared bus advances the model exactly once;
 * this adapter updates render/collision poses and real visible controls only. */
export class CabinCirculatorSystem {
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new CabinCirculatorModel();this.assembly=new CabinCirculatorAssembly(ctx,this.model);zone.group.add(this.assembly.group);
  this.assembly.frame.updateMatrix();this.matrix=this.assembly.frame.matrix.clone();this.rotation=this.assembly.frame.quaternion.clone();this.solids=[];
  const solid=(name,p,half)=>{const s={type:'box',name:'MERIDIAN '+name,center:new T.Vector3(...p).applyMatrix4(this.matrix),halfSize:new T.Vector3(...half),quaternion:this.rotation.clone()};zone.solids.push(s);this.solids.push(s);return s;};
  solid('circulator retained bay guard',[0,0,.002],[.5,.806,.018]);solid('circulator closed plenum',[0,0,.174],[.46,.29,.148]);
  solid('circulator fixed outlet guard',[D.fanX,0,.325],[.153,.153,.005]);
  this.filterSolid=solid('circulator retained filter',[D.filterX,0,0],[D.filterRadius,D.filterRadius,.138]);
  // Body clearance includes the pull and guide shafts. Its shadow must follow
  // the thin circular cartridge, instead of drawing that broad box on the cover.
  this.filterShadow={type:'box',name:'MERIDIAN circular filter shadow',center:new T.Vector3(),halfSize:new T.Vector3(D.filterRadius,D.filterRadius,.020),quaternion:this.rotation,lightShape:'cylinder'};this.filterSolid.lightProxy=this.filterShadow;
  this.probe={type:'box',center:new T.Vector3(),halfSize:this.filterSolid.halfSize,quaternion:this.rotation};this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();
  for(const mat of this.assembly.parts.materials)interior.mats.bindAssemblyMaterial(mat,zone.set);
  this.assembly.group.traverse(m=>{if(!m.isMesh)return;m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;if(!m.isInstancedMesh&&m.geometry.attributes.position.count>120){m.geometry.boundsTree??=new MeshBVH(m.geometry,{indirect:true});m.raycast=acceleratedRaycast;}interior.galley?.occluders.push(m);interior.quarters?.occluders.push(m);});
  this.disconnect=interior.vectorSystems?.model.connectConsumer('meridian-air-circulator',this.model);this.noSupply={supplyPower:false};
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.hover=null;this.aimAt=-Infinity;this.update(0,ctx);
 }
 _pose(position,record){record.center.set(D.filterX,0,D.faceZ-.102+position).applyMatrix4(this.matrix);}
 prepare(dt,ctx){
  const m=this.model,p=ctx.player;m.obstructed=false;
  if(!(dt>0)||p?.state.mode!=='iva'||p.iva?.zone!==this.zone||Math.abs(m.filter.target-m.filter.position)<1e-6)return;
  this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
  const distance=Math.min(Math.abs(m.filter.target-m.filter.position),m.filter.maxSpeed*Math.min(dt,.5)+.012),sign=Math.sign(m.filter.target-m.filter.position);
  for(let i=1;i<=8;i++){
   this._pose(m.filter.position+sign*distance*i/8,this.probe);
   if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.015||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.015){m.obstructed=true;break;}
  }
 }
 update(dt,ctx){if(!this.disconnect)this.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0),this.noSupply);this.assembly.update();this._pose(this.model.filter.position,this.filterSolid);this.filterShadow.center.set(D.filterX,0,D.faceZ-.012+this.model.filter.position).applyMatrix4(this.matrix);}
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&p?.state.mode==='iva'&&p.iva?.zone===this.zone&&!p.state.sequence;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObject(this.zone.group,true,this.hits);
  for(const hit of this.hits){let shown=hit.object.material.visible;for(let p=hit.object;shown&&p;p=p.parent)shown=p.visible;if(!shown||hit.object.userData.noCollide)continue;this.hover=this.assembly.targets.get(hit.object)||null;break;}return this.hover;
 }
 interact(){const target=this._aim(true);if(!target)return false;if(!this.ctx.time.paused&&this.ctx.time.rate<=10&&this.model.command(target.action))this.ctx.audio?.play?.('click');return true;}
 prompt(){
  const target=this._aim();if(!target)return '';
  if(this.ctx.time.paused||this.ctx.time.rate>10)return 'Циркуляция: снимите паузу, ход времени не выше ×10';
  if(target.action==='mode')return this.model.sealed?`E — циркуляция: ${['отключена','тихая','усиленная'][this.model.mode]} → следующий режим`:'Циркуляция: сначала задвиньте фильтр';
  if(this.model.filter.target>0&&this.model.rpm>=60)return 'E — отменить обслуживание · вентилятор останавливается';
  return this.model.filter.target>0?'E — задвинуть фильтр · после закрытия включите циркуляцию':'E — выдвинуть фильтр · сначала остановится вентилятор';
 }
 dispose(){this.disconnect?.();this.assembly.dispose();}
}
