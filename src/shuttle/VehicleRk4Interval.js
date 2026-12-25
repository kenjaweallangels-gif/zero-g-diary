import {Vector3,Quaternion} from 'three';
import {evaluateCubic} from './CubicRigidMotion.js';
const N=30,EMPTY=new Float64Array(0),finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

const META_KEYS=Object.freeze(['sourceKind', 'startTimeS', 'durationS', 'endTimeS', 'sourceSerial', 'frameId', 'magnitudeM', 'coordinateTimePaddingS', 'positionPaddingM', 'quaternionArithmeticPadding', 'capturedBytes', 'controlBytes']);

/** A reproducible NUMERICAL dense extension of one captured, accepted vehicle
 * RK4 substep. Classical third-order continuous weights, raw endpoint preserved;
 * attitude follows the normalised quaternion cubic, NOT endpoint SLERP.
 * Bounds apply to this defined interpolant, NOT the unknown exact ODE solution.
 * Truncation/force discontinuities, trial rejection, CCD and reactions remain
 * outside this class. Copied historical data never reads a later live state. */
export class VehicleRk4Interval{
  #source;#trial;#reusable;#meta;#record;#recordData;#valid=false;#reason='not-loaded';#revision=0;#disposed=false;
  #controls;#positions;#restrictedQ;#derivativeQ;#q;#dq;#origin;#trialSource;
  constructor({vehicle,originEciKm,frameId='eci-local-metres',trial=false,reusable=false}={}){
    if(typeof trial!=='boolean'||typeof reusable!=='boolean'||typeof vehicle?.[trial?'writeTrialStep':'writeLastStep']!=='function'||trial&&typeof vehicle?.isTrialStepCurrent!=='function'||!finite3(originEciKm)||typeof frameId!=='string'||!frameId||frameId.length>128)throw new RangeError('Invalid captured vehicle source/origin/frame');
    this.#source=vehicle;this.#trial=trial;this.#reusable=reusable;this.#meta={sourceKind:trial?'trial':'accepted',startTimeS:NaN,durationS:NaN,endTimeS:NaN,sourceSerial:0,frameId,magnitudeM:NaN,coordinateTimePaddingS:NaN,positionPaddingM:NaN,quaternionArithmeticPadding:NaN,capturedBytes:0,controlBytes:0};
    for(const key of META_KEYS)Object.defineProperty(this,key,{get:Object.getOwnPropertyDescriptor(VehicleRk4Interval.prototype,key).get,enumerable:true});
    this.#origin=new Vector3().copy(originEciKm);this.#controls=new Float64Array(4*N);this.#positions=new Float64Array(12);this.#restrictedQ=new Float64Array(16);this.#derivativeQ=new Float64Array(12);this.#q=new Float64Array(4);this.#dq=new Float64Array(4);this.#recordData=new Float64Array(6*N);this.#record={data:this.#recordData,format:'',status:'unavailable',reason:'not-read',serial:0,startTimeS:NaN,durationS:NaN,endTimeS:NaN};
    this.sampleResult={status:'invalid',reason:'not-sampled',state:new Float64Array(N),rEciKm:new Vector3(),vEciKmS:new Vector3(),stateOmegaBodyRadS:new Vector3(),positionLocalM:new Vector3(),positionDerivativeKmS:new Vector3(),bodyToEci:new Quaternion(),poseOmegaBodyRadS:new Vector3(),rawQuaternionNorm:NaN};
    this.boundResult={status:'invalid',reason:'not-bounded',rawQuaternionNormLower:NaN,angularSpeedUpperRadS:NaN,angularPathFromMidRad:NaN,maxAngleFromMidRad:NaN};
    if(!this.#load(originEciKm)&&!reusable)throw new RangeError(this.#reason);if(!reusable)this.#record=this.#recordData=this.#source=null;Object.freeze(this);
  }
  #fail(reason){this.#valid=false;this.#reason=reason;return false;}
  #load(originEciKm){
    this.#valid=false;if(!finite3(originEciKm))return this.#fail('Invalid captured vehicle origin');
    const vehicle=this.#source,trial=this.#trial,record=this.#record;record.data=this.#recordData;if(trial)vehicle.writeTrialStep(record);else vehicle.writeLastStep(record);
    if(record.status!==(trial?'ready':'available')||record.format!==(trial?'orbital-vehicle-rk4-trial-v1':'orbital-vehicle-rk4-v1')||!Number.isFinite(record.startTimeS)||!Number.isFinite(record.durationS)||record.durationS<=0||!Number.isFinite(record.endTimeS)||!(record.endTimeS>record.startTimeS)||record.endTimeS!==record.startTimeS+record.durationS||!record.data.every(Number.isFinite))return this.#fail('No finite RK4 source substep');
    if(this.#reusable&&record.data!==this.#recordData)return this.#fail('Source replaced owned RK4 record storage');
    this.#meta.sourceKind=trial?'trial':'accepted';this.#trialSource=trial?vehicle:null;
    this.#meta.startTimeS=record.startTimeS;this.#meta.durationS=record.durationS;this.#meta.endTimeS=record.endTimeS;this.#meta.sourceSerial=record.serial;this.#origin.copy(originEciKm);
    const d=record.data,h=this.#meta.durationS,c=this.#controls;let scale=1,positionScale=1,velocityScale=1,qScale=1;
    for(let i=0;i<N;i++){
      c[i]=d[i];c[N+i]=d[i]+h*d[N+i]/3;c[2*N+i]=d[i]+h*(d[N+i]/6+d[2*N+i]/3+d[3*N+i]/3-d[4*N+i]/6);c[3*N+i]=d[5*N+i];
      for(let j=0;j<4;j++){const x=c[j*N+i];if(!Number.isFinite(x))return this.#fail('Dense RK4 control overflow');scale=Math.max(scale,Math.abs(x));if(i<3)positionScale=Math.max(positionScale,Math.abs(x));if(i>=3&&i<6)velocityScale=Math.max(velocityScale,Math.abs(x));if(i>=6&&i<10)qScale=Math.max(qScale,Math.abs(x));}
    }
    this.#meta.magnitudeM=1;for(let j=0;j<4;j++)for(let k=0;k<3;k++){
      // Translate BEFORE adding the small stage displacement to preserve local
      // precision; endpoint is the actual rounded RK4 result, not refitted.
      const base=(d[k]-this.#origin.getComponent(k))*1000;
      const x=j===0?base:j===1?base+h*d[N+k]*1000/3:j===2?base+h*(d[N+k]/6+d[2*N+k]/3+d[3*N+k]/3-d[4*N+k]/6)*1000:(d[5*N+k]-this.#origin.getComponent(k))*1000;
      if(!Number.isFinite(x))return this.#fail('Local vehicle position overflow');this.#positions[j*3+k]=x;this.#meta.magnitudeM=Math.max(this.#meta.magnitudeM,Math.abs(x));positionScale=Math.max(positionScale,Math.abs(this.#origin.getComponent(k)));
    }
    this.#meta.coordinateTimePaddingS=8*Number.EPSILON*(1+Math.abs(this.#meta.startTimeS)+Math.abs(this.#meta.endTimeS)+h);
    this.#meta.positionPaddingM=512*Number.EPSILON*(1+2*positionScale)*1000+Math.sqrt(3)*velocityScale*this.#meta.coordinateTimePaddingS*1000;
    this.#meta.quaternionArithmeticPadding=1024*Number.EPSILON*qScale;this.#meta.capturedBytes=record.data.byteLength;this.#meta.controlBytes=c.byteLength+this.#positions.byteLength;
    if(!Number.isFinite(this.#meta.positionPaddingM)||!Number.isFinite(this.#meta.coordinateTimePaddingS)||!Number.isFinite(this.#meta.quaternionArithmeticPadding)||!Number.isFinite(scale))return this.#fail('Dense RK4 precision overflow');
    for(let j=0;j<3;j++)for(let k=0;k<4;k++){const x=3*(c[(j+1)*N+6+k]-c[j*N+6+k])/h;if(!Number.isFinite(x))return this.#fail('Quaternion derivative overflow');this.#derivativeQ[j*4+k]=x;}
    this.#valid=true;this.#reason='';return true;
  }
  refresh(originEciKm=this.#origin){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;try{return this.#load(originEciKm);}catch{return this.#fail('RK4 source refresh failed');}}
  invalidate(){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;return true;}
  writeStorageInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned interval storage info required');out.revision=this.#revision;out.ready=this.isCurrent();out.reason=this.#reason;out.reusable=this.#reusable;out.typedBytes=(this.#controls?.byteLength||0)+(this.#positions?.byteLength||0)+(this.#restrictedQ?.byteLength||0)+(this.#derivativeQ?.byteLength||0)+(this.#q?.byteLength||0)+(this.#dq?.byteLength||0)+(this.#recordData?.byteLength||0)+this.sampleResult.state.byteLength;return out;}
  dispose(){if(!this.#reusable||this.#disposed)return false;this.#disposed=true;this.#valid=false;this.#revision++;this.#source=this.#trialSource=this.#record=this.#recordData=this.#controls=this.#positions=this.#restrictedQ=this.#derivativeQ=this.#q=this.#dq=null;this.sampleResult.state=EMPTY;return true;}
  get revision(){return this.#revision;}
  get sourceKind(){return this.#meta.sourceKind;}
  get startTimeS(){return this.#meta.startTimeS;}
  get durationS(){return this.#meta.durationS;}
  get endTimeS(){return this.#meta.endTimeS;}
  get sourceSerial(){return this.#meta.sourceSerial;}
  get frameId(){return this.#meta.frameId;}
  get magnitudeM(){return this.#meta.magnitudeM;}
  get coordinateTimePaddingS(){return this.#meta.coordinateTimePaddingS;}
  get positionPaddingM(){return this.#meta.positionPaddingM;}
  get quaternionArithmeticPadding(){return this.#meta.quaternionArithmeticPadding;}
  get capturedBytes(){return this.#meta.capturedBytes;}
  get controlBytes(){return this.#meta.controlBytes;}
  isCurrent(revision=this.#revision){return !this.#disposed&&this.#valid&&revision===this.#revision&&(!this.#trialSource||this.#trialSource.isTrialStepCurrent(this.#meta.sourceSerial));}
  writePositionControls(out){if(!(out instanceof Float64Array)||out.length!==12)throw new RangeError('Caller-owned twelve-component Float64 controls required');if(!this.isCurrent()){out.fill(NaN);throw new Error('Stale trial interval');}out.set(this.#positions);return out;}
  #evaluate(u,out){const v=1-u,a=v*v*v,b=3*v*v*u,c=3*v*u*u,d=u*u*u,C=this.#controls;for(let i=0;i<N;i++)out[i]=a*C[i]+b*C[N+i]+c*C[2*N+i]+d*C[3*N+i];}
  sample(fraction,revision=this.#revision){
    const s=this.sampleResult;s.status='invalid';s.reason='invalid-fraction';s.state.fill(NaN);s.rEciKm.set(NaN,NaN,NaN);s.vEciKmS.set(NaN,NaN,NaN);s.stateOmegaBodyRadS.set(NaN,NaN,NaN);s.positionLocalM.set(NaN,NaN,NaN);s.positionDerivativeKmS.set(NaN,NaN,NaN);s.bodyToEci.set(NaN,NaN,NaN,NaN);s.poseOmegaBodyRadS.set(NaN,NaN,NaN);s.rawQuaternionNorm=NaN;
    if(!Number.isFinite(fraction)||fraction<0||fraction>1||!this.isCurrent(revision)){s.reason='invalid-fraction-or-stale-trial';return s;}
    this.#evaluate(fraction,s.state);const y=s.state,n=Math.hypot(y[6],y[7],y[8],y[9]);s.rawQuaternionNorm=n;
    if(!(n>1e-12)||!Number.isFinite(n)||!y.every(Number.isFinite)){s.state.fill(NaN);s.reason='singular-or-nonfinite-dense-quaternion';return s;}
    s.rEciKm.fromArray(y,0);s.vEciKmS.fromArray(y,3);s.stateOmegaBodyRadS.fromArray(y,10);evaluateCubic(this.#positions,fraction,s.positionLocalM);s.bodyToEci.set(y[6]/n,y[7]/n,y[8]/n,y[9]/n);
    const v=1-fraction,P=this.#positions,D=this.#derivativeQ,Q=this.#dq;for(let k=0;k<3;k++)s.positionDerivativeKmS.setComponent(k,3*(v*v*(P[3+k]-P[k])+2*v*fraction*(P[6+k]-P[3+k])+fraction*fraction*(P[9+k]-P[6+k]))/(this.#meta.durationS*1000));
    let radial=0;for(let k=0;k<4;k++){Q[k]=v*v*D[k]+2*v*fraction*D[4+k]+fraction*fraction*D[8+k];radial+=y[6+k]/n*Q[k];}for(let k=0;k<4;k++)Q[k]=(Q[k]-y[6+k]/n*radial)/n;
    const q=s.bodyToEci;s.poseOmegaBodyRadS.set(2*(q.w*Q[0]-q.x*Q[3]-q.y*Q[2]+q.z*Q[1]),2*(q.w*Q[1]-q.y*Q[3]-q.z*Q[0]+q.x*Q[2]),2*(q.w*Q[2]-q.z*Q[3]-q.x*Q[1]+q.y*Q[0]));
    if(!Number.isFinite(s.positionDerivativeKmS.lengthSq())||!Number.isFinite(s.poseOmegaBodyRadS.lengthSq())){s.reason='dense-derivative-overflow';s.state.fill(NaN);s.rEciKm.set(NaN,NaN,NaN);s.vEciKmS.set(NaN,NaN,NaN);s.stateOmegaBodyRadS.set(NaN,NaN,NaN);s.positionLocalM.set(NaN,NaN,NaN);s.positionDerivativeKmS.set(NaN,NaN,NaN);s.bodyToEci.set(NaN,NaN,NaN,NaN);s.poseOmegaBodyRadS.set(NaN,NaN,NaN);return s;}
    s.status='resolved';s.reason='normalised-numerical-rk4-extension';return s;
  }
  boundRotation(lo,hi,revision=this.#revision){
    const b=this.boundResult;b.status='invalid';b.reason='invalid-span';b.rawQuaternionNormLower=b.angularSpeedUpperRadS=b.angularPathFromMidRad=b.maxAngleFromMidRad=NaN;
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi>1||!(hi>lo)||!this.isCurrent(revision)){b.reason='invalid-span-or-stale-trial';return b;}
    const a=1-lo,z=1-hi,width=hi-lo,C=this.#controls,R=this.#restrictedQ,D=this.#derivativeQ,Q=this.#q,mid=(lo+hi)/2,m=1-mid;let n2=0;
    for(let k=0;k<4;k++){
      const p0=C[6+k],p1=C[N+6+k],p2=C[2*N+6+k],p3=C[3*N+6+k],first=a*a*a*p0+3*a*a*lo*p1+3*a*lo*lo*p2+lo*lo*lo*p3,last=z*z*z*p0+3*z*z*hi*p1+3*z*hi*hi*p2+hi*hi*hi*p3;
      R[k]=first;R[4+k]=first+width*(a*a*(p1-p0)+2*a*lo*(p2-p1)+lo*lo*(p3-p2));R[8+k]=last-width*(z*z*(p1-p0)+2*z*hi*(p2-p1)+hi*hi*(p3-p2));R[12+k]=last;
      Q[k]=m*m*m*p0+3*m*m*mid*p1+3*m*mid*mid*p2+mid*mid*mid*p3;n2+=Q[k]*Q[k];
    }
    if(!(n2>1e-24)||!Number.isFinite(n2)){b.status='unresolved';b.reason='singular-or-overflowed-quaternion';return b;}const n=Math.sqrt(n2);for(let k=0;k<4;k++)Q[k]/=n;
    let lower=Infinity,derivativeMax=0;for(let j=0;j<4;j++){let projection=0;for(let k=0;k<4;k++)projection+=R[j*4+k]*Q[k];lower=Math.min(lower,projection);}
    for(let j=0;j<3;j++){let sum=0;for(let k=0;k<4;k++){const p0=D[k],p1=D[4+k],p2=D[8+k],first=a*a*p0+2*a*lo*p1+lo*lo*p2,last=z*z*p0+2*z*hi*p1+hi*hi*p2,x=j===0?first:j===1?first+width*(a*(p1-p0)+lo*(p2-p1)):last;sum+=x*x;}derivativeMax=Math.max(derivativeMax,Math.sqrt(sum));}
    lower-=this.#meta.quaternionArithmeticPadding;b.rawQuaternionNormLower=lower;if(!(lower>1e-12)||!Number.isFinite(derivativeMax)){b.status='unresolved';b.reason='no-positive-quaternion-norm-bound';return b;}
    const omega=2*(derivativeMax+this.#meta.quaternionArithmeticPadding/this.#meta.durationS)/lower*(1+2048*Number.EPSILON),angle=omega*(this.#meta.durationS*width/2+2*this.#meta.coordinateTimePaddingS)+4096*Number.EPSILON;
    if(!Number.isFinite(omega)||!Number.isFinite(angle)){b.status='unresolved';b.reason='angular-bound-overflow';return b;}
    b.angularSpeedUpperRadS=omega;b.angularPathFromMidRad=angle;b.maxAngleFromMidRad=Math.min(Math.PI,angle);b.status='bounded';b.reason='normalised-rk4-cubic-bernstein-bound';return b;
  }
}
