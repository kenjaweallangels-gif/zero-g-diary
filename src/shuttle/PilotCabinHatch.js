import {Vector3,Quaternion} from 'three';
import {BoundedActuator} from '../observatory/BoundedActuator.js';
import {colliderDistance} from '../player/Collision.js';
import {PILOT_CABIN_DIMENSIONS as CABIN} from './PilotCabinLayout.js';

/** Authored outward-opening ship-side leaf. Dimensions,50Pa interlock, speeds
 * and friction are prototype choices, not measured/qualified spacecraft data.
 * The caller owns pressure, sealed mating passage and conservative body-frame
 * blocker spheres. There is no independent air supply or pressure simulation. */
export const PILOT_HATCH_DIMENSIONS=Object.freeze({
  radiusM:.684,thicknessM:.06,hingeXM:.73,pivotZM:CABIN.neckFrontZ-.03,
  maxAngleRad:110*Math.PI/180,maxDifferencePa:50,clearanceM:.002,
});
const H=PILOT_HATCH_DIMENSIONS,HZ=240,STEP=1/HZ;
const Y=new Vector3(0,1,0);
const finitePressure=p=>Number.isFinite(p)&&p>=0;

export class PilotCabinHatch{
  constructor({readEnvironment=null,readBlockers=null}={}){
    if(readEnvironment!==null&&typeof readEnvironment!=='function'||readBlockers!==null&&typeof readBlockers!=='function')throw new TypeError('Hatch providers must be functions or null');
    this.readEnvironment=readEnvironment;this.readBlockers=readBlockers;
    this.leaf=new BoundedActuator(0,0,H.maxAngleRad,.22,.4);
    this.locks=new BoundedActuator(1,0,1,.8,1.6);
    this.pivot=new Vector3(H.hingeXM,0,H.pivotZM);this.rotation=new Quaternion();
    this.collider={type:'cyl',name:'pilot-moving-hatch-leaf',a:new Vector3(),b:new Vector3(),r:H.radiusM,velocity:new Vector3(),omega:new Vector3(),pivot:this.pivot};
    this.colliders=[this.collider];this._movingParts=[];this._partsRegistered=false;this.sweepReachM=H.hingeXM+Math.hypot(H.radiusM,H.thicknessM/2);
    this._normal=new Vector3();this._carry=0;this.time=0;this.goal=null;this.phase='closed';this.reason='';this.manualWorkJ=0;
    this._syncCollider(0,0);
  }
  get departureSafe(){return this.phase==='closed'&&this.goal===null&&this.leaf.position===0&&this.leaf.velocity===0&&this.locks.position===1&&this.locks.velocity===0;}
  /** One-time addition of hinge-frame rigid primitives while the leaf is closed.
   * Copy source shapes once; render/physics owners retain stable world references. */
  registerMovingParts(parts){
    if(this._partsRegistered||!this.departureSafe||!Array.isArray(parts))throw new RangeError('Moving hatch hardware must be registered once while closed');
    const valid=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z),prepared=[];let reach=this.sweepReachM;
    for(const p of parts){
      if(p?.type==='box'&&valid(p.center)&&valid(p.halfSize)&&Math.min(p.halfSize.x,p.halfSize.y,p.halfSize.z)>0){
        const local={center:p.center.clone(),halfSize:p.halfSize.clone()},world={type:'box',name:p.name,center:new Vector3(),halfSize:local.halfSize,quaternion:new Quaternion(),velocity:new Vector3(),omega:this.collider.omega,pivot:this.pivot};
        prepared.push({local,world});reach=Math.max(reach,local.center.length()+local.halfSize.length());
      }else if(['cyl','capsule'].includes(p?.type)&&valid(p.a)&&valid(p.b)&&p.a.distanceToSquared(p.b)>1e-12&&Number.isFinite(p.type==='cyl'?p.r:p.radius)&&(p.type==='cyl'?p.r:p.radius)>0){
        const radius=p.type==='cyl'?p.r:p.radius,local={a:p.a.clone(),b:p.b.clone()},world={type:p.type,name:p.name,a:new Vector3(),b:new Vector3(),velocity:new Vector3(),omega:this.collider.omega,pivot:this.pivot};
        if(p.type==='cyl')world.r=radius;else world.radius=radius;
        prepared.push({local,world});reach=Math.max(reach,Math.max(local.a.length(),local.b.length())+radius);
      }else throw new RangeError('Invalid moving hatch hardware primitive');
    }
    this._movingParts=prepared;this._partsRegistered=true;this.sweepReachM=reach;
    for(const p of prepared)this.colliders.push(p.world);this._syncCollider(this.leaf.position,this.leaf.velocity);return this.colliders;
  }
  _environment(opening){
    let e;try{e=this.readEnvironment?.(this.time);}catch{return 'Ошибка источника давления: движение запрещено';}
    if(!e||!finitePressure(e.cabinPressurePa)||!finitePressure(e.vestibulePressurePa))return 'Нет достоверных данных давления';
    if(Math.abs(e.cabinPressurePa-e.vestibulePressurePa)>H.maxDifferencePa)return 'Перепад давления: сначала выровняйте контуры';
    if(opening&&(e.docked!==true||e.mateSealed!==true))return 'Нет подтверждённого герметичного перехода';
    return '';
  }
  _halt(reason){
    this.goal=null;this.phase='halted';this.reason=reason;
    this.leaf.command(this.leaf.position);this.leaf.velocity=0;this.leaf.moving=false;
    this.locks.command(this.locks.position);this.locks.velocity=0;this.locks.moving=false;
    this._syncCollider(this.leaf.position,0);
  }
  stop(){this._halt('Остановлено экипажем');}
  requestOpen(){
    const reason=this._environment(true);if(reason){this.reason=reason;return false;}
    if(!this.readBlockers){this.reason='Нет данных о свободном ходе люка';return false;}
    if(this.phase==='open')return true;
    this.goal='open';this.reason='';
    if(this.locks.position!==0){this.phase='unlocking';this.locks.command(0);}
    else{this.phase='opening';this.leaf.command(H.maxAngleRad);}
    return true;
  }
  requestClose(){
    const reason=this._environment(false);if(reason){this.reason=reason;return false;}
    if(this.departureSafe)return true;
    if(!this.readBlockers){this.reason='Нет данных о свободном ходе люка';return false;}
    this.goal='closed';this.reason='';
    if(this.leaf.position!==0){this.phase='closing';this.leaf.command(0);}
    else{this.phase='locking';this.locks.command(1);}
    return true;
  }
  _syncCollider(angle,rate){
    this.rotation.setFromAxisAngle(Y,-angle);
    this.collider.a.set(-H.hingeXM,0,-H.thicknessM/2).applyQuaternion(this.rotation).add(this.pivot);
    this.collider.b.set(-H.hingeXM,0,H.thicknessM/2).applyQuaternion(this.rotation).add(this.pivot);
    this.collider.omega.set(0,-rate,0);
    for(let i=0;i<this._movingParts.length;i++){
      const p=this._movingParts[i],c=p.world,l=p.local;
      if(c.type==='box'){c.center.copy(l.center).applyQuaternion(this.rotation).add(this.pivot);c.quaternion.copy(this.rotation);}
      else{c.a.copy(l.a).applyQuaternion(this.rotation).add(this.pivot);c.b.copy(l.b).applyQuaternion(this.rotation).add(this.pivot);}
    }
  }
  _sweepClear(from,to){
    let spheres;try{spheres=this.readBlockers?.(this.time);}catch{this.reason='Ошибка данных препятствий: движение запрещено';return false;}
    if(!Array.isArray(spheres)){this.reason='Нет данных о свободном ходе люка';return false;}
    const bound=this.sweepReachM*Math.abs(to-from)/4+H.clearanceM;
    for(let i=0;i<spheres.length;i++){
      const s=spheres[i],p=s?.center;
      if(!p?.isVector3||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z)||!Number.isFinite(s.radius)||s.radius<0){this.reason='Недостоверная геометрия препятствия';return false;}
      // The support radius bounds all points of the rotating cylinder. Three
      // samples plus this Hausdorff margin cover the entire microstep for each
      // supplied static/inflated sphere, including between the sample poses.
      for(let j=0;j<3;j++){
        this._syncCollider(from+(to-from)*j/2,0);
        for(let k=0;k<this.colliders.length;k++)if(colliderDistance(this.colliders[k],p,this._normal)-s.radius<=bound){this.reason='Препятствие в ходе люка: отойдите и повторите команду';return false;}
      }
    }
    return true;
  }
  _settle(a){if(Math.abs(a.target-a.position)<1e-5&&Math.abs(a.velocity)<1e-4){a.position=a.target;a.velocity=0;a.moving=false;}}
  _tick(){
    if(this.goal===null)return;
    const reason=this._environment(this.goal==='open');if(reason){this._halt(reason);return;}
    if(this.phase==='unlocking'||this.phase==='locking'){
      const before=this.locks.position;this.locks.step(STEP);this._settle(this.locks);this.manualWorkJ+=8*Math.abs(this.locks.position-before);
      if(this.locks.position===this.locks.target&&this.locks.velocity===0){
        if(this.goal==='open'){this.phase='opening';this.leaf.command(H.maxAngleRad);}
        else{this.phase='closed';this.goal=null;}
      }
    }else if(this.phase==='opening'||this.phase==='closing'){
      const before=this.leaf.position;this.leaf.step(STEP);this._settle(this.leaf);
      if(!this._sweepClear(before,this.leaf.position)){
        this.leaf.position=before;this._halt(this.reason);return;
      }
      this.manualWorkJ+=12*Math.abs(this.leaf.position-before);
      this._syncCollider(this.leaf.position,this.leaf.velocity);
      if(this.leaf.position===this.leaf.target&&this.leaf.velocity===0){
        if(this.goal==='open'){this.phase='open';this.goal=null;}
        else{this.phase='locking';this.locks.command(1);}
      }
    }
  }
  /** 240Hz mechanism clock with bounded residual (<1/240s). It never advances
   * SimClock. Providers must cover each tick; missing/unsafe inputs halt motion
   * and clear the command. Retry is explicit; there is no automatic crush/reopen. */
  step(dt){
    if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Hatch step must be0..1s');
    this._carry+=dt;const ticks=Math.floor((this._carry+1e-12)*HZ);this._carry=Math.max(0,this._carry-ticks*STEP);
    for(let i=0;i<ticks;i++){this._tick();this.time+=STEP;}
    return ticks*STEP;
  }
}
