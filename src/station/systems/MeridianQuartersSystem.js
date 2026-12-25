import * as T from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {QuarterModel} from './QuarterModel.js';
import {QuarterPouchModel} from './QuarterPouchModel.js';
import {QuarterRestModel} from './QuarterRestModel.js';
import {QuarterAssembly} from './QuarterAssembly.js';
import {QuarterStowageAssembly} from './QuarterStowageAssembly.js';
import {PERSONAL_STOWAGE as S} from '../QuarterStowageLayout.js';
import {QuarterWorkSurfaceAssembly} from './QuarterWorkSurfaceAssembly.js';
import {PRIVATE_WORK_SURFACE as D} from '../QuarterWorkSurfaceLayout.js';
import {QUARTER as Q,QUARTER_ROOMS,quarterDoorX} from '../MeridianQuartersLayout.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';
import {unionDistance} from '../interior/Volumes.js';

export class MeridianQuartersSystem{
 constructor(ctx,interior){
  this.ctx=ctx;this.interior=interior;this.main=interior.byId.get('hab2');this.model=new QuarterModel();this.pouches=new QuarterPouchModel();this.rest=new QuarterRestModel();this.restRoom=-1;this.restTextSecond=-1;this.restTextRoom=-1;this.restText='';this.rooms=[];
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.3;this.ray.firstHitOnly=true;this.pointer=new T.Vector2();this.hits=[];this.occluders=[];this.targets=new Map();
  this.restRay=new T.Raycaster();this.restRay.layers.set(INTERIOR_LAYER);this.restRay.far=1.3;this.restRay.firstHitOnly=true;this.restDirection=new T.Vector3();this.restHits=[];
  this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();this.probe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(Q.openingWidth/4,Q.openingHeight/2,Q.doorThickness/2),quaternion:new T.Quaternion()};
  this.stowageProbe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(S.movingHalfWidth,S.movingHalfHeight,S.movingHalfDepth),quaternion:new T.Quaternion()};
  this.workProbe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(D.halfX,D.halfY,D.halfZ),quaternion:new T.Quaternion()};this.pouchProbe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(),quaternion:new T.Quaternion()};this.workRotation=new T.Quaternion();this.workAxis=new T.Vector3(0,0,1);
  this.feedback='';this.feedbackUntil=0;this.hover=null;this.aimAt=-Infinity;this.noSupply={supplyPower:false};
  for(let index=0;index<QUARTER_ROOMS.length;index++){
   const zone=interior.byId.get(QUARTER_ROOMS[index].id);if(!zone)throw new Error('Missing private quarter volume');
   const assembly=new QuarterAssembly(ctx,this.model,index),facade=new T.Group();facade.name='MERIDIAN private front';interior.root.add(facade);
   const frontSet=zone.sets['front:'],frontMaterials=new Set(Object.values(frontSet).filter(m=>m?.isMaterial));
   for(const mesh of [...zone.group.children])if(frontMaterials.has(mesh.material))facade.add(mesh);
   zone.M.decompose(assembly.group.position,assembly.group.quaternion,assembly.group.scale);facade.add(assembly.group);facade.updateMatrixWorld(true);
   const q=new T.Quaternion().setFromRotationMatrix(zone.M),leaves=[];
   for(const side of [-1,1]){const record={type:'box',name:'MERIDIAN privacy leaf',center:new T.Vector3(),halfSize:this.probe.halfSize.clone(),quaternion:q.clone()};zone.solids.push(record);leaves.push({side,record});}
   const stowage=new QuarterStowageAssembly(assembly.parts,this.model.rooms[index].stowage,index);
   zone.M.decompose(stowage.group.position,stowage.group.quaternion,stowage.group.scale);zone.group.add(stowage.group);
   stowage.group.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;}});
   const workSurface=new QuarterWorkSurfaceAssembly(assembly.parts,this.model.rooms[index].workSurface,index);
   zone.M.decompose(workSurface.group.position,workSurface.group.quaternion,workSurface.group.scale);zone.group.add(workSurface.group);
   workSurface.group.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;}});
   for(const material of assembly.parts.materials)interior.mats.bindAssemblyMaterial(material,zone.set);
   const stowageBody={type:'box',name:'Retained personal cassette',center:new T.Vector3(S.x,S.y,S.z).applyMatrix4(zone.M),halfSize:new T.Vector3(S.width/2,S.height/2,S.depth/2),quaternion:q.clone()},stowageDrawer={type:'box',name:'Personal sliding drawer',center:new T.Vector3(),halfSize:this.stowageProbe.halfSize.clone(),quaternion:q.clone()};
   zone.solids.push(stowageBody,stowageDrawer);
   this.targets.set(stowage.handle,{index,action:'stowage',label:'Личный ящик: открыть / закрыть',face:-1});
   const workFixed={type:'box',name:'Private work-surface wall hinge',center:new T.Vector3(D.x+.0045,D.y,D.z).applyMatrix4(zone.M),halfSize:new T.Vector3(.046,.075,.205),quaternion:q.clone()},workLeaf={type:'box',name:'Private folding work surface',center:new T.Vector3(),halfSize:this.workProbe.halfSize.clone(),quaternion:q.clone()};
   zone.solids.push(workFixed,workLeaf);this.targets.set(workSurface.handle,{index,action:'work-surface',label:'Рабочая поверхность: разложить / сложить',face:-1});
   assembly.group.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;}});
   for(const [target,control]of assembly.targets)this.targets.set(target,control);
   const inverse=ctx.stationRoot.matrixWorld.clone().invert();
   assembly.group.traverse(mesh=>{if(!mesh.isMesh||assembly.targets.get(mesh)?.action==='rest'||(!assembly.targets.has(mesh)&&mesh.name!=='Retained live ventilation readout bezel'))return;
    mesh.geometry.computeBoundingBox();const matrix=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),scale=new T.Vector3(),rotation=new T.Quaternion(),origin=new T.Vector3();matrix.decompose(origin,rotation,scale);
    const half=mesh.geometry.boundingBox.getSize(new T.Vector3()).multiply(scale).multiplyScalar(.5),center=mesh.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(matrix);zone.solids.push({type:'box',name:'MERIDIAN '+mesh.name,center,halfSize:half,quaternion:rotation});
   });
   const glow=zone.set.glow.clone();zone.group.traverse(m=>{if(m.isMesh&&m.material===zone.set.glow)m.material=glow;});
   const environment=[];for(const material of new Set([...assembly.parts.materials,...Object.values(zone.set),...Object.values(frontSet)]))if(material?.isMaterial&&material.envMap)environment.push({material,base:material.envMapIntensity});
   const door=this.model.rooms[index].door,gate={get progress(){return door.position;},get isOpen(){return door.position>.02;}};
   for(const portal of this.main.portals)if(portal.to===zone.id)portal.gate=gate;
   for(const portal of zone.portals)if(portal.to==='hab2')portal.gate=gate;
   const packs=[];for(let item=0;item<stowage.pouches.length;item++){
    const p=stowage.pouches[item],box=new T.Box3(),part=new T.Box3(),rel=new T.Matrix4();p.group.updateWorldMatrix(true,true);const inv=p.group.matrixWorld.clone().invert();
    p.group.traverse(mesh=>{if(!mesh.isMesh||mesh.userData.noCollide)return;mesh.geometry.computeBoundingBox();rel.multiplyMatrices(inv,mesh.matrixWorld);part.copy(mesh.geometry.boundingBox).applyMatrix4(rel);box.union(part);});
    packs.push({...p,height:this.model.rooms[index].stowage.items[item].height,homeParent:p.group.parent,homePosition:p.group.position.clone(),localCenter:box.getCenter(new T.Vector3()),halfSize:box.getSize(new T.Vector3()).multiplyScalar(.5)});
    for(const target of [p.body,p.handle])this.targets.set(target,{index,action:'pouch',item,label:`${this.model.rooms[index].stowage.items[item].name}: перенести / вернуть`});
   }
   const pouchSolid={type:'box',name:'MERIDIAN retained personal carrier on ledge',center:workFixed.center.clone(),halfSize:new T.Vector3(),quaternion:q.clone()};zone.solids.push(pouchSolid);
   const restRail={...assembly.restSupport.rail,a:assembly.restSupport.rail.a.clone().applyMatrix4(zone.M),b:assembly.restSupport.rail.b.clone().applyMatrix4(zone.M),name:`CQ${index+1} rest support`,canGrab:p=>this._canGrabRest(index,p)};(interior.handrails??=[]).push(restRail);
   for(const c of assembly.restSupport.solids){if(c.type==='capsule')zone.solids.push({...c,a:c.a.clone().applyMatrix4(zone.M),b:c.b.clone().applyMatrix4(zone.M)});else zone.solids.push({...c,center:c.center.clone().applyMatrix4(zone.M),quaternion:q.clone()});}
   this.rooms.push({index,zone,assembly,leaves,glow,environment,facade,stowage,stowageDrawer,workSurface,workLeaf,packs,pouchSolid,workFixed,placedItem:-2,restRail});
  }
  // Include the real walls and both adjacent cabins; a target must be the first visible surface.
  for(const root of [this.main.group,...this.rooms.flatMap(r=>[r.zone.group,r.facade])])root.traverse(mesh=>{
   if(!mesh.isMesh||mesh.userData.noCollide)return;
   if(!mesh.isInstancedMesh&&mesh.geometry.attributes.position.count>120){mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry,{indirect:true});mesh.raycast=acceleratedRaycast;}
   this.occluders.push(mesh);
  });
  this.disconnect=interior.vectorSystems?.model.connectConsumer('meridian-private-quarters',this.model);
  this.update(0,ctx);
 }
 updateVisibility(visible){for(let i=0;i<this.rooms.length;i++){const r=this.rooms[i];r.facade.visible=visible.has(this.main)||visible.has(r.zone);}}
 _inReach(){const p=this.ctx.player;if(this.ctx.mode!=='play'||p?.state.mode!=='iva'||p.state.sequence)return false;if(p.iva.zone===this.main)return true;for(let i=0;i<this.rooms.length;i++)if(p.iva.zone===this.rooms[i].zone)return true;return false;}
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;if(!this._inReach())return null;
  this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObjects(this.occluders,false,this.hits);
  for(let i=0;i<this.hits.length;i++){const hit=this.hits[i].object;let shown=hit.material.visible;for(let p=hit;shown&&p;p=p.parent)shown=p.visible;if(!shown)continue;if(this.targets.has(hit))this.hover=hit;break;}return this.hover;
 }
 interact(){
  if(this.restRoom>=0){if(!this.ctx.time.paused&&this.ctx.time.rate<=10)this.endRest(true);return true;}
  const target=this._aim(true);if(!target)return false;const c=this.targets.get(target);
  if(this.ctx.time.paused||this.ctx.time.rate>10)this.feedback='Снимите паузу и установите ход времени не выше ×10';
  else if(c.action==='rest'){
   if(this.ctx.player.state.suited)this.feedback='Для перерыва снимите скафандр в шлюзе';
   else if(!this._insideRestRoom(c.index,this.ctx.player))this.feedback='Войдите в личную каюту';
   else if(this.ctx.player.state.holding!==this.rooms[c.index].restRail)this.feedback='Сначала G — взяться за опору; затем E — начать перерыв';
   else{this.restRoom=c.index;this.rest.begin(c.index);this.model.rooms[c.index].lightMode=1;this.model.rooms[c.index].fanLevel=1;this.feedback='Перерыв начат: ночной свет и тихая вентиляция';}
  }
  else if(c.action==='pouch'){
   const reason=this.pouches.reason(c.index,c.item,this.model.rooms[c.index]);
   if(reason)this.feedback=reason==='drawer'?'Полностью откройте и остановите личный ящик':reason==='ledge'?'Разложите и зафиксируйте рабочую поверхность':'Поверхность занята: сначала верните пакет в ящик';
   else if(!this._pouchClear(c.index,c.item))this.feedback='Освободите место назначения пакета';
   else{this.pouches.transfer(c.index,c.item,this.model.rooms[c.index]);this._syncPouches(c.index);this.feedback=this.pouches.workItems[c.index]===-1?'Тот же пакет возвращён в личный ящик':'Пакет с носителем закреплён на рабочей поверхности';this.ctx.audio?.play?.('click');}
  }
  else if(c.action==='work-surface'&&this.pouches.workItems[c.index]!==-1)this.feedback='Сначала верните пакет в личный ящик';
  else{this.model.command(c.index,c.action);this.feedback=c.action==='door'?'Ручная дверь: движение с проверкой прохода':c.action==='stowage'?'Личный ящик: ручной ход; пакеты закреплены внутри':c.action==='work-surface'?'Рабочая поверхность: ручной ход с проверкой пространства':this.model.supplyPower?'Настройка личного места изменена':'Нет питания: настройка сохранена; дверь открывается вручную';this.rooms[c.index].assembly.update(true);this.ctx.audio?.play?.('click');}
  this.feedbackUntil=performance.now()+3000;return true;
 }
 prompt(){if(!this._inReach())return '';if(performance.now()<this.feedbackUntil)return this.feedback;const hit=this._aim();return hit?`E — ${this.targets.get(hit).label}`:'';}
 _insideRestRoom(index,p){const room=this.rooms[index];return p?.state.mode==='iva'&&p.iva.zone===room.zone&&room.zone.volumes?.length>0&&unionDistance(p.position,room.zone.volumes)<0;}
 _canGrabRest(index,p){
  if(this.ctx.mode!=='play'||!this._insideRestRoom(index,p)||p.state.sequence)return false;
  this.restDirection.set(0,0,-1).applyQuaternion(p.quaternion);this.restRay.set(p.position,this.restDirection);this.restHits.length=0;this.restRay.intersectObjects(this.occluders,false,this.restHits);
  for(const h of this.restHits){const m=h.object;let shown=m.material.visible;for(let q=m;shown&&q;q=q.parent)shown=q.visible;if(shown)return m===this.rooms[index].assembly.restSupport.grip;}return false;
 }
 restPrompt(){if(this.restRoom<0)return '';const second=Math.floor(this.rest.elapsedS[this.restRoom]);if(second!==this.restTextSecond||this.restRoom!==this.restTextRoom){this.restTextSecond=second;this.restTextRoom=this.restRoom;this.restText=`Перерыв у опоры: ${second} с · E — закончить и отпустить · G / Space — выйти`;}return this.restText;}
 endRest(release=false){if(this.restRoom<0)return false;const rail=this.rooms[this.restRoom].restRail;this.restRoom=-1;if(release&&this.ctx.player?.state.holding===rail)this.ctx.player._release();this.feedback=release?'Перерыв завершён; захват отпущен':'Перерыв завершён';this.feedbackUntil=performance.now()+2500;return true;}
 _restUpdate(dt,ctx){
  if(this.restRoom<0)return;const p=ctx.player,input=ctx.input;
  if(ctx.mode!=='play'||!this._insideRestRoom(this.restRoom,p)||p.state.suited||p.state.holding!==this.rooms[this.restRoom].restRail||input?.wasPressed?.('KeyG')||input?.wasPressed?.('Space')||input?.axis?.('KeyA','KeyD')||input?.axis?.('KeyS','KeyW')||input?.isDown?.('Space')||input?.isDown?.('ControlLeft')||input?.isDown?.('ControlRight')){this.endRest();return;}
  this.rest.step(this.restRoom,ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0));
 }
 _pouchPose(room,item,toWork,out){
  const p=room.packs[item];out.halfSize.copy(p.halfSize);out.quaternion.copy(room.leaves[0].record.quaternion);
  out.center.copy(p.localCenter);
  if(toWork){out.center.x+=.198+D.x;out.center.y+=D.thickness/2+.0072+p.height/2+D.y;out.center.z+=D.z;}
  else{out.center.add(p.homePosition);out.center.x+=S.x;out.center.y+=S.y;out.center.z+=S.z+this.model.rooms[room.index].stowage.drawer.position*S.travel;}
  out.center.applyMatrix4(room.zone.M);
 }
 _pouchClear(index,item){
  const p=this.ctx.player,r=this.rooms[index];this._pouchPose(r,item,this.pouches.workItems[index]!==item,this.pouchProbe);
  this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva?._bodyBack||this.back,.62);
  return colliderDistance(this.pouchProbe,this.head,this.normal)>=(p.state.suited?.20:.13)+.02&&colliderDistance(this.pouchProbe,this.torso,this.normal)>=(p.state.suited?.42:.30)+.02;
 }
 _syncPouches(index){
  const room=this.rooms[index],selected=this.pouches.workItems[index];if(room.placedItem===selected)return;
  for(let i=0;i<room.packs.length;i++){
   const p=room.packs[i];if(i===selected){room.workSurface.leaf.add(p.group);p.group.position.set(.198,D.thickness/2+.0072+this.model.rooms[index].stowage.items[i].height/2,0);}
   else{p.homeParent.add(p.group);p.group.position.copy(p.homePosition);}
  }
  if(selected===-1){room.pouchSolid.center.copy(room.workFixed.center);room.pouchSolid.halfSize.set(0,0,0);}
  else this._pouchPose(room,selected,true,room.pouchSolid);
  room.placedItem=selected;
 }
 _doorPose(room,side,position,out){out.center.set(quarterDoorX(side,position),0,Q.doorZ).applyMatrix4(room.zone.M);out.quaternion.copy(room.leaves[0].record.quaternion);}
 _stowagePose(room,position,out){out.center.set(S.x,S.y+S.movingCenterY,S.z+S.movingCenterZ+S.travel*position).applyMatrix4(room.zone.M);out.quaternion.copy(room.leaves[0].record.quaternion);}
 _workPose(room,position,out){const angle=(1-position)*Math.PI/2;out.center.set(D.x+Math.cos(angle)*D.centerX,D.y+Math.sin(angle)*D.centerX,D.z).applyMatrix4(room.zone.M);out.quaternion.copy(room.leaves[0].record.quaternion).multiply(this.workRotation.setFromAxisAngle(this.workAxis,angle));}
 prepare(dt,ctx){
  const p=ctx.player;for(let i=0;i<this.rooms.length;i++){
   const room=this.rooms[i],r=this.model.rooms[i];r.doorObstructed=false;r.stowage.obstructed=false;r.workSurface.obstructed=this.pouches.workItems[i]!==-1&&r.workSurface.hinge.target!==1;
   if(!(dt>0)||p?.state.mode!=='iva'||(p.iva.zone!==this.main&&p.iva.zone!==room.zone))continue;
   this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva?._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva._bodyBack||this.back,.62);
   const distance=Math.min(Math.abs(r.door.target-r.door.position),r.door.maxSpeed*Math.min(dt,.5)+.015),direction=Math.sign(r.door.target-r.door.position);
   if(distance>0)for(let k=1;k<=8&&!r.doorObstructed;k++)for(let side=-1;side<=1;side+=2){this._doorPose(room,side,r.door.position+direction*distance*k/8,this.probe);
    if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.02||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.02){r.doorObstructed=true;break;}}
   const drawer=r.stowage.drawer,travel=Math.min(Math.abs(drawer.target-drawer.position),drawer.maxSpeed*Math.min(dt,.5)+.015),sign=Math.sign(drawer.target-drawer.position);
   if(room.stowage&&travel>0)for(let k=1;k<=8;k++){
    this._stowagePose(room,drawer.position+sign*travel*k/8,this.stowageProbe);
    if(colliderDistance(this.stowageProbe,this.head,this.normal)<(p.state.suited?.20:.13)+.02||colliderDistance(this.stowageProbe,this.torso,this.normal)<(p.state.suited?.42:.30)+.02){r.stowage.obstructed=true;break;}
   }
   const hinge=r.workSurface.hinge,sweep=Math.min(Math.abs(hinge.target-hinge.position),hinge.maxSpeed*Math.min(dt,.5)+.015),sense=Math.sign(hinge.target-hinge.position);
   if(room.workSurface&&sweep>0)for(let k=1;k<=8;k++){
    this._workPose(room,hinge.position+sense*sweep*k/8,this.workProbe);
    if(colliderDistance(this.workProbe,this.head,this.normal)<(p.state.suited?.20:.13)+.02||colliderDistance(this.workProbe,this.torso,this.normal)<(p.state.suited?.42:.30)+.02){r.workSurface.obstructed=true;break;}
   }
  }
 }
 update(dt,ctx){
  this._restUpdate(dt,ctx);
  if(!this.disconnect)this.model.update(ctx.time.paused||ctx.time.rate>10?0:Math.max(0,dt||0),this.noSupply);
  for(let i=0;i<this.rooms.length;i++){
   const room=this.rooms[i],r=this.model.rooms[i];room.assembly.update();room.stowage.update();room.workSurface.update();this._syncPouches(i);this._stowagePose(room,r.stowage.drawer.position,room.stowageDrawer);this._workPose(room,r.workSurface.hinge.position,room.workLeaf);for(let j=0;j<room.leaves.length;j++){const leaf=room.leaves[j];this._doorPose(room,leaf.side,r.door.position,leaf.record);}
   const light=this.model.supplyPower?r.lightMode:0;room.zone.lightIntensity=light===2?.45:light===1?.02:0;room.glow.color.setScalar(light===2?1:light===1?.035:0);
   // Fixture-dependent approximation of the existing procedural room PMREM, not a new GI solver.
   // Read the consumer, not the later-updated presentation gain: dark corridors cannot lend lamp light.
   const sharedLight=this.interior.commonLights?.model.outputFraction??this.main.lightIntensity??1;
   const gain=.01+.08*r.door.position*sharedLight+(light===2?.25:light===1?.015:0);
   for(let j=0;j<room.environment.length;j++){const e=room.environment[j];e.material.envMapIntensity=e.base*gain;}
  }
 }
 dispose(){this.endRest(true);this.disconnect?.();for(let i=0;i<this.rooms.length;i++){const r=this.rooms[i],n=this.interior.handrails.indexOf(r.restRail);if(n>=0)this.interior.handrails.splice(n,1);if(this.ctx.player?.state.holding===r.restRail)this.ctx.player._release();r.workSurface.group.removeFromParent();r.stowage.group.removeFromParent();r.assembly.dispose();r.glow.dispose();r.facade.removeFromParent();}}
}
