import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {WindowCoverModel} from './WindowCoverModel.js';
import {INTERIOR_LAYER,setWindowCovers} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

/** Same opaque sheet boxes drive rendering, contact and direct-sun masks.
 * Bounded roller proxy; no cloth bending, hand forces or pressure closure. */
export class WindowCoverSystem{
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.model=new WindowCoverModel(zone.windowCovers.map(s=>2*s.half));this.parts=new ServiceParts(ctx,{name:'MERIDIAN window covers'});zone.group.add(this.parts.root);
  this.rows=[];this.targets=new Set();this.byTarget=new Map();this.windowSets=Object.values(zone.sets);this.axis=new T.Vector3(0,1,0);this.rotation=new T.Quaternion();this.head=new T.Vector3();this.torso=new T.Vector3();this.back=new T.Vector3();this.normal=new T.Vector3();
  for(const [index,spec]of zone.windowCovers.entries()){
   const matrix=new T.Matrix4().multiplyMatrices(zone.M,spec.matrix),baseQ=new T.Quaternion().setFromRotationMatrix(matrix),group=this.parts.assembly('window-cover-'+index,'Светозащитная шторка '+(index+1),'Manual; not pressure isolation',matrix,{mounting:'Retained roller cassette at the existing window-well mouth',role:'Opaque local light/privacy screen; original glazing retained'});
   const half=spec.half,leaf=this.parts.box(group,[0,0,0],[2*half,2*half,.0008],this.parts.mats.cloth,'Opaque roller-blind sheet');
   const handle=this.parts.box(group,[0,-half,.022],[2*half,.036,.035],this.parts.mats.yellow,'Manual light-cover pull');this.targets.add(handle);this.targets.add(leaf);
   const fixed=(name,p,size,material)=>{const mesh=this.parts.box(group,p,size,material,name);zone.solids.push({type:'box',name:'MERIDIAN '+name,center:new T.Vector3(...p).applyMatrix4(matrix),halfSize:new T.Vector3(...size).multiplyScalar(.5),quaternion:baseQ.clone()});return mesh;};
   fixed('Closed roller cassette',[0,half+.071,-.006],[2*half+.08,.10,.080],this.parts.mats.paint);
   for(const x of [-half-.025,half+.025])fixed('Retained cassette mount',[x,half+.071,-.045],[.045,.10,.025],this.parts.mats.metal);
   const roller=this.parts.cylinder(group,[0,half+.065,-.006],.020,2*half+.03,this.parts.mats.dark,'Finite rolled opaque sheet','x');
   const label=this.parts.label(group,[0,half+.065,.036],[.43,.055],'СВЕТОЗАЩИТА · РУЧНАЯ');
   const solid={type:'box',name:'MERIDIAN moving window light cover '+index,center:new T.Vector3(),halfSize:new T.Vector3(half,half,.0004),quaternion:baseQ.clone()};
   const handSolid={type:'box',name:'MERIDIAN cover pull '+index,center:new T.Vector3(),halfSize:new T.Vector3(half,.018,.0175),quaternion:baseQ.clone()};zone.solids.push(solid,handSolid);
   const origin=new T.Vector3().setFromMatrixPosition(matrix),row={group,handle,leaf,roller,label,matrix,baseQ,origin,half,solid,handSolid,index};this.rows.push(row);this.byTarget.set(handle,row);this.byTarget.set(leaf,row);
  }
  for(const m of this.parts.materials)interior.mats.bindAssemblyMaterial(m,zone.set);
  this.parts.root.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;interior.galley?.occluders.push(m);interior.quarters?.occluders.push(m);}});
  this.probe={type:'box',center:new T.Vector3(),halfSize:new T.Vector3(),quaternion:new T.Quaternion()};this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.pointer=new T.Vector2();this.hits=[];this.aimAt=-Infinity;this.hover=null;this.update(0,ctx);
 }
 pose(row,position,out,handle=false){
  out.center.set(0,handle?row.half*(2*position-1):row.half*position,handle?.022:0).applyQuaternion(row.baseQ).add(row.origin);out.quaternion.copy(row.baseQ);out.halfSize.set(row.half,handle?.018:row.half*(1-position),handle?.0175:.0004);
 }
 prepare(dt,ctx){
  const p=ctx.player;for(const row of this.rows){const r=this.model.covers[row.index];r.obstructed=false;if(!(dt>0)||ctx.mode!=='play'||p?.state.mode!=='iva'||p.iva.zone!==this.zone)continue;
   this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.copy(p.position).addScaledVector(p.iva._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.copy(p.position).addScaledVector(p.iva._bodyBack||this.back,.62);
   const h=r.stroke,distance=Math.min(Math.abs(h.target-h.position),h.maxSpeed*Math.min(dt,.5)+.012),sense=Math.sign(h.target-h.position);
   for(let i=1;i<=12&&!r.obstructed;i++)for(let part=0;part<2;part++){this.pose(row,h.position+sense*distance*i/12,this.probe,part===1);if(colliderDistance(this.probe,this.head,this.normal)<(p.state.suited?.20:.13)+.025||colliderDistance(this.probe,this.torso,this.normal)<(p.state.suited?.42:.30)+.025){r.obstructed=true;break;}}
  }
 }
 update(dt,ctx){
  this.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0));
  for(const row of this.rows){const position=this.model.covers[row.index].stroke.position;row.leaf.scale.y=Math.max(1e-8,1-position);row.leaf.position.y=row.half*position;row.leaf.visible=position<1-1e-8;row.handle.position.y=row.half*(2*position-1);const radius=Math.sqrt(.020**2+.0008*(2*row.half*position)/Math.PI);row.roller.scale.set(radius/.020,1,radius/.020);this.pose(row,position,row.solid);this.pose(row,position,row.handSolid,true);}
  for(const set of this.windowSets)if(set.U)setWindowCovers(set.U,this.rows);
 }
 _aim(force=false){
  const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=null;const p=this.ctx.player;if(this.ctx.mode!=='play'||p?.state.mode!=='iva'||p.iva.zone!==this.zone||p.state.sequence)return null;
  this.ctx.camera.updateMatrixWorld();this.zone.group.updateMatrixWorld(true);this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObject(this.zone.group,true,this.hits);
  for(const hit of this.hits){const mesh=hit.object;if(mesh.userData.noCollide||!mesh.material.visible)continue;let shown=true;for(let p=mesh;p;p=p.parent)shown=shown&&p.visible;if(!shown)continue;if(this.targets.has(mesh))this.hover=mesh;break;}return this.hover;
 }
 interact(){const target=this._aim(true);if(!target)return false;if(!this.ctx.time.paused&&this.ctx.time.rate<=10){this.model.command(this.byTarget.get(target).index);this.ctx.audio?.play?.('click');}return true;}
 prompt(){const hit=this._aim();if(!hit)return '';if(this.ctx.time.paused||this.ctx.time.rate>10)return 'Светозащитная шторка: снимите паузу, время не выше ×10';const r=this.model.covers[this.byTarget.get(hit).index];return r.obstructed?'Освободите ход шторки · E — изменить направление':`E — ${r.stroke.target>.5?'закрыть':'открыть'} светозащитную шторку`;}
 dispose(){this.parts.dispose();}
}
