import * as T from 'three';
import {H1HatchModel,H1_HATCH as H} from './H1HatchModel.js';
import {createH1HatchAssembly} from './H1HatchAssembly.js';
import {createH1HatchSeal} from './H1HatchSeal.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';
import {colliderDistance} from '../../player/Collision.js';

/** Actual H1 pressure leaf shared by IVA and EVA. The outer bore is hollow;
 * pressure authority, ship-side passage and boarding remain separate gates. */
export class H1HatchSystem{
 constructor(ctx,interior,zone){
  this.ctx=ctx;this.interior=interior;this.zone=zone;this.binding=null;
  this.assembly=createH1HatchAssembly({atlas:interior.atlas,lite:interior.lite,detail:interior.detail});
  const F=new T.Matrix4().makeBasis(new T.Vector3(0,0,1),new T.Vector3(0,1,0),new T.Vector3(-1,0,0)).setPosition(2.75,0,0);
  this.frame=zone.M.clone().multiply(F);this.frameQ=new T.Quaternion().setFromRotationMatrix(this.frame);this.rotation=new T.Quaternion();this.axis=new T.Vector3(0,1,0);this.worldAxis=this.axis.clone().applyQuaternion(this.frameQ);
  this.root=new T.Group();this.root.name='H1ActualPressureHatch';this.frame.decompose(this.root.position,this.root.quaternion,this.root.scale);this.root.updateMatrix();zone.group.add(this.root);
  this.leaf=new T.Group();this.leaf.name='H1HingedLeaf';this.leaf.position.copy(this.assembly.hinge);this.root.add(this.leaf);
  for(const [part,parent]of [['fixed',this.root],['leaf',this.leaf]])for(const mesh of interior._meshes(this.assembly.geos[part],zone.set,new T.Matrix4())){mesh.name='H1 '+part+' '+mesh.name;parent.add(mesh);}
  this.root.traverse(m=>{if(m.isMesh){m.userData.noBatch=true;m.layers.set(INTERIOR_LAYER);}});
  this.records=[];for(const [moving,list]of [[false,this.assembly.fixedSolids],[true,this.assembly.movingSolids]])for(const local of list){const world={...local,center:local.center.clone(),quaternion:local.quaternion.clone(),velocity:new T.Vector3(),omega:new T.Vector3(),pivot:this.assembly.hinge.clone().applyMatrix4(this.frame)};zone.solids.push(world);(ctx.station.colliders??=[]).push(world);this.records.push({local,world,moving});}
  this.head={center:new T.Vector3(),radius:.13};this.torso={center:new T.Vector3(),radius:.30};this.eva={center:new T.Vector3(),radius:0};this.spheres=[this.head,this.torso,this.eva];this.back=new T.Vector3();this.normal=new T.Vector3();
  this.environment={stationPressurePa:NaN,vestibulePressurePa:NaN,docked:false,mateSealed:false};this._crewLookaheadS=0;
  this.model=new H1HatchModel({readEnvironment:()=>this._environment(),sweepClear:(a,b)=>this._sweepClear(a,b)});
  this.seal=createH1HatchSeal(this.model);interior.mats?.bindAssemblyMaterial?.(this.seal.material,zone.set);this.seal.mesh.layers.set(INTERIOR_LAYER);this.root.add(this.seal.mesh);
  // Exterior presentation shares the very same buffers and articulated pose.
  // It is independent of the hub zone's window/portal culling.
  this.exterior=null;this.exteriorLeaf=null;
  if(ctx.station.isObject3D&&ctx.materials?.get){
   this.exterior=new T.Group();this.exterior.name='H1 exterior actual pressure hatch';this.frame.decompose(this.exterior.position,this.exterior.quaternion,this.exterior.scale);ctx.station.add(this.exterior);
   this.exteriorLeaf=new T.Group();this.exteriorLeaf.position.copy(this.assembly.hinge);this.exterior.add(this.exteriorLeaf);
   for(const [part,parent]of [['fixed',this.exterior],['leaf',this.exteriorLeaf]])for(const [kind,g]of this.assembly.geos[part]){const m=new T.Mesh(g,ctx.materials.get(kind.includes('metal')?'metalMachined':'hullWhite'));m.userData.noBatch=true;m.castShadow=true;m.receiveShadow=true;parent.add(m);}
   const seal=new T.Mesh(this.seal.mesh.geometry,ctx.materials.get('rubberBlack'));seal.userData.noBatch=true;this.exterior.add(seal);
  }
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.pointer=new T.Vector2();this.hits=[];this.hover=false;this.aimAt=-Infinity;this.feedback='';this.feedbackUntil=0;
  this._syncColliders(0,0);this.update(0,ctx);
 }
 connect({lease,flight,readPressures,readMateSealed,readTransferSafe=()=>true,readMateDepartureSafe=()=>true,accessZones=[],rayRoots=[]}){
  if(this.binding||!this.model.departureSafe||lease?.port?.id!=='H1'||lease.port!==this.ctx.station.dockingPorts.find(p=>p.id==='H1')||flight?.phase!=='docked'||typeof readPressures!=='function'||typeof readMateSealed!=='function'||typeof flight.readDepartureSafe!=='function'||typeof readTransferSafe!=='function'||typeof readMateDepartureSafe!=='function'||!Array.isArray(accessZones)||!Array.isArray(rayRoots))throw new Error('H1 requires one real docked pilot mate and explicit pressure/seal providers');
  lease.validateFlight(flight);const original=flight.readDepartureSafe,guard=()=>this.model.departureSafe&&readMateDepartureSafe()===true&&original.call(flight);
  lease.bindTransferGuard(this,()=>this.model.departureSafe&&readTransferSafe()===true);this.binding={lease,flight,readPressures,readMateSealed,original,guard,accessZones:[this.zone,...accessZones],rayRoots:[...new Set([this.zone.group,this.root,...rayRoots])]};flight.readDepartureSafe=guard;
 }
 disconnect(){const b=this.binding;if(!b)return;if(!this.model.departureSafe||b.flight.readDepartureSafe!==b.guard||!b.lease.clearTransferGuard(this))throw new Error('Close/lock H1 before disconnecting its mate; guard ownership must remain intact');b.flight.readDepartureSafe=b.original;this.binding=null;}
 _environment(){
  const e=this.environment,b=this.binding;e.stationPressurePa=NaN;e.vestibulePressurePa=NaN;e.docked=false;e.mateSealed=false;if(!b)return e;
  b.lease.validateFlight(b.flight);b.readPressures(this.model.time,e);e.docked=b.lease.owned&&b.lease.state==='docked'&&b.flight.phase==='docked'&&b.flight.latch.position===1&&b.flight.latch.velocity===0;e.mateSealed=e.docked&&b.readMateSealed(this.model.time)===true;return e;
 }
 _syncColliders(angle,rate){
  this.rotation.setFromAxisAngle(this.axis,angle);
  for(const {local,world,moving}of this.records){world.center.copy(local.center);world.quaternion.copy(this.frameQ);if(moving){world.center.applyQuaternion(this.rotation).add(this.assembly.hinge);world.quaternion.multiply(this.rotation);}world.center.applyMatrix4(this.frame);world.quaternion.multiply(local.quaternion);world.omega.copy(this.worldAxis).multiplyScalar(moving?rate:0);}
 }
 _readCrew(){
  const p=this.ctx.player;if(!p?.position?.isVector3||!p.body?.quaternion||!p.iva?._bodyBack)return false;
  const eva=p.state.mode==='eva'||p.state.mode==='observer'&&p._modeBeforeObserver==='eva';this.back.set(0,0,1).applyQuaternion(p.body.quaternion);this.head.center.copy(p.position).addScaledVector(!eva&&p.iva._headPoseReady?p.iva._headBack:this.back,p.state.suited?.16:.10);this.torso.center.copy(p.position).addScaledVector(eva?this.back:p.iva._bodyBack,.62);this.eva.center.copy(p.position);
  // Retained body counts even while observing. Inflate over the entire caller
  // step, including an authored2m/s² IVA acceleration bound, not just one tick.
  // NPC/loose-item providers remain a separate connection gate.
  const speed=p.velocity?.length?.();if(!Number.isFinite(speed))return false;const h=this._crewLookaheadS,travel=speed*h+h*h;this.head.radius=(p.state.suited?.20:.13)+travel;this.torso.radius=(p.state.suited?.42:.30)+travel;this.eva.radius=eva?(p.radius??.42)+travel:0;
  for(const s of this.spheres)if(!Number.isFinite(s.center.x)||!Number.isFinite(s.center.y)||!Number.isFinite(s.center.z))return false;return true;
 }
 _sweepClear(from,to){
  if(!this._readCrew())return false;const margin=this.assembly.sweepRadiusM*Math.abs(to-from)/4+.002;let clear=true;
  for(let i=0;i<3&&clear;i++){this._syncColliders(from+(to-from)*i/2,0);for(const r of this.records)if(r.moving)for(const sphere of this.spheres)if(sphere.radius>0&&colliderDistance(r.world,sphere.center,this.normal)-sphere.radius<=margin){clear=false;break;}}
  this._syncColliders(from,0);return clear;
 }
 update(dt,ctx){const h=ctx.time?.paused||ctx.time?.rate>1?0:Math.max(0,Math.min(1,dt||0));this._crewLookaheadS=h;this.model.step(h);this.leaf.quaternion.setFromAxisAngle(this.axis,this.model.angle.position);this.leaf.updateMatrix();this.seal.update();if(this.exterior){this.exteriorLeaf.quaternion.copy(this.leaf.quaternion);this.exterior.visible=!this.interior.inside;}this._syncColliders(this.model.angle.position,this.model.angle.velocity);}
 _inReach(){const p=this.ctx.player;return this.ctx.mode==='play'&&(p?.state.mode==='iva'||p?.state.mode==='airlock')&&(this.binding?this.binding.accessZones.includes(p.iva?.zone):p.iva?.zone===this.zone)&&!p.state.sequence;}
 _aim(force=false){const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=false;if(!this._inReach())return false;this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;if(this.binding)this.ray.intersectObjects(this.binding.rayRoots,true,this.hits);else this.ray.intersectObject(this.zone.group,true,this.hits);for(const hit of this.hits){const m=hit.object;let visible=m.material.visible;for(let p=m;visible&&p;p=p.parent)visible=p.visible;if(!visible||m.userData.noCollide)continue;this.hover=m.parent===this.leaf;break;}return this.hover;}
 interact(){if(!this._aim(true))return false;if(this.ctx.time.paused||this.ctx.time.rate>1)this.feedback='Снимите паузу и установите время ×1';else{const close=this.model.isOpen||this.model.goal==='open',ok=close?this.model.requestClose():this.model.requestOpen();this.feedback=ok?'Ручной люк H1: движение начато':this.model.reason;if(ok)this.ctx.audio?.play?.('click');}this.feedbackUntil=performance.now()+3500;return true;}
 prompt(){if(!this._aim())return '';if(performance.now()<this.feedbackUntil)return this.feedback;if(this.model.phase==='halted')return this.model.reason+' · E — повторить';return 'E — '+(this.model.isOpen||this.model.goal==='open'?'закрыть':'открыть')+' станционный люк H1';}
 dispose(){this.disconnect();this.seal.dispose();this.root.removeFromParent();this.exterior?.removeFromParent();for(const r of this.records){const i=this.zone.solids.indexOf(r.world);if(i>=0)this.zone.solids.splice(i,1);const j=this.ctx.station.colliders.indexOf(r.world);if(j>=0)this.ctx.station.colliders.splice(j,1);}for(const list of Object.values(this.assembly.geos))for(const g of list.values())g.dispose();for(const p of this.assembly.frameParts)p.geometry.dispose();}
}
