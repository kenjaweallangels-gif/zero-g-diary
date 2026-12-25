import {Matrix4,Quaternion,Vector3} from 'three';
import {OrbitalVehicle} from './OrbitalVehicle.js';
import {CapturedVehicleStep} from './VehicleStepJournal.js';
import {StationManeuver} from '../core/StationManeuver.js';
import {VehicleRk4Interval} from './VehicleRk4Interval.js';
import {StationHermiteInterval} from './StationHermiteInterval.js';
import {evaluateCubic,restrictCubic} from './CubicRigidMotion.js';
const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

const META_KEYS=Object.freeze(['sourceKind', 'startTimeS', 'durationS', 'endTimeS', 'sourceSerial', 'magnitudeM', 'stationRadiusUpperKm', 'stationVelocityUpperKmS', 'positionPaddingM', 'fieldOffsetM', 'arithmeticPaddingM']);

/** Two ACTUAL numerical interpolants over one captured vehicle substep (or an
 * explicit subspan). Both are constructed here about ONE copied ECI origin.
 * The field's fixed local pose may be an actual station port. A later station
 * command invalidates queries; later vehicle steps do not rewrite this history.
 * Bounds enclose these defined interpolants, NOT exact ODE motion/error. */
export class VehicleStationInterval{
  #vehicle;#trajectory;#origin;#reusable;#meta;#bodyControls;#stationControls;#fullControls;#bodyInfo;#stationInfo;#bodyRevision;#stationRevision;#valid=false;#revision=0;#disposed=false;#reason='not-loaded';
  #body;#station;#lo;#width;#relative;#restricted;#fieldP;#fieldQ;#centre;#inverse;#bodyQ;#stationQ;#unit;
  constructor({vehicle,trajectory,fieldPositionM=new Vector3(),fieldQuaternion=new Quaternion(),originEciKm=vehicle?.r,fractionLo=0,fractionHi=1,trial=false,reusable=false}={}){
    if(typeof reusable!=='boolean'||typeof trial!=='boolean'||trial&&!(vehicle instanceof OrbitalVehicle)||!(vehicle instanceof OrbitalVehicle)&&!(vehicle instanceof CapturedVehicleStep)||!(trajectory instanceof StationManeuver)||!finite3(originEciKm)||!finite3(fieldPositionM)||!fieldQuaternion?.isQuaternion||![fieldQuaternion.x,fieldQuaternion.y,fieldQuaternion.z,fieldQuaternion.w].every(Number.isFinite)||Math.abs(fieldQuaternion.lengthSq()-1)>1e-9||!Number.isFinite(fractionLo)||!Number.isFinite(fractionHi)||fractionLo<0||fractionHi>1||!(fractionHi>fractionLo))throw new RangeError('Actual captured vehicle/station and a fixed finite field pose required');
    this.#vehicle=vehicle;this.#trajectory=trajectory;this.#reusable=reusable;this.#origin=originEciKm.clone();this.#meta={sourceKind:trial?'trial':'accepted',startTimeS:NaN,durationS:NaN,endTimeS:NaN,sourceSerial:0,magnitudeM:NaN,stationRadiusUpperKm:NaN,stationVelocityUpperKmS:NaN,positionPaddingM:NaN,fieldOffsetM:NaN,arithmeticPaddingM:NaN};
    for(const key of META_KEYS)Object.defineProperty(this,key,{get:Object.getOwnPropertyDescriptor(VehicleStationInterval.prototype,key).get,enumerable:true});
    this.#body=new VehicleRk4Interval({vehicle,originEciKm:this.#origin,trial,reusable});this.#station=new StationHermiteInterval({trajectory,startTimeS:this.#body.startTimeS+this.#body.durationS*fractionLo,durationS:this.#body.durationS*(fractionHi-fractionLo),originEciKm:this.#origin,reusable});
    this.#bodyControls=new Float64Array(12);this.#stationControls=new Float64Array(12);this.#fullControls=new Float64Array(12);this.#relative=new Float64Array(12);this.#restricted=new Float64Array(12);this.#fieldP=fieldPositionM.clone();this.#fieldQ=fieldQuaternion.clone().normalize();this.#centre=new Vector3();this.#inverse=new Quaternion();this.#bodyQ=new Quaternion();this.#stationQ=new Quaternion();this.#unit=new Vector3(1,1,1);this.#bodyInfo={revision:0,ready:false,reason:'',reusable,typedBytes:0};this.#stationInfo={revision:0,ready:false,reason:'',reusable,typedBytes:0};
    this.sampleResult={status:'invalid',reason:'not-sampled',bodyToField:new Matrix4(),centreRelativeEciM:new Vector3(NaN,NaN,NaN)};this.boundResult={status:'invalid',reason:'not-bounded',translationM:NaN,bodyRotationM:NaN,fieldRotationM:NaN,arithmeticM:NaN,totalM:NaN};
    if(!this.#build(fractionLo,fractionHi)&&!reusable)throw new RangeError(this.#reason);if(!reusable)this.#vehicle=this.#trajectory=this.#bodyControls=this.#stationControls=this.#fullControls=null;Object.freeze(this);
  }
  #fail(reason){this.#valid=false;this.#reason=reason;return false;}
  #build(fractionLo,fractionHi){
    this.#valid=false;if(!this.#body.isCurrent()||!this.#station.isCurrent())return this.#fail('Numerical source interval is not ready');this.#lo=fractionLo;this.#width=fractionHi-fractionLo;this.#bodyRevision=this.#body.revision;this.#stationRevision=this.#station.revision;this.#meta.sourceKind=this.#body.sourceKind;this.#meta.startTimeS=this.#body.startTimeS+this.#body.durationS*fractionLo;this.#meta.durationS=this.#body.durationS*this.#width;this.#meta.endTimeS=this.#meta.startTimeS+this.#meta.durationS;this.#meta.sourceSerial=this.#body.sourceSerial;
    const body=this.#bodyControls,station=this.#stationControls,full=this.#fullControls;this.#body.writePositionControls(full);restrictCubic(full,fractionLo,fractionHi,body);this.#station.writePositionControls(station);this.#meta.magnitudeM=1;let localRadius=0,velocityUpper=0;
    for(let i=0;i<12;i++){this.#relative[i]=body[i]-station[i];this.#meta.magnitudeM=Math.max(this.#meta.magnitudeM,Math.abs(body[i]),Math.abs(station[i]));if(!Number.isFinite(this.#relative[i])||this.#meta.magnitudeM>1e6)return this.#fail('Relative interval outside local metre domain');}
    for(let j=0;j<4;j++)localRadius=Math.max(localRadius,Math.hypot(station[j*3],station[j*3+1],station[j*3+2]));for(let j=0;j<3;j++)velocityUpper=Math.max(velocityUpper,3*Math.hypot(station[j*3+3]-station[j*3],station[j*3+4]-station[j*3+1],station[j*3+5]-station[j*3+2])/(1000*this.#meta.durationS));
    // A split very close to a cell boundary may collapse translated position
    // controls to the same rounded value. Bound the ACTUAL quadratic velocity
    // by its endpoint/derivative Bernstein controls as well.
    const first=this.#station.sample(0);if(first.status!=='resolved')return this.#fail('Unresolved station interval endpoint');const vx=first.vEciKmS.x,vy=first.vEciKmS.y,vz=first.vEciKmS.z,ax=first.aEciKmS2.x,ay=first.aEciKmS2.y,az=first.aEciKmS2.z;velocityUpper=Math.max(velocityUpper,first.vEciKmS.length(),Math.hypot(vx+ax*this.#meta.durationS/2,vy+ay*this.#meta.durationS/2,vz+az*this.#meta.durationS/2));const last=this.#station.sample(1);if(last.status!=='resolved')return this.#fail('Unresolved station interval endpoint');velocityUpper=Math.max(velocityUpper,last.vEciKmS.length());
    this.#meta.stationRadiusUpperKm=this.#origin.length()+localRadius*.001+this.#station.positionPaddingM*.001;this.#meta.stationVelocityUpperKmS=velocityUpper+this.#station.derivativePaddingKmS;
    // Position allowances already pay absolute ECI/time cancellation in each
    // source. This extra term pays local control/rigid-transform arithmetic.
    this.#meta.positionPaddingM=this.#body.positionPaddingM+this.#station.positionPaddingM;
    this.#meta.fieldOffsetM=this.#fieldP.length();this.#meta.arithmeticPaddingM=this.#meta.positionPaddingM+4096*Number.EPSILON*(1+2*this.#meta.magnitudeM+this.#meta.fieldOffsetM);
    if(!Number.isFinite(this.#meta.arithmeticPaddingM)||!Number.isFinite(this.#meta.fieldOffsetM)||this.#meta.fieldOffsetM>1e6)return this.#fail('Relative interval arithmetic domain');
    this.#valid=true;this.#reason='';return true;
  }
  refresh(fractionLo=0,fractionHi=1,originEciKm=this.#vehicle?.r){
    if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;
    if(!finite3(originEciKm)||!Number.isFinite(fractionLo)||!Number.isFinite(fractionHi)||fractionLo<0||fractionHi>1||!(fractionHi>fractionLo))return this.#fail('Invalid reusable relative interval');
    this.#origin.copy(originEciKm);try{if(!this.#body.refresh(this.#origin))return this.#fail('Vehicle interval refresh refused');const start=this.#body.startTimeS+this.#body.durationS*fractionLo,duration=this.#body.durationS*(fractionHi-fractionLo);if(!this.#station.refresh(start,duration,this.#origin))return this.#fail('Station interval refresh refused');return this.#build(fractionLo,fractionHi);}catch{return this.#fail('Relative interval refresh failed');}
  }
  invalidate(){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;return true;}
  writeStorageInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned interval storage info required');this.#body.writeStorageInfo(this.#bodyInfo);this.#station.writeStorageInfo(this.#stationInfo);out.revision=this.#revision;out.ready=this.isCurrent();out.reason=this.#reason;out.reusable=this.#reusable;out.typedBytes=this.#bodyInfo.typedBytes+this.#stationInfo.typedBytes+(this.#relative?.byteLength||0)+(this.#restricted?.byteLength||0)+(this.#bodyControls?.byteLength||0)+(this.#stationControls?.byteLength||0)+(this.#fullControls?.byteLength||0);return out;}
  dispose(){if(!this.#reusable||this.#disposed)return false;this.#disposed=true;this.#valid=false;this.#revision++;this.#body.dispose();this.#station.dispose();this.#vehicle=this.#trajectory=this.#relative=this.#restricted=this.#bodyControls=this.#stationControls=this.#fullControls=null;return true;}
  get revision(){return this.#revision;}
  get sourceKind(){return this.#meta.sourceKind;}
  get startTimeS(){return this.#meta.startTimeS;}
  get durationS(){return this.#meta.durationS;}
  get endTimeS(){return this.#meta.endTimeS;}
  get sourceSerial(){return this.#meta.sourceSerial;}
  get magnitudeM(){return this.#meta.magnitudeM;}
  get stationRadiusUpperKm(){return this.#meta.stationRadiusUpperKm;}
  get stationVelocityUpperKmS(){return this.#meta.stationVelocityUpperKmS;}
  get positionPaddingM(){return this.#meta.positionPaddingM;}
  get fieldOffsetM(){return this.#meta.fieldOffsetM;}
  get arithmeticPaddingM(){return this.#meta.arithmeticPaddingM;}
  isCurrent(revision=this.#revision){return !this.#disposed&&this.#valid&&revision===this.#revision&&this.#station.isCurrent(this.#stationRevision)&&this.#body.isCurrent(this.#bodyRevision);}
  writeRelativeControls(out){if(!(out instanceof Float64Array)||out.length!==12)throw new RangeError('Twelve caller-owned Float64 relative controls required');out.fill(NaN);if(!this.isCurrent())throw new Error('Stale vehicle/station interval');out.set(this.#relative);return out;}
  sample(fraction,revision=this.#revision){
    const s=this.sampleResult;s.status='invalid';s.reason='stale-or-invalid-fraction';s.bodyToField.elements.fill(NaN);s.centreRelativeEciM.set(NaN,NaN,NaN);
    if(!Number.isFinite(fraction)||fraction<0||fraction>1||!this.isCurrent(revision))return s;
    const body=this.#body.sample(this.#lo+this.#width*fraction),station=this.#station.sample(fraction);if(body.status!=='resolved'||station.status!=='resolved'){s.reason='unresolved-source-pose';return s;}
    evaluateCubic(this.#relative,fraction,s.centreRelativeEciM);this.#inverse.copy(station.rootToEci).conjugate();this.#centre.copy(s.centreRelativeEciM).applyQuaternion(this.#inverse).sub(this.#fieldP);this.#inverse.copy(this.#fieldQ).conjugate();this.#centre.applyQuaternion(this.#inverse);
    this.#stationQ.copy(station.rootToEci).multiply(this.#fieldQ).conjugate();this.#bodyQ.multiplyQuaternions(this.#stationQ,body.bodyToEci).normalize();s.bodyToField.compose(this.#centre,this.#bodyQ,this.#unit);s.status='resolved';s.reason='actual-rk4-hermite-relative-pose';return s;
  }
  bound(lo,hi,radiusM,revision=this.#revision){
    const b=this.boundResult;b.status='invalid';b.reason='stale-or-invalid-span';b.translationM=b.bodyRotationM=b.fieldRotationM=b.arithmeticM=b.totalM=NaN;
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi>1||!(hi>lo)||!Number.isFinite(radiusM)||radiusM<0||radiusM>1e6||!this.isCurrent(revision))return b;
    const body=this.#body.boundRotation(this.#lo+this.#width*lo,this.#lo+this.#width*hi),station=this.#station.boundRotation(lo,hi);if(body.status!=='bounded'||station.status!=='bounded'){b.status='unresolved';b.reason='unresolved-source-rotation';return b;}
    evaluateCubic(this.#relative,(lo+hi)/2,this.#centre);restrictCubic(this.#relative,lo,hi,this.#restricted);let translation=0;for(let i=0;i<12;i+=3)translation=Math.max(translation,Math.hypot(this.#restricted[i]-this.#centre.x,this.#restricted[i+1]-this.#centre.y,this.#restricted[i+2]-this.#centre.z));
    const lever=this.#centre.length()+radiusM+this.#meta.arithmeticPaddingM,rError=this.#station.positionPaddingM*.001,vError=this.#station.derivativePaddingKmS,hError=this.#meta.stationRadiusUpperKm*vError+this.#meta.stationVelocityUpperKmS*rError+rError*vError+4096*Number.EPSILON*(1+this.#meta.stationRadiusUpperKm*this.#meta.stationVelocityUpperKmS);
    const bodyAngleError=8*this.#body.quaternionArithmeticPadding/body.rawQuaternionNormLower,fieldAngleError=8*(rError/station.rLowerKm+hError/station.hLowerKm2S),arithmetic=this.#meta.arithmeticPaddingM+radiusM*Math.min(2,bodyAngleError)+lever*Math.min(2,fieldAngleError)+4096*Number.EPSILON*(1+this.#centre.length()+radiusM+this.#meta.fieldOffsetM);
    b.translationM=translation;b.bodyRotationM=2*radiusM*Math.sin(body.maxAngleFromMidRad/2);b.fieldRotationM=2*lever*Math.sin(station.maxAngleFromMidRad/2);b.arithmeticM=arithmetic;b.totalM=b.translationM+b.bodyRotationM+b.fieldRotationM+b.arithmeticM;
    if(!Number.isFinite(b.totalM)||b.totalM>1e6){b.status='unresolved';b.reason='relative-displacement-domain';return b;}b.status='bounded';b.reason='two-actual-numerical-interpolants';return b;
  }
}
