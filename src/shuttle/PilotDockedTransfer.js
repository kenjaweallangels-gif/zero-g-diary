import {PilotSeat} from './PilotSeat.js';
import {createPilotRestraintMounts} from './PilotRestraintMounts.js';
import * as T from 'three';
import {createPilotCabinLayout,PILOT_CABIN_DIMENSIONS as D} from './PilotCabinLayout.js';
import {PilotCabinHatch,PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
import {createPilotCabinShell} from './PilotCabinShell.js';
import {createPilotHatchLeafView} from './PilotHatchLeafView.js';
import {createPilotHatchHinge} from './PilotHatchHinge.js';
import {createPilotHatchGrips} from './PilotHatchGrips.js';
import {createPilotHatchSeal} from './PilotHatchSeal.js';
import {createH1PressureTube} from '../station/parts/H1Transfer.js';
import {H1_HATCH} from '../station/systems/H1HatchModel.js';
import {INTERIOR_LAYER} from '../station/interior/Materials.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Y=V(0,1,0);

/** Explicit source integration of an owned, docked capsule with real IVA. No
 * menu/URL spawns it. It cannot depart while its bodies live in station space.
 * The owner supplies pressure/seal truth; there is no atmosphere generator,
 * seat/restraint or pilot-clock handoff hidden in this adapter. */
export class PilotDockedTransfer{
 constructor({ctx,lease,flight,readPressures,readMateSealed}={}){
  const I=ctx?.station?.interior,h1=I?.h1Hatch;
  if(!I?.ready||!ctx.time?.lockLiveDynamics||ctx.time.liveDynamicsActive||!Number.isFinite(ctx.time.sim)||Math.abs(ctx.time.sim-flight?.time)>1e-8||!h1||I.byId.has('pilot-h1-transfer')||I.byId.has('pilot-h1-cabin')||ctx.universe?.isStationFrame===false||h1.binding||I.pilotTransfer||lease?.port?.id!=='H1'||lease.port!==ctx.station.dockingPorts.find(p=>p.id==='H1')||flight?.phase!=='docked'||!h1.model.departureSafe||typeof lease.dockProvider?.writeStationPose!=='function'||typeof readPressures!=='function'||typeof readMateSealed!=='function')throw new Error('Docked transfer needs the actual ready H1, owned docked flight and explicit pressure/seal sources');
  lease.validateFlight(flight);this.ctx=ctx;this.interior=I;this.h1=h1;this.hub=h1.zone;this.lease=lease;this.flight=flight;this.readPressures=readPressures;this.readMateSealed=readMateSealed;this.clock=ctx.time;this.active=false;this.fault=null;
  this.position=V();this.quaternion=new T.Quaternion();lease.dockProvider.writeStationPose(this.position,this.quaternion);this.M=new T.Matrix4().compose(this.position,this.quaternion,V(1,1,1));this.inverse=this.M.clone().invert();this.point=V();this.normal=V();
  this.environment={cabinPressurePa:NaN,vestibulePressurePa:NaN,docked:false,mateSealed:false};this.pressures={stationPressurePa:NaN,cabinPressurePa:NaN,vestibulePressurePa:NaN};
  this.blockers=Array.from({length:3},()=>({center:V(),radius:0}));this.blockerList=[];
  this.hatch=new PilotCabinHatch({readEnvironment:()=>this._environment(),readBlockers:()=>this._blockers()});
  this.shell=createPilotCabinShell();this.leaf=createPilotHatchLeafView(this.hatch);this.hinge=createPilotHatchHinge(this.hatch);this.grips=createPilotHatchGrips(this.hatch);this.seal=createPilotHatchSeal(this.hatch);
  this.hatch.registerMovingParts([...this.hinge.localMovingParts,...this.grips.localMovingParts]);
  this.layout=createPilotCabinLayout({hatchColliders:this.hatch.colliders});
  this.hardware=new T.Group();this.hardware.name='OwnedDockedPilotCabin';this.hardware.position.copy(this.position);this.hardware.quaternion.copy(this.quaternion);this.hardware.add(this.shell.group,this.leaf.group,this.hinge.group,this.grips.group,this.seal.group);
  this.furnitureMaterial=new T.MeshStandardMaterial({color:0x64757b,roughness:.7});this.furnitureGeos=[];
  for(const part of this.layout.solids)if(part.type==='box'){
   const g=new T.BoxGeometry(part.halfSize.x*2,part.halfSize.y*2,part.halfSize.z*2),m=new T.Mesh(g,this.furnitureMaterial);m.name=part.name;m.position.copy(part.center);m.quaternion.copy(part.quaternion);this.hardware.add(m);this.furnitureGeos.push(g);
  }else if(part.type==='capsule'&&part.wallAnchor){
   const length=part.a.distanceTo(part.b),g=new T.CylinderGeometry(part.radius,part.radius,length,16),m=new T.Mesh(g,this.furnitureMaterial);m.name=part.name;m.position.copy(part.a).lerp(part.b,.5);m.quaternion.setFromUnitVectors(Y,part.b.clone().sub(part.a).normalize());this.hardware.add(m);this.furnitureGeos.push(g);
  }
  // Install the real fixed clamps before building material/collision bindings.
  // Belts and buckle remain a separate closed-fit fixture until donning exists.
  this.restraintMounts=createPilotRestraintMounts(this.layout,{ctx});this.hardware.add(this.restraintMounts.group);this.layout.solids.push(...this.restraintMounts.colliders);
  this.hardware.traverse(m=>{if(m.isMesh){m.layers.enable(INTERIOR_LAYER);m.userData.noBatch=true;}});
  this.liteMaterials=[];
  if(ctx.quality?.lite){const mapped=new Map();this.hardware.traverse(mesh=>{if(!mesh.isMesh)return;const source=mesh.material;let material=mapped.get(source);if(!material){material=new T.MeshBasicMaterial({color:source.color,vertexColors:source.vertexColors,transparent:source.transparent,opacity:source.opacity,side:source.side,depthWrite:source.depthWrite});mapped.set(source,material);this.liteMaterials.push(material);}mesh.material=material;});}

  const transformVolume=v=>v.type==='convex'?{...v,planes:v.planes.map(p=>{const normal=p.normal.clone().applyQuaternion(this.quaternion);return{normal,offset:p.offset+normal.dot(this.position)};})}:{...v,a:v.a.clone().applyMatrix4(this.M),b:v.b.clone().applyMatrix4(this.M)};
  const stationPoint=p=>p.clone().applyMatrix4(this.M),port=lease.port;
  this.transfer=this._zone('pilot-h1-transfer','Переход H1',new T.Group(),[
   // The long narrow overlap is entirely inside the real bore/neck, and avoids
   // eroded end-cap seams without extending into unpressurised exterior space.
   {type:'cyl',a:port.position.clone().addScaledVector(port.approachAxis,-2.8),b:stationPoint(V(0,0,D.neckContainmentEndZ)),r:.48,passage:true},
   {type:'cyl',a:port.position.clone().addScaledVector(port.approachAxis,-1.35),b:port.position.clone().addScaledVector(port.approachAxis,-.10),r:1.18}
  ],V().copy(port.position).addScaledVector(port.approachAxis,-.7),3.1);
  this.cabin=this._zone('pilot-h1-cabin','Кабина корабля',this.hardware,this.layout.volumes.map(transformVolume),stationPoint(V(0,0,-2.4)),3.1);this.cabin.hasWindows=true;
  this.cabin.windows=[7,25].map(i=>{const a=i*2*Math.PI/D.facets,n=V(Math.cos(a),Math.sin(a),0),r=D.forwardRadius+(D.aftRadius-D.forwardRadius)*(.7)/(D.aftZ-D.forwardZ);return{c:stationPoint(V(r*n.x,r*n.y,-2)),n:n.applyQuaternion(this.quaternion),r:.7};});
  this.cabinSet=null;
  if(!ctx.quality?.lite&&I.mats?.makeSet){this.cabinSet=I.mats.makeSet(this.cabin.windows);this.cabin.set=this.cabinSet;const bound=new Set();this.hardware.traverse(mesh=>{if(mesh.isMesh&&!bound.has(mesh.material)){bound.add(mesh.material);I.mats.bindAssemblyMaterial(mesh.material,this.cabinSet);}});}
  // These are existing shared room lights, not new powered fixtures/photometry.
  this.transfer.lights=[port.position.clone().addScaledVector(port.approachAxis,-.8)];this.cabin.lights=[stationPoint(V(0,.75,-1.5))];
  this.tubeGeometry=createH1PressureTube();this.tubeMesh=new T.Mesh(this.tubeGeometry,this.hub.set.metal);this.tubeMesh.position.copy(port.position);this.tubeMesh.quaternion.copy(port.quaternion);this.tubeMesh.layers.set(INTERIOR_LAYER);this.tubeMesh.userData.noBatch=true;this.transfer.group.add(this.tubeMesh);
  this.records=[];const locals=[...this.layout.solids,...this.hinge.fixedColliders];
  for(const local of locals){const world={...local};if(local.center){world.center=local.center.clone();world.quaternion=local.quaternion?.clone()||new T.Quaternion();}else{world.a=local.a.clone();world.b=local.b.clone();}if(local.omega){world.omega=V();world.pivot=V();world.velocity=V();}this.records.push({local,world});}
  this.cabin.solids=this.records.map(r=>r.world);
  // Every neighbourhood includes the station door, passage wall and cabin
  // hardware; visual portal closure never removes a collision barrier.
  this.transfer.solids=[ctx.station.colliders.find(c=>c.name==='port:H1')].filter(Boolean);
  const thisHatch=this.hatch,shipGate={get progress(){return thisHatch.leaf.position/H.maxAngleRad;}};
  this.stationPortal={to:this.transfer.id,zone:this.transfer,center:new T.Vector3().setFromMatrixPosition(h1.frame),radius:.48,gate:{get progress(){return h1.model.angle.position/H1_HATCH.maximumAngle;}}};
  const back={to:this.hub.id,zone:this.hub,center:this.stationPortal.center.clone(),radius:.48,gate:this.stationPortal.gate};
  const shipCentre=stationPoint(V(0,0,H.pivotZM)),toShip={to:this.cabin.id,zone:this.cabin,center:shipCentre,radius:D.neckRadius,gate:shipGate},fromShip={...toShip,to:this.transfer.id,zone:this.transfer,center:shipCentre.clone()};
  this.transfer.portals=[back,toShip];this.cabin.portals=[fromShip];this.transfer.neighbours=[this.hub,this.cabin];this.cabin.neighbours=[this.transfer,this.hub];
  this.savedNeighbours=this.hub.neighbours;this.hatchParent=h1.root.parent;this.addedZones=[this.transfer,this.cabin];this.accessZones=[this.hub,...this.addedZones];
  // Bind before publishing scene/physics references. Departure remains vetoed
  // until a later validated seat/frame handoff removes station-space bodies.
  try{h1.connect({lease,flight,readPressures:(t,out)=>{const p=this._readPressures(t);out.stationPressurePa=p.stationPressurePa;out.vestibulePressurePa=p.vestibulePressurePa;},readMateSealed:()=>readMateSealed(this.clock.sim),readTransferSafe:()=>this.canRemove(),readMateDepartureSafe:()=>false,accessZones:this.addedZones,rayRoots:[this.transfer.group,this.cabin.group]});}catch(error){this._disposeResources();throw error;}
  this.hub.neighbours=[...this.savedNeighbours,...this.addedZones];this.hub.portals.push(this.stationPortal);for(const z of this.addedZones){I.zones.push(z);I.byId.set(z.id,z);I.root.add(z.group);}I.root.add(h1.root);ctx.station.colliders.push(...this.cabin.solids.filter(c=>!ctx.station.colliders.includes(c)));
  this.ownedWorld=this.records.map(r=>r.world);this.clock.lockLiveDynamics(this);this.active=true;I.pilotTransfer=this;this._invalidate();this._syncBodies();
  this.ray=new T.Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.hits=[];this.pointer=new T.Vector2();this.hover=false;this.aimAt=-Infinity;this.rayRoots=[this.hardware,this.h1.root,this.hub.group,this.transfer.group];this.feedback='';this.feedbackUntil=0;this.collisionRevision=0;this._stationDoorAngle=this.h1.model.angle.position;this._shipDoorAngle=this.hatch.leaf.position;this.seat=new PilotSeat(this);
 }
 _zone(id,name,group,volumes,centre,radius){group.name=id;return{id,name,frame:'station',M:new T.Matrix4(),group,shared:true,geos:new Map(),volumes,solids:[],portals:[],neighbours:[],sphere:new T.Sphere(centre,radius),up:V(0,1,0),windows:[],hasWindows:false,lights:[],carve:[],exposure:1,set:this.hub.set};}
 _invalidate(){for(const z of [this.hub,...this.addedZones]){delete z._vols_station;delete z._sol_station;}}
 _readPressures(t){const p=this.pressures;p.stationPressurePa=NaN;p.vestibulePressurePa=NaN;p.cabinPressurePa=NaN;this.readPressures(this.clock.sim,p);return p;}
 _environment(){const p=this._readPressures(this.hatch.time),e=this.environment;this.lease.validateFlight(this.flight);e.cabinPressurePa=p.cabinPressurePa;e.vestibulePressurePa=p.vestibulePressurePa;e.docked=this.lease.owned&&this.flight.phase==='docked'&&this.flight.latch.position===1&&this.flight.latch.velocity===0;e.mateSealed=e.docked&&this.readMateSealed(this.clock.sim)===true;return e;}
 _blockers(){if(!this.h1._readCrew())return null;let count=0;for(const sphere of this.h1.spheres)if(sphere.radius>0){const b=this.blockers[count++];b.center.copy(sphere.center).applyMatrix4(this.inverse);b.radius=sphere.radius;}this.blockerList.length=count;for(let i=0;i<count;i++)this.blockerList[i]=this.blockers[i];return this.blockerList;}
 _syncBodies(){for(const {local,world}of this.records){if(local.center){world.center.copy(local.center).applyMatrix4(this.M);world.quaternion.copy(this.quaternion);if(local.quaternion)world.quaternion.multiply(local.quaternion);}else{world.a.copy(local.a).applyMatrix4(this.M);world.b.copy(local.b).applyMatrix4(this.M);}if(local.omega){world.omega.copy(local.omega).applyQuaternion(this.quaternion);world.pivot.copy(local.pivot).applyMatrix4(this.M);}}}
 canRemove(){if(this.seat?.active||!this.hatch.departureSafe||!this.h1.model.departureSafe||!this.h1._readCrew())return false;for(const s of this.h1.spheres)if(s.radius>0){this.point.copy(s.center).sub(this.lease.port.position);if(this.point.dot(this.lease.port.approachAxis)+s.radius>=-1.95)return false;}return true;}
 update(dt,ctx){if(!this.active||this.fault)return;try{this.lease.validateFlight(this.flight);if(this.flight.phase!=='docked')throw Error('Station-space transfer cannot follow a free craft');if(!this.clock.ownsLiveDynamics(this))throw Error('Docked transfer clock ownership was lost');let elapsed=this.clock.sim-this.flight.time;if(Math.abs(elapsed)<1e-8)elapsed=0;if(!Number.isFinite(elapsed)||elapsed<0||elapsed>1)throw Error('Docked transfer clock diverged');this.flight.step(elapsed);this.hatch.step(elapsed);this.leaf.update();this.hinge.update();this.grips.update();this.seal.update();this._syncBodies();if(this._stationDoorAngle!==this.h1.model.angle.position||this._shipDoorAngle!==this.hatch.leaf.position){this.collisionRevision++;this._stationDoorAngle=this.h1.model.angle.position;this._shipDoorAngle=this.hatch.leaf.position;}this.seat.update(elapsed);}catch(e){this.fault=String(e.message||e);this.hatch.stop();ctx.time?.setPaused?.(true);}}
 updateVisibility(vis){this.tubeMesh.visible=!vis.has(this.hub);this.hardware.visible=true;}
 _aim(force=false){const now=performance.now();if(!force&&now-this.aimAt<100)return this.hover;this.aimAt=now;this.hover=false;const p=this.ctx.player;if(this.ctx.mode!=='play'||p.state.mode!=='iva'&&p.state.mode!=='airlock'||p.state.sequence||!this.accessZones.includes(p.iva.zone))return false;this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObjects(this.rayRoots,true,this.hits);for(const hit of this.hits){const m=hit.object;let visible=m.material.visible;for(let q=m;visible&&q;q=q.parent)visible=q.visible;if(!visible||m.userData.noCollide)continue;this.hover=m.parent===this.leaf.group||m.parent===this.grips.group;break;}return this.hover;}
 interact(){if(this.seat.interact())return true;if(!this._aim(true))return false;if(this.ctx.time.paused||this.ctx.time.rate!==1)this.feedback='Снимите паузу и установите время ×1';else{const close=this.hatch.phase==='open'||this.hatch.goal==='open',ok=close?this.hatch.requestClose():this.hatch.requestOpen();this.feedback=ok?'Ручной корабельный люк: движение начато':this.hatch.reason;}this.feedbackUntil=performance.now()+3500;return true;}
 prompt(){const seat=this.seat.prompt();if(seat)return seat;if(!this._aim())return '';if(performance.now()<this.feedbackUntil)return this.feedback;return 'E — '+(this.hatch.phase==='open'||this.hatch.goal==='open'?'закрыть':'открыть')+' корабельный люк';}
 _disposeResources(){if(this.cabinSet){const sets=this.interior.mats.sets,index=sets.indexOf(this.cabinSet);if(index>=0)sets.splice(index,1);for(const material of Object.values(this.cabinSet))if(material?.isMaterial&&material!==this.interior.mats.glow)material.dispose();}for(const m of this.liteMaterials||[])m.dispose();for(const p of [this.shell,this.leaf,this.hinge,this.grips,this.seal])p.dispose();this.restraintMounts?.dispose();this.tubeGeometry.dispose();this.furnitureGeos.forEach(g=>g.dispose());this.furnitureMaterial.dispose();}
 dispose(){if(!this.active)return;if(!this.canRemove())throw Error('Close both hatches and return the whole crew proxy to the station before removing the docked transfer');this.lease.validateFlight(this.flight);if(!this.clock.ownsLiveDynamics(this))throw Error('Docked transfer clock ownership was lost');this.h1.disconnect();this.clock.unlockLiveDynamics(this);const I=this.interior;this.hatchParent.add(this.h1.root);this.hub.neighbours=this.savedNeighbours;const p=this.hub.portals.indexOf(this.stationPortal);if(p>=0)this.hub.portals.splice(p,1);for(const z of this.addedZones){I.zones.splice(I.zones.indexOf(z),1);I.byId.delete(z.id);I.visible?.delete(z);if(I.cameraZone===z)I.cameraZone=null;z.group.removeFromParent();}for(const c of this.ownedWorld){const i=this.ctx.station.colliders.indexOf(c);if(i>=0)this.ctx.station.colliders.splice(i,1);}this._invalidate();if(this.addedZones.includes(this.ctx.player.iva.zone))this.ctx.player.iva.zone=I.locate(this.ctx.player.position,null,.6);this._disposeResources();this.active=false;I.pilotTransfer=null;}
}
