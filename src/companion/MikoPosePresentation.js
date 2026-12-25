import {Vector3,Quaternion} from 'three';
import {MikoFlightActuator} from './MikoFlightActuator.js';
import {isMikoRigEnvelopeCurrent} from './MikoRigEnvelope.js';

const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const unitQ=q=>q?.isQuaternion&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<1e-8;

/** Physical state -> current near-scene frame only. Never advances/seeks either
 * clock, drives a camera, resets a body or requests a Universe frame. The caller
 * must provide one real aligned physical/world time and later own guidance.
 */
export class MikoPosePresentation {
  #flight;#envelope;#universe;#scene;#disposed=false;
  #state={r:new Vector3(),v:new Vector3(),attitude:new Quaternion(),omega:new Vector3()};
  #position=new Vector3();#quaternion=new Quaternion();
  #result={status:'not-presented',reason:'not-sampled',physicalTimeS:NaN,frameTimeS:NaN,distanceKm:NaN};

  constructor({flight,envelope,universe,scene,nearRangeKm=50}={}){
    if(!(flight instanceof MikoFlightActuator)||flight.disposed||!envelope?.owner?.isObject3D||envelope.owner.parent||!isMikoRigEnvelopeCurrent(envelope,envelope.bodyRoot)||
      !scene?.isScene||universe?.app?.nearScene!==scene||typeof universe.eciToRender!=='function'||!Number.isFinite(nearRangeKm)||nearRangeKm<=0)throw new TypeError('Real flight/envelope and actual unparented near-scene presentation required');
    this.#flight=flight;this.#envelope=envelope;this.#universe=universe;this.#scene=scene;
    Object.defineProperty(this,'nearRangeKm',{value:nearRangeKm,enumerable:true});scene.add(envelope.owner);
  }

  update(){
    const r=this.#result,u=this.#universe,owner=this.#envelope.owner,s=this.#flight.writeState(this.#state);
    r.status='not-presented';r.reason='stale-or-invalid-frame';r.physicalTimeS=s.time;r.frameTimeS=u.frame?.timeS;r.distanceKm=NaN;
    if(this.#disposed||this.#flight.disposed||owner.parent!==this.#scene||!isMikoRigEnvelopeCurrent(this.#envelope,this.#envelope.bodyRoot)||
      !finite3(s.r)||!unitQ(s.attitude)||s.time!==u.frame?.timeS||s.time!==u.time?.sim||s.time!==u.orbit?.simTime||
      !unitQ(u.frame?.quat)||!this.#scene.position.equals(this.#position.set(0,0,0))||this.#scene.quaternion.x!==0||this.#scene.quaternion.y!==0||this.#scene.quaternion.z!==0||this.#scene.quaternion.w!==1||
      this.#scene.scale.x!==1||this.#scene.scale.y!==1||this.#scene.scale.z!==1){owner.visible=false;return r;}
    u.eciToRender(s.r,this.#position);r.distanceKm=this.#position.length();
    this.#position.multiplyScalar(1000);this.#quaternion.copy(u.frame.quat).multiply(s.attitude).normalize();
    if(!finite3(this.#position)||!unitQ(this.#quaternion)){owner.visible=false;r.reason='invalid-presentation-transform';return r;}
    owner.position.copy(this.#position);owner.quaternion.copy(this.#quaternion);owner.updateMatrixWorld(true);owner.visible=r.distanceKm<=this.nearRangeKm;
    r.status=owner.visible?'presented':'out-of-range';r.reason=owner.visible?'aligned-eci-state':'beyond-near-range';return r;
  }

  dispose(){if(this.#disposed)return;this.#disposed=true;this.#envelope.owner.removeFromParent();}
}
