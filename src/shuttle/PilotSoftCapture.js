import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';

// Authored conservative prototype, not IDSS/NDS-qualified hardware. NASA NDS
// operational sequence informs soft arrest/alignment before hard mating only.
export const PILOT_CAPTURE=Object.freeze({offsetM:4,axialM:.04,compressionM:.001,lateralM:.015,closingMps:.1,separatingMps:.005,lateralMps:.02,angleRad:Math.PI/180,rateRadS:.2*Math.PI/180,frequency:2,forcePerTermN:1500,torquePerTermNm:150,positionToleranceM:.0002,velocityToleranceMps:.0002,angleToleranceRad:5e-5,rateToleranceRadS:2e-5,mechanicalEnergyJ:250});
const finite=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const storedEnergy=(distance,k,limit)=>distance<=limit/k ? .5*k*distance*distance : limit*(distance-.5*limit/k);

/** Equivalent six-DOF spring/damper wrench about vehicle CoM. Target motion is
 * prescribed: the opposite impulse is recorded, not applied to the station.
 * This is not petal/contact stress, collision avoidance or a hardware fit proof. */
export class PilotSoftCapture{
  constructor({vehicle,latch,readDockState,readSafe,config={}}){
    if(typeof readDockState!=='function'||typeof readSafe!=='function')throw new TypeError('Capture requires real dock/safety providers');
    const c=this.config=Object.freeze({...PILOT_CAPTURE,...config});for(const value of Object.values(c))if(!Number.isFinite(value)||value<=0)throw new RangeError('Invalid capture configuration');
    this.vehicle=vehicle;this.latch=latch;this.readDockState=readDockState;this.readSafe=readSafe;this.active=false;this.complete=false;this.reason='';this.time=0;this.latchWorkJ=0;this.availableMechanicalJ=c.mechanicalEnergyJ;this.initialElasticJ=0;this.prepaidLatchJ=0;this.lockStarted=false;
    this.metrics={positionM:Infinity,comPositionM:Infinity,axialM:Infinity,lateralM:Infinity,closingMps:Infinity,lateralMps:Infinity,velocityMps:Infinity,angleRad:Infinity,rateRadS:Infinity};
    this.projection={positionM:0,velocityMps:0,angleRad:0,rateRadS:0,impulseNs:new Vector3(),angularImpulseEciNms:new Vector3(),relativeEnergyDeltaJ:0,inertialEnergyDeltaJ:0};
    this.reactionImpulseNs=new Vector3();this.reactionAngularImpulseNms=new Vector3();this.dissipatedJ=0;
    this._pose=new DockPortState();this._offset=new Vector3(0,0,-c.offsetM);this._error=new Vector3();this._velocityError=new Vector3();this._angleError=new Vector3();this._rateError=new Vector3();this._inverse=new Quaternion();this._relative=new Quaternion();
    this._vehicleOffset=new Vector3();this._targetOffset=new Vector3();this._faceDelta=new Vector3();this._faceVelocity=new Vector3();this._omega=new Vector3();this._targetOmega=new Vector3();this._scratch=new Vector3();
    this._spring=new Vector3();this._damper=new Vector3();this._torqueSpring=new Vector3();this._torqueDamper=new Vector3();this._initialImpulse=new Vector3();this._initialAngularImpulse=new Vector3();this._initialDissipation=0;this._angularMomentumBefore=new Vector3();this._angularMomentumAfter=new Vector3();
    this.wrench=(r,v,q,omega,t,out)=>{
      this._measure(r,v,q,omega,t);const wn=c.frequency,m=vehicle.massKg,I=vehicle.inertia,kAngular=Math.min(I[0],I[1],I[2])*wn*wn,dAngular=2*Math.max(I[0],I[1],I[2])*wn;
      this._spring.copy(this._error).multiplyScalar(m*wn*wn).clampLength(0,c.forcePerTermN);this._damper.copy(this._velocityError).multiplyScalar(2*m*wn).clampLength(0,c.forcePerTermN);
      out.forceEciN.copy(this._spring).add(this._damper);
      this._torqueSpring.copy(this._angleError).multiplyScalar(kAngular);this._torqueDamper.copy(this._rateError).multiplyScalar(dAngular);
      this._torqueSpring.clampLength(0,c.torquePerTermNm);this._torqueDamper.clampLength(0,c.torquePerTermNm);out.torqueBodyNm.copy(this._torqueSpring).add(this._torqueDamper);
      out.dissipatedPowerW=Math.max(0,this._damper.dot(this._velocityError)+this._torqueDamper.dot(this._rateError));
    };
  }
  _measure(r,v,q,omega,t){
    if(this.readSafe(t)!==true)throw new Error('Capture safety or ownership is not confirmed');
    const p=this._pose,m=this.metrics,c=this.config;p.r.set(NaN,NaN,NaN);p.v.set(NaN,NaN,NaN);p.attitude.set(NaN,NaN,NaN,NaN);p.omegaBody.set(NaN,NaN,NaN);p.outwardEci.set(NaN,NaN,NaN);this.readDockState(t,p);
    if(!finite(p.r)||!finite(p.v)||!finite(p.omegaBody)||!Number.isFinite(p.attitude.lengthSq())||Math.abs(p.attitude.lengthSq()-1)>1e-6||!Number.isFinite(p.outwardEci.lengthSq())||Math.abs(p.outwardEci.lengthSq()-1)>1e-6)throw new Error('Invalid capture target state');
    this._error.subVectors(p.r,r).multiplyScalar(1000);this._velocityError.subVectors(p.v,v).multiplyScalar(1000);this._inverse.copy(q).invert();
    this._relative.copy(this._inverse).multiply(p.attitude);const e=this._relative,sign=e.w<0?-1:1,s=Math.hypot(e.x,e.y,e.z),scale=s>1e-12?2*Math.atan2(s,Math.abs(e.w))/s*sign:2*sign;
    this._angleError.set(e.x*scale,e.y*scale,e.z*scale);this._targetOmega.copy(p.omegaBody).applyQuaternion(p.attitude);this._omega.copy(omega).applyQuaternion(q);this._rateError.copy(this._targetOmega).applyQuaternion(this._inverse).sub(omega);
    this._vehicleOffset.copy(this._offset).applyQuaternion(q);this._targetOffset.copy(this._offset).applyQuaternion(p.attitude);
    this._faceDelta.copy(this._error).negate().add(this._vehicleOffset).sub(this._targetOffset);
    this._faceVelocity.copy(this._velocityError).negate().add(this._scratch.crossVectors(this._omega,this._vehicleOffset)).sub(this._scratch.crossVectors(this._targetOmega,this._targetOffset));
    m.comPositionM=this._error.length();m.positionM=this._faceDelta.length();m.axialM=this._faceDelta.dot(p.outwardEci);m.lateralM=this._scratch.copy(this._faceDelta).addScaledVector(p.outwardEci,-m.axialM).length();
    const axialSpeed=this._faceVelocity.dot(p.outwardEci);m.closingMps=-axialSpeed;m.lateralMps=this._scratch.copy(this._faceVelocity).addScaledVector(p.outwardEci,-axialSpeed).length();m.velocityMps=this._velocityError.length();m.angleRad=this._angleError.length();m.rateRadS=this._rateError.length();return m;
  }
  _elasticEnergyJ(){const c=this.config,wn=c.frequency,I=this.vehicle.inertia;return storedEnergy(this.metrics.comPositionM,this.vehicle.massKg*wn*wn,c.forcePerTermN)+storedEnergy(this.metrics.angleRad,Math.min(I[0],I[1],I[2])*wn*wn,c.torquePerTermNm);}
  ready(){
    try{const v=this.vehicle,m=this._measure(v.r,v.v,v.attitude,v.omega,v.time),c=this.config;if(v.externalWrenchOwner){this.reason='External mechanical wrench is already owned';return false;}
      const geometryReady=m.axialM>=-c.compressionM&&m.axialM<=c.axialM&&m.lateralM<=c.lateralM&&m.comPositionM<=c.axialM+c.offsetM*c.angleRad&&m.closingMps>=-c.separatingMps&&m.closingMps<=Math.min(c.closingMps,c.frequency*Math.max(c.positionToleranceM,m.axialM))&&m.lateralMps<=c.lateralMps&&m.angleRad<=c.angleRad&&m.rateRadS<=c.rateRadS;
      if(!geometryReady){this.reason='Outside the authored capture envelope';return false;}if(this.availableMechanicalJ<this._elasticEnergyJ()+8){this.reason='Insufficient precharged mechanical energy for capture';return false;}this.reason='';return true;
    }catch(error){this.reason=String(error?.message||error);return false;}
  }
  begin(){
    if(this.active||!this.ready())return false;
    const elastic=this._elasticEnergyJ();
    if(this.availableMechanicalJ<elastic+8){this.reason='Insufficient precharged mechanical energy for capture';return false;}
    this.vehicle.claimExternalWrench(this,this.wrench);this.active=true;this.complete=false;this.reason='';this.time=0;this.latchWorkJ=0;this.lockStarted=false;this.initialElasticJ=elastic;this.prepaidLatchJ=8;this.availableMechanicalJ-=elastic+8;
    this._initialImpulse.copy(this.vehicle.externalImpulseNs);this._initialAngularImpulse.copy(this.vehicle.externalAngularImpulseNms);this._initialDissipation=this.vehicle.externalDissipatedJ;return true;
  }
  step(dt){
    if(!this.active)throw new Error('Capture wrench is not active');const v=this.vehicle,c=this.config;v.step(dt);this.time+=dt;const m=this._measure(v.r,v.v,v.attitude,v.omega,v.time);
    const aligned=m.positionM<=c.positionToleranceM&&m.comPositionM<=c.positionToleranceM&&m.velocityMps<=c.velocityToleranceMps&&m.angleRad<=c.angleToleranceRad&&m.rateRadS<=c.rateToleranceRadS;
    if(aligned)this.lockStarted=true;this.latch.command(this.lockStarted?1:0);const before=this.latch.position;this.latch.step(dt);this.latchWorkJ+=8*Math.abs(this.latch.position-before);
    this.reactionImpulseNs.copy(v.externalImpulseNs).sub(this._initialImpulse).negate();this.reactionAngularImpulseNms.copy(v.externalAngularImpulseNms).sub(this._initialAngularImpulse).negate();this.dissipatedJ=v.externalDissipatedJ-this._initialDissipation;
    if(aligned&&this.latch.position===1&&this.latch.velocity===0){
      const p=this.projection;p.positionM=m.comPositionM;p.velocityMps=m.velocityMps;p.angleRad=m.angleRad;p.rateRadS=m.rateRadS;p.impulseNs.copy(this._velocityError).multiplyScalar(v.massKg);p.relativeEnergyDeltaJ=-.5*v.massKg*this._velocityError.lengthSq();for(let i=0;i<3;i++)p.relativeEnergyDeltaJ-=.5*v.inertia[i]*this._rateError.getComponent(i)**2;
      p.inertialEnergyDeltaJ=v.massKg*(v.v.dot(this._velocityError)*1000+.5*this._velocityError.lengthSq());
      for(let i=0;i<3;i++){this._angularMomentumBefore.setComponent(i,v.inertia[i]*v.omega.getComponent(i));this._angularMomentumAfter.setComponent(i,v.inertia[i]*this._pose.omegaBody.getComponent(i));p.inertialEnergyDeltaJ+=.5*v.inertia[i]*(this._pose.omegaBody.getComponent(i)**2-v.omega.getComponent(i)**2);}
      this._angularMomentumBefore.applyQuaternion(v.attitude);this._angularMomentumAfter.applyQuaternion(this._pose.attitude);p.angularImpulseEciNms.copy(this._angularMomentumAfter).sub(this._angularMomentumBefore);
      this.reactionImpulseNs.sub(p.impulseNs);this.reactionAngularImpulseNms.sub(p.angularImpulseEciNms);
      v.releaseExternalWrench(this);this.active=false;this.complete=true;
    }
    return this.complete;
  }
}
