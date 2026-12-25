import {Vector3,Quaternion,Raycaster,Vector2,Euler} from 'three';
import {CrewRoute,CrewRouteValidator,crewRoutePose} from '../player/CrewRoute.js';
import {fitHeadDirection} from '../player/EyeContact.js';
import {BoundedActuator} from '../observatory/BoundedActuator.js';
import {INTERIOR_LAYER} from '../station/interior/Materials.js';

const moving=new Set(['boarding','egress']),held=new Set(['seated','latching','latched','unlatching']);

/** Prescribed, assisted motion of the EXISTING head/torso proxy. The authored
 * rate/acceleration bounds and finite restraint latch are not hand forces,
 * belt stress/loads, a full rig or a station-to-free flight handoff. */
export class PilotSeat{
 constructor(transfer){
  this.transfer=transfer;this.ctx=transfer.ctx;this.active=false;this.phase='idle';this.seat=null;this.route=null;this.entryRoute=null;this.segment=0;this.elapsedS=0;this.u=0;this.pose=crewRoutePose();this.validator=new CrewRouteValidator();this.validationOptions={marginM:.002,startSegment:0,startU:0};
  this.latch=new BoundedActuator(0,0,1,.6,1.2);this.exitQueued=false;this.suited=false;this.reason='';this.revision=-1;this.solidCount=0;this.validations=0;this.validationSamples=0;this.lookChecks=0;
  this.velocity=new Vector3();this.bodyLocal=new Vector3();this.headLocal=new Vector3();this.lookLocal=new Quaternion();this.lookOffset=new Quaternion();this.worldLook=new Quaternion();this.euler=new Euler(0,0,0,'YXZ');this.yaw=0;this.pitch=0;
  this.ray=new Raycaster();this.ray.layers.set(INTERIOR_LAYER);this.ray.far=1.4;this.pointer=new Vector2();this.hits=[];this.target=null;this.aimAt=-Infinity;
 }
 get restrained(){return this.phase==='latched'&&this.latch.position===1&&this.latch.velocity===0;}
 _current(){const p=this.ctx.player,pose=crewRoutePose();pose.eye.copy(p.position);pose.bodyBack.copy(p.iva._bodyBack);pose.headBack.copy(p.iva._headPoseReady?p.iva._headBack:p.iva._bodyBack);pose.look.copy(p.quaternion);return pose;}
 _worldPose(p){const t=this.transfer,pose=crewRoutePose();pose.eye.copy(p.eye).applyMatrix4(t.M);pose.bodyBack.copy(p.bodyBack).applyQuaternion(t.quaternion);pose.look.copy(t.quaternion).multiply(p.look);pose.headBack.set(0,0,1).applyQuaternion(pose.look);return pose;}
 _fields(){const t=this.transfer,I=t.interior;this.volumes=I.volumesFor(t.cabin,'station');this.solids=I.solidsFor(t.cabin,'station');}
 _validate(route,startSegment=0,startU=0){
  this._fields();const o=this.validationOptions;o.startSegment=startSegment;o.startU=startU;const r=this.validator.certify(route,this.volumes,this.solids,o);this.validations++;this.validationSamples+=r.samples;
  if(!r.ok){this.reason='Нет проверенного свободного пути: измените положение или освободите проход';return false;}this.revision=this.transfer.collisionRevision;this.solidCount=this.solids.length;return true;
 }
 requestBoard(id){
  const t=this.transfer,p=this.ctx.player,seat=t.layout.seats.find(s=>s.id===id);
  if(this.active||!t.active||t.fault||this.ctx.mode!=='play'||p.state.mode!=='iva'&&p.state.mode!=='airlock'||p.state.sequence||p.state.holding||p.iva.frame!=='station'||p.iva.zone!==t.cabin||!seat){this.reason='Подойдите к креслу внутри кабины';return false;}
  this.bodyLocal.copy(p.position).applyMatrix4(t.inverse);
  if(this.bodyLocal.distanceTo(seat.route[1].eye)>.35||p.velocity.length()>.001||p.body.omega.length()>.001){this.reason='Остановите дрейф клавишей V в центральном проходе перед креслом';return false;}
  const poses=[this._current(),...seat.route.slice(1).map(p=>this._worldPose(p))],route=new CrewRoute(poses,{suited:p.state.suited});
  if(!this._validate(route))return false;
  this.seat=seat;this.suited=!!p.state.suited;this.entryRoute=route;this.latch.position=this.latch.target=0;this.latch.velocity=0;this.exitQueued=false;this.yaw=0;this.pitch=0;this._start(route,'boarding');return true;
 }
 _start(route,phase){this.route=route;this.segment=0;this.elapsedS=0;this.u=0;this.active=true;this.phase=phase;this.returning=phase==='egress';this.reason='';route.sample(0,0,this.pose);this.velocity.set(0,0,0);this._apply();}
 requestLatch(){if(this.phase!=='seated')return false;this.phase='latching';this.latch.command(1);return true;}
 requestUnlatch(){if(!['latched','latching'].includes(this.phase))return false;this.phase='unlatching';this.latch.command(0);return true;}
 requestExit(){
  if(!this.active)return false;
  if(this.returning&&(this.phase==='egress'||this.phase==='halted'))return this.phase==='egress'||this.resume();
  if(this.latch.position>0||this.latch.velocity!==0){this.exitQueued=true;this.phase='unlatching';this.latch.command(0);return true;}
  // Reverse only the already traversed authored history, starting at the retained
  // current pose. Compile again against CURRENT fields; never snap to an anchor.
  const original=this.phase==='egress'?this.route:this.entryRoute,limit=this.phase==='boarding'||this.phase==='halted'?this.segment:original.poses.length-1,poses=[this._current()];
  for(let i=limit;i>=0;i--)poses.push(original.poses[i]);const route=new CrewRoute(poses,{suited:this.suited});if(!this._validate(route))return false;this.exitQueued=false;this._start(route,'egress');return true;
 }
 stop(){if(!this.active)return false;this.phase='halted';this.reason='Посадка остановлена · E — повторить · Shift+E — вернуться';this.velocity.set(0,0,0);this._apply();return true;}
 resume(){if(this.phase!=='halted'||!this._validate(this.route,this.segment,this.u))return false;this.phase=this.returning?'egress':'boarding';this.reason='';return true;}
 _advance(dt){
  let left=dt;
  while(left>0&&this.segment<this.route.segments.length){const s=this.route.segments[this.segment],step=Math.min(left,s.durationS-this.elapsedS);this.elapsedS+=step;left-=step;const t=Math.min(1,this.elapsedS/s.durationS);this.u=t*t*t*(10+t*(-15+6*t));this.route.sample(this.segment,this.u,this.pose);const rate=30*t*t*(1-t)*(1-t)/s.durationS;this.velocity.copy(s.eyeDelta).multiplyScalar(rate);if(t>=1){this.segment++;this.elapsedS=0;this.u=0;}else break;}
  if(this.segment>=this.route.segments.length){this.velocity.set(0,0,0);if(this.phase==='egress'){this._apply();this.active=false;this.phase='idle';this.ctx.player.state.pilotSeated=false;return;}this.phase='seated';this.yaw=0;this.pitch=0;}
 }
 update(dt){
  if(!this.active)return;const p=this.ctx.player;
  if(!!p.state.suited!==this.suited){this.stop();return;}
  if(moving.has(this.phase)){
   if(this.revision!==this.transfer.collisionRevision||this.solidCount!==this.solids.length){if(!this._validate(this.route,this.segment,this.u)){this.stop();return;}}
   this._advance(dt);
  }else if(this.phase==='latching'||this.phase==='unlatching'){
   let left=dt;while(left>0){const h=Math.min(left,1/240);this.latch.step(h);left-=h;}
   if(Math.abs(this.latch.position-this.latch.target)<1e-5&&Math.abs(this.latch.velocity)<1e-4){this.latch.position=this.latch.target;this.latch.velocity=0;this.latch.moving=false;this.phase=this.latch.position===1?'latched':'seated';if(this.exitQueued&&this.phase==='seated')this.requestExit();}
  }else if(this.phase==='seated'||this.phase==='latched')this._look();
  if(this.active)this._apply();
 }
 _look(){const inp=this.ctx.input;if(this.ctx.mode!=='play'||!inp||!(inp.pointerLocked||this.ctx.isShot||!inp.wantPointerLock))return;if(!(inp.mouse?.dx||inp.mouse?.dy))return;this.lookChecks++;this.yaw=Math.max(-1.5,Math.min(1.5,this.yaw-(inp.mouse?.dx||0)*.0022));this.pitch=Math.max(-1,Math.min(1,this.pitch-(inp.mouse?.dy||0)*.0022));this.euler.set(this.pitch,this.yaw,0);this.lookOffset.setFromEuler(this.euler);this.worldLook.copy(this.transfer.quaternion).multiply(this.seat.look).multiply(this.lookOffset);this.headLocal.set(0,0,1).applyQuaternion(this.worldLook);fitHeadDirection(this.pose.eye,this.pose.headBack,this.headLocal,this.suited,this.volumes,this.solids,this.pose.headBack);this.pose.look.copy(this.worldLook);}
 _apply(){
  const p=this.ctx.player,st=p.state;p.position.copy(this.pose.eye);p.velocity.copy(this.velocity);p.quaternion.copy(this.pose.look);p.body.omega.set(0,0,0);p.body.thrusting=false;p.iva._bodyBack.copy(this.pose.bodyBack);p.iva._headBack.copy(this.pose.headBack);p.iva._headPoseReady=true;p.iva.frame='station';p.iva.zone=this.transfer.cabin;
  st.mode=this.ctx.mode==='play'?'iva':'observer';st.inside=true;st.autoLevel=false;st.gravity=0;st.speedRelative=this.velocity.length();st.pilotSeated=held.has(this.phase);st.compartment='Кабина · '+(st.pilotSeated?'кресло':this.phase==='egress'?'вставание':'посадка');st.prompt=this.prompt();p.camQuat?.copy(p.quaternion);
 }
 _aim(force=false){const now=performance.now();if(!force&&now-this.aimAt<100)return this.target;this.aimAt=now;this.target=null;const p=this.ctx.player;if(this.ctx.mode!=='play'||p.iva.zone!==this.transfer.cabin)return null;this.ctx.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.ctx.camera);this.hits.length=0;this.ray.intersectObjects(this.transfer.rayRoots,true,this.hits);for(const hit of this.hits){const m=hit.object;let visible=m.material.visible;for(let q=m;visible&&q;q=q.parent)visible=q.visible;if(!visible||m.userData.noCollide)continue;for(const seat of this.transfer.layout.seats)if(m.name===seat.id+':pan'||m.name===seat.id+':back'||m.name.startsWith(seat.id+':arm:'))this.target=seat;break;}return this.target;}
 interact(){
  if(this.active){if(this.ctx.time.paused)return true;if(this.ctx.input?.pressedShift?.KeyE)this.requestExit();else if(this.phase==='halted')this.resume();else if(this.phase==='boarding'||this.phase==='egress')this.stop();else if(this.phase==='latched'||this.phase==='latching')this.requestUnlatch();else if(this.phase==='seated')this.requestLatch();return true;}
  const seat=this._aim(true);if(!seat)return false;if(!this.ctx.time.paused)this.requestBoard(seat.id);return true;
 }
 prompt(){if(this.active){if(this.reason)return this.reason;if(this.phase==='latched')return 'E — освободить фиксацию · Shift+E — встать';if(this.phase==='seated')return 'E — закрепиться · Shift+E — встать';if(this.phase==='latching'||this.phase==='unlatching')return 'Замок фиксации: '+Math.round(this.latch.position*100)+'% · Shift+E — встать';return 'Перемещение к креслу · E — стоп · Shift+E — вернуться';}return this._aim()?(this.reason||'E — сесть · V — остановить дрейф') :'';}
}
