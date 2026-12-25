import { Vector3, Quaternion, Euler } from 'three';
import { resolveEyeContact } from './EyeContact.js';

/** Seat capture is independent of pressure/docking. Short validated local transfers remain
 * interruptible; standing brakes the mount, but never waits for parking or hatch equalisation. */
export class SeatedObserver {
  constructor(ctx,controller,cabin){
    this.ctx=ctx;this.controller=controller;this.cabin=cabin;this.active=false;this.phase='idle';this.inCabin=false;
    this.yaw=0;this.pitch=0;this.progress=0;this.localEye=new Vector3();this._position=new Vector3();this._velocity=new Vector3();
    this._cabinPosition=new Vector3();this._quaternion=new Quaternion();this._head=new Quaternion();this._euler=new Euler(0,0,0,'YXZ');
    this._route=[];this._segment=0;this._distance=0;this._total=0;
  }
  canClose(){
    if(this.active)return false;this.controller.pointToLocal(this.ctx.player.position,this._cabinPosition);
    this.cabin.chairEye(this._position);
    return this._cabinPosition.distanceTo(this._position)<2.4;
  }
  board(){
    if(!this.canClose())return false;
    const p=this.ctx.player,c=this.controller,local=c.pointToLocal(p.position,new Vector3());
    const eye=this.cabin.chairEye(new Vector3()),above=eye.clone().add(new Vector3(0,.6,0));
    let route=[local,above,eye];
    if(!this._validate(route)) {
      // Float above the backrest/console before approaching the seat. Every leg uses the
      // existing full head/torso clearance test; proximity never permits a wall teleport.
      const high=Math.max(.65,local.y),start=local.clone().setY(high),end=eye.clone().setY(high);
      route=[local,start,end,above,eye];
      if(!this._validate(route)) {
        let found=false;
        for(const side of [-1,1]) {
          const lower=local.clone().add(new Vector3(0,-.35,0));
          const clear=lower.clone().add(new Vector3(side*.6,0,.85)),raised=clear.clone().setY(high);
          const candidate=[local,lower,clear,raised,end,above,eye];
          const traced=this._validate(candidate)?candidate:this._traceRoute(candidate);
          if(traced){route=traced;found=true;break;}
        }
        // The optical relay is directly ahead of the seat: move sideways before climbing
        // when starting between its vertical leg and the primary receiver bulkhead.
        for(const offset of [[0,0,.85],[-.85,0,0],[.85,0,0],[0,0,-.85]]) {
          if(found)break;
          const clear=local.clone().add(new Vector3(...offset)),raised=clear.clone().setY(high);
          const candidate=[local,clear,raised,end,above,eye];
          if(this._validate(candidate)){route=candidate;found=true;break;}
        }
        for(let i=0;i<8&&!found;i++){
          const a=i*Math.PI/4,side=new Vector3(eye.x+1.45*Math.cos(a),high,eye.z+1.45*Math.sin(a));
          const candidate=[local,side,end,above,eye];
          if(this._validate(candidate)){route=candidate;found=true;}
        }
        if(!found)return false;
      }
    }
    c.emergencyStop();this.ctx.observatory.tracking=false;p._release();p._setSuited(false);p._stowTether();
    p.state.mode='iva';p.state.inside=true;p.state.autoLevel=false;this.yaw=-.32;this.pitch=0;this._start(route,'boarding');return true;
  }
  _validate(route){
    const p=new Vector3(),v=new Vector3(),goal=new Vector3(),q=new Quaternion(),back=new Vector3(0,-1,0);
    for(let k=1;k<route.length;k++)for(let i=0;i<=24;i++){
      goal.copy(route[k-1]).lerp(route[k],i/24);p.copy(goal);v.set(0,0,0);
      resolveEyeContact(p,v,q,false,this.cabin.volumes,this.cabin.solids,null,null,back);
      if(p.distanceTo(goal)>.015)return false;
    }return true;
  }
  _traceRoute(waypoints){
    const route=[waypoints[0].clone()],current=waypoints[0].clone(),next=new Vector3(),velocity=new Vector3(),q=new Quaternion(),back=new Vector3(0,-1,0);
    for(let k=1;k<waypoints.length;k++) {
      let steps=0;
      while(current.distanceTo(waypoints[k])>.012&&steps++<180){
        const distance=current.distanceTo(waypoints[k]);next.copy(current).lerp(waypoints[k],Math.min(1,.035/distance));
        velocity.set(0,0,0);resolveEyeContact(next,velocity,q,false,this.cabin.volumes,this.cabin.solids,null,null,back);
        const moved=next.distanceTo(current);if(moved<.001||moved>.08)return null;
        route.push(next.clone());current.copy(next);
      }
      if(steps>=180)return null;
    }
    return this._validate(route)?route:null;
  }
  beginExit(){
    if(!this.active)return false;
    const c=this.controller;c.emergencyStop();this.ctx.observatory.tracking=false;c.setRestrained(false);c.setCrewSeated(false);
    const route=[this.localEye.clone(),...this.cabin.exitRoute.map(v=>v.clone())];
    if(!this._validate(route))return false;this._start(route,'egress');return true;
  }
  _start(route,phase){this._route=route;this._segment=0;this._distance=0;this._total=0;
    for(let i=1;i<route.length;i++)this._total+=route[i].distanceTo(route[i-1]);
    this.active=true;this.phase=phase;this.inCabin=true;this.localEye.copy(route[0]);this.progress=0;}
  update(dt){
    if(!this.active)return;const h=Math.max(0,Math.min(.25,dt||0));
    if(this.phase==='seated'){
      const inp=this.ctx.input;if(this.ctx.mode==='play'&&!this.ctx.observatory.viewing&&!this.ctx.observatory.opened&&(inp.pointerLocked||!inp.wantPointerLock)){
        this.yaw=Math.max(-1.6,Math.min(1.6,this.yaw-(inp.mouse?.dx||0)*.002));this.pitch=Math.max(-1,Math.min(1,this.pitch-(inp.mouse?.dy||0)*.002));}return;
    }
    let step=1.4*h;
    while(step>0&&this._segment<this._route.length-1){const end=this._route[this._segment+1],d=this.localEye.distanceTo(end);
      if(d<=step+1e-8){this.localEye.copy(end);step-=d;this._distance+=d;this._segment++;}
      else {this.localEye.lerp(end,step/d);this._distance+=step;step=0;}}
    this.progress=this._total?this._distance/this._total:1;
    if(this._segment>=this._route.length-1){
      if(this.phase==='boarding'){this.controller.setCrewSeated(true);this.controller.setRestrained(true);this.phase='seated';}
      else {
        this.controller.pointToStation(this.localEye,this._position);this.controller.pointVelocity(this.localEye,this._velocity);
        const p=this.ctx.player;this.active=false;this.phase='idle';p.iva.placeStation(this._position,new Vector3(0,0,-1).applyQuaternion(this.controller.quaternion));
        p.velocity.copy(this._velocity);p.quaternion.copy(this.controller.quaternion);p.iva._bodyBack.set(0,-1,0).applyQuaternion(this.controller.quaternion);
        p.camQuat.copy(p.quaternion);p.state.gondolaSeated=false;
      }
    }
  }
  apply(){
    if(!this.active)return;const p=this.ctx.player,c=this.controller;
    if(this.phase==='seated')this.cabin.chairEye(this.localEye);
    c.pointToStation(this.localEye,this._position);c.pointVelocity(this.localEye,this._velocity);
    this._euler.set(this.pitch,this.yaw,0);this._head.setFromEuler(this._euler);this._quaternion.copy(c.quaternion).multiply(this._head);
    p.position.copy(this._position);p.velocity.copy(this._velocity);p.quaternion.copy(this._quaternion);p.body.omega.set(0,0,0);p.body.thrusting=false;
    const st=p.state;st.mode=p.active?'iva':'observer';st.inside=true;st.frame='gondola';st.gravity=0;st.autoLevel=false;st.speedRelative=0;
    st.compartment='Шаровая обсерватория · '+(this.phase==='seated'?'кресло':this.phase==='boarding'?'посадка':'вставание');st.gondolaSeated=this.phase==='seated';
    const observing=this.ctx.observatory;
    st.prompt=(c.canRotate?'WASD / стрелки — наведение':`${observing.procedureText||'Подготовка'} · обзор и выход доступны`)
      +' · мышь — осмотреться · E — встать · T — изображение · Z — инструменты';
    if(this.ctx.mode==='play'&&!this.ctx.observatory.viewing){p.camQuat.copy(p.quaternion);p.applyCamera(0);}
  }
  recover(){this.active=false;this.inCabin=false;this.phase='idle';this.ctx.player.state.gondolaSeated=false;
    this.ctx.observatory._pendingView=false;this.ctx.observatory._exitRequested=false;this.ctx.player.state.frame='station';this.controller.releaseCrewForRecovery?.();}
}
