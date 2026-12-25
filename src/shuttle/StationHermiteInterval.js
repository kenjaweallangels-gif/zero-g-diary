import {Vector3,Quaternion,Matrix4} from 'three';
import {lvlhBasis} from '../core/Universe.js';
import {restrictCubic} from './CubicRigidMotion.js';
const C3=Object.freeze([1,3,3,1]),C2=Object.freeze([1,2,1]),C5=Object.freeze([1,5,10,10,5,1]),C6=Object.freeze([1,6,15,20,15,6,1]);
const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

const META_KEYS=Object.freeze(['startTimeS', 'durationS', 'frameId', 'sourceCellStartS', 'sourceCellEndS', 'sourceValidUntilS', 'magnitudeM', 'coordinateTimePaddingS', 'positionPaddingM', 'derivativePaddingKmS', 'accelerationPaddingKmS2']);

/** Copied interval of StationManeuver's ACTUAL position interpolant and its
 * prescribed LVLH axes. It never fits endpoints or substitutes SLERP for LVLH.
 * Translation output is local ECI metres about the explicit copied origin.
 * It does not qualify a vehicle/RK4 path, relative collision or force binding.
 * New official history commands invalidate the snapshot; cache fills do not. */
export class StationHermiteInterval{
  #reusable;#meta;#span;#spanData;#valid=false;#reason='not-loaded';#revision=0;#disposed=false;
  #source;#historyLength;#segmentIndex;#segmentStartS;#cellStartS;#cellH;#lo;#width;#endpoints;#origin;#positionControls;#r;#v;#a;#restrictedR;#restrictedV;#restrictedA;#h;#triple;#rMid;#vMid;#aMid;#hMid;#basis;
  constructor({trajectory,startTimeS,durationS,originEciKm,frameId='eci-local-metres',reusable=false}={}){
    if(typeof reusable!=='boolean'||typeof trajectory?.writePositionSpan!=='function'||typeof trajectory?.canSample!=='function'||!Array.isArray(trajectory.segments)||!finite3(originEciKm)||typeof frameId!=='string'||!frameId||frameId.length>128)throw new RangeError('Invalid actual station interval/source/frame');
    this.#source=trajectory;this.#reusable=reusable;this.#meta={startTimeS:NaN,durationS:NaN,frameId,sourceCellStartS:NaN,sourceCellEndS:NaN,sourceValidUntilS:NaN,magnitudeM:NaN,coordinateTimePaddingS:NaN,positionPaddingM:NaN,derivativePaddingKmS:NaN,accelerationPaddingKmS2:NaN};this.#origin=new Vector3().copy(originEciKm);this.#spanData=new Float64Array(12);this.#span={endpointsKm:this.#spanData,status:'invalid',reason:'not-read',t0S:NaN,t1S:NaN,validUntilS:NaN,segmentStartS:NaN,segmentIndex:-1,historyLength:0};
    for(const key of META_KEYS)Object.defineProperty(this,key,{get:Object.getOwnPropertyDescriptor(StationHermiteInterval.prototype,key).get,enumerable:true});
    this.#r=new Float64Array(12);this.#v=new Float64Array(9);this.#a=new Float64Array(6);this.#positionControls=new Float64Array(12);this.#restrictedR=new Float64Array(12);this.#restrictedV=new Float64Array(9);this.#restrictedA=new Float64Array(6);this.#h=new Float64Array(18);this.#triple=new Float64Array(7);this.#rMid=new Vector3();this.#vMid=new Vector3();this.#aMid=new Vector3();this.#hMid=new Vector3();this.#basis=new Matrix4();
    this.sampleResult={status:'invalid',reason:'not-sampled',rEciKm:new Vector3(NaN,NaN,NaN),vEciKmS:new Vector3(NaN,NaN,NaN),aEciKmS2:new Vector3(NaN,NaN,NaN),positionLocalM:new Vector3(NaN,NaN,NaN),rootToEci:new Quaternion(NaN,NaN,NaN,NaN)};
    this.boundResult={status:'unresolved',reason:'not-bounded',angularSpeedUpperRadS:NaN,angularPathFromMidRad:NaN,maxAngleFromMidRad:NaN,rLowerKm:NaN,hLowerKm2S:NaN};
    if(!this.#load(startTimeS,durationS,originEciKm)&&!reusable)throw new RangeError(this.#reason);if(!reusable){this.#span=null;this.#spanData=this.#endpoints;}Object.freeze(this);
  }
  #fail(reason){this.#valid=false;this.#reason=reason;return false;}
  #load(startTimeS,durationS,originEciKm){
    this.#valid=false;if(!Number.isFinite(startTimeS)||!Number.isFinite(durationS)||durationS<=0||!Number.isFinite(startTimeS+durationS)||!(startTimeS+durationS>startTimeS)||!finite3(originEciKm))return this.#fail('Invalid actual station interval/source/frame');
    const trajectory=this.#source,span=this.#span;span.endpointsKm=this.#spanData;trajectory.writePositionSpan(startTimeS,span);if(span.status!=='available'||startTimeS+durationS>span.validUntilS||!trajectory.canSample(startTimeS+durationS))return this.#fail('Station interval crosses unavailable interpolation/command/horizon boundary');
    this.#source=trajectory;this.#historyLength=span.historyLength;this.#segmentIndex=span.segmentIndex;this.#segmentStartS=span.segmentStartS;this.#cellStartS=span.t0S;this.#cellH=span.t1S-span.t0S;this.#lo=(startTimeS-span.t0S)/this.#cellH;this.#width=durationS/this.#cellH;if(this.#reusable&&span.endpointsKm!==this.#spanData)return this.#fail('Source replaced owned Hermite span storage');this.#endpoints=span.endpointsKm;this.#origin.copy(originEciKm);
    this.#meta.startTimeS=startTimeS;this.#meta.durationS=durationS;this.#meta.sourceCellStartS=span.t0S;this.#meta.sourceCellEndS=span.t1S;this.#meta.sourceValidUntilS=span.validUntilS;
    let absoluteScale=1,velocityScale=1;
    const e=this.#endpoints,H=this.#cellH;for(let k=0;k<3;k++){const p0=e[k],v0=e[k+3],p1=e[k+6],v1=e[k+9],middle=3*(p1-p0)/H-v0-v1;this.#r[k]=p0;this.#r[k+3]=p0+H*v0/3;this.#r[k+6]=p1-H*v1/3;this.#r[k+9]=p1;this.#v[k]=v0;this.#v[k+3]=middle;this.#v[k+6]=v1;this.#a[k]=2*(middle-v0)/H;this.#a[k+3]=2*(v1-middle)/H;absoluteScale=Math.max(absoluteScale,Math.abs(p0),Math.abs(p1),Math.abs(this.#origin.getComponent(k)));velocityScale=Math.max(velocityScale,Math.abs(v0),Math.abs(v1),Math.abs(middle));}
    for(let i=0;i<12;i++)if(!Number.isFinite(this.#r[i])||i<9&&!Number.isFinite(this.#v[i])||i<6&&!Number.isFinite(this.#a[i]))return this.#fail('Station interpolation arithmetic overflow');
    restrictCubic(this.#r,this.#lo,this.#lo+this.#width,this.#positionControls);this.#meta.magnitudeM=1;for(let i=0;i<12;i++){this.#positionControls[i]=(this.#positionControls[i]-this.#origin.getComponent(i%3))*1000;if(!Number.isFinite(this.#positionControls[i]))return this.#fail('Local station control overflow');this.#meta.magnitudeM=Math.max(this.#meta.magnitudeM,Math.abs(this.#positionControls[i]));}
    let accelerationScale=0,jerkScale=0;for(let k=0;k<3;k++){accelerationScale=Math.max(accelerationScale,Math.abs(this.#a[k]),Math.abs(this.#a[k+3]));jerkScale=Math.max(jerkScale,Math.abs(this.#a[k+3]-this.#a[k])/H);}
    this.#meta.coordinateTimePaddingS=8*Number.EPSILON*(1+Math.abs(startTimeS)+Math.abs(span.t0S)+Math.abs(span.segmentStartS)+durationS);
    this.#meta.positionPaddingM=512*Number.EPSILON*(1+2*absoluteScale)*1000+Math.sqrt(3)*velocityScale*this.#meta.coordinateTimePaddingS*1000;this.#meta.derivativePaddingKmS=1024*Number.EPSILON*(1+velocityScale+absoluteScale/H)+Math.sqrt(3)*accelerationScale*this.#meta.coordinateTimePaddingS;this.#meta.accelerationPaddingKmS2=4096*Number.EPSILON*(1+velocityScale/H+absoluteScale/(H*H))+Math.sqrt(3)*jerkScale*this.#meta.coordinateTimePaddingS;
    if(!Number.isFinite(this.#meta.coordinateTimePaddingS)||!Number.isFinite(this.#meta.positionPaddingM)||!Number.isFinite(this.#meta.derivativePaddingKmS)||!Number.isFinite(this.#meta.accelerationPaddingKmS2))return this.#fail('Station precision allowance overflow');
    this.#valid=true;this.#reason='';return true;
  }
  refresh(startTimeS,durationS,originEciKm=this.#origin){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;try{return this.#load(startTimeS,durationS,originEciKm);}catch{return this.#fail('Station interval refresh failed');}}
  invalidate(){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;return true;}
  writeStorageInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned interval storage info required');out.revision=this.#revision;out.ready=this.isCurrent();out.reason=this.#reason;out.reusable=this.#reusable;out.typedBytes=(this.#spanData?.byteLength||0)+(this.#r?.byteLength||0)+(this.#v?.byteLength||0)+(this.#a?.byteLength||0)+(this.#positionControls?.byteLength||0)+(this.#restrictedR?.byteLength||0)+(this.#restrictedV?.byteLength||0)+(this.#restrictedA?.byteLength||0)+(this.#h?.byteLength||0)+(this.#triple?.byteLength||0);return out;}
  dispose(){if(!this.#reusable||this.#disposed)return false;this.#disposed=true;this.#valid=false;this.#revision++;this.#source=this.#span=this.#spanData=this.#endpoints=this.#r=this.#v=this.#a=this.#positionControls=this.#restrictedR=this.#restrictedV=this.#restrictedA=this.#h=this.#triple=null;return true;}
  get revision(){return this.#revision;}
  get startTimeS(){return this.#meta.startTimeS;}
  get durationS(){return this.#meta.durationS;}
  get frameId(){return this.#meta.frameId;}
  get sourceCellStartS(){return this.#meta.sourceCellStartS;}
  get sourceCellEndS(){return this.#meta.sourceCellEndS;}
  get sourceValidUntilS(){return this.#meta.sourceValidUntilS;}
  get magnitudeM(){return this.#meta.magnitudeM;}
  get coordinateTimePaddingS(){return this.#meta.coordinateTimePaddingS;}
  get positionPaddingM(){return this.#meta.positionPaddingM;}
  get derivativePaddingKmS(){return this.#meta.derivativePaddingKmS;}
  get accelerationPaddingKmS2(){return this.#meta.accelerationPaddingKmS2;}
  isCurrent(revision=this.#revision){if(this.#disposed||!this.#valid||revision!==this.#revision)return false;try{return this.#source.segments?.length===this.#historyLength&&this.#source.segments[this.#segmentIndex]?.t0===this.#segmentStartS&&this.#source.canSample(this.#meta.startTimeS+this.#meta.durationS);}catch{return false;}}
  writePositionControls(out){if(out?.length!==12)throw new RangeError('Caller-owned twelve-component position controls required');for(let i=0;i<12;i++)out[i]=NaN;if(!this.isCurrent())throw new Error('Stale station interval');for(let i=0;i<12;i++)out[i]=this.#positionControls[i];return out;}
  #evaluate(u,r,v,a){
    const e=this.#endpoints,H=this.#cellH,u2=u*u,u3=u2*u;for(let k=0;k<3;k++){r.setComponent(k,(2*u3-3*u2+1)*e[k]+(u3-2*u2+u)*H*e[k+3]+(-2*u3+3*u2)*e[k+6]+(u3-u2)*H*e[k+9]);v.setComponent(k,(6*u2-6*u)/H*e[k]+(3*u2-4*u+1)*e[k+3]+(-6*u2+6*u)/H*e[k+6]+(3*u2-2*u)*e[k+9]);a.setComponent(k,(12*u-6)/(H*H)*e[k]+(6*u-4)/H*e[k+3]+(-12*u+6)/(H*H)*e[k+6]+(6*u-2)/H*e[k+9]);}
  }
  sample(fraction,revision=this.#revision){
    const s=this.sampleResult;s.status='invalid';s.reason='stale-or-invalid-fraction';s.rEciKm.set(NaN,NaN,NaN);s.vEciKmS.set(NaN,NaN,NaN);s.aEciKmS2.set(NaN,NaN,NaN);s.positionLocalM.set(NaN,NaN,NaN);s.rootToEci.set(NaN,NaN,NaN,NaN);
    if(!Number.isFinite(fraction)||fraction<0||fraction>1||!this.isCurrent(revision))return s;this.#evaluate(this.#lo+this.#width*fraction,s.rEciKm,s.vEciKmS,s.aEciKmS2);this.#hMid.crossVectors(s.rEciKm,s.vEciKmS);this.#rMid.copy(s.rEciKm).normalize();this.#vMid.copy(s.vEciKmS).addScaledVector(this.#rMid,-s.vEciKmS.dot(this.#rMid));if(!(s.rEciKm.length()>1e-6&&this.#hMid.length()>1e-9&&this.#vMid.lengthSq()>=1e-18)||!Number.isFinite(s.rEciKm.lengthSq())||!Number.isFinite(s.vEciKmS.lengthSq())||!Number.isFinite(s.aEciKmS2.lengthSq())||!Number.isFinite(this.#hMid.lengthSq())){s.reason='radial-fallback-or-arithmetic-domain';s.rEciKm.set(NaN,NaN,NaN);s.vEciKmS.set(NaN,NaN,NaN);s.aEciKmS2.set(NaN,NaN,NaN);return s;}
    lvlhBasis(s.rEciKm,s.vEciKmS,this.#basis);s.rootToEci.setFromRotationMatrix(this.#basis).normalize();s.positionLocalM.copy(s.rEciKm).sub(this.#origin).multiplyScalar(1000);s.status='resolved';s.reason='actual-hermite-and-lvlh';return s;
  }
  boundRotation(lo,hi,revision=this.#revision){
    const b=this.boundResult;b.status='invalid';b.reason='stale-or-invalid-span';b.angularSpeedUpperRadS=b.angularPathFromMidRad=b.maxAngleFromMidRad=b.rLowerKm=b.hLowerKm2S=NaN;
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi>1||!(hi>lo)||!this.isCurrent(revision))return b;
    const a=this.#lo+this.#width*lo,z=this.#lo+this.#width*hi,width=z-a,R=this.#restrictedR,V=this.#restrictedV,A=this.#restrictedA,H=this.#h,T=this.#triple;restrictCubic(this.#r,a,z,R);
    for(let k=0;k<3;k++){const p0=this.#v[k],p1=this.#v[k+3],p2=this.#v[k+6],first=(1-a)**2*p0+2*a*(1-a)*p1+a*a*p2,last=(1-z)**2*p0+2*z*(1-z)*p1+z*z*p2;V[k]=first;V[k+3]=first+width*((1-a)*(p1-p0)+a*(p2-p1));V[k+6]=last;A[k]=(1-a)*this.#a[k]+a*this.#a[k+3];A[k+3]=(1-z)*this.#a[k]+z*this.#a[k+3];}
    this.#evaluate((a+z)/2,this.#rMid,this.#vMid,this.#aMid);const radius=this.#rMid.length();this.#hMid.crossVectors(this.#rMid,this.#vMid);const momentum=this.#hMid.length();if(!(radius>1e-6&&momentum>1e-9)||!Number.isFinite(radius)||!Number.isFinite(momentum)){b.status='unresolved';b.reason='singular-or-overflowed-lvlh';return b;}this.#rMid.multiplyScalar(1/radius);this.#hMid.multiplyScalar(1/momentum);
    H.fill(0);T.fill(0);let rMin=Infinity,rMax=0,vMax=0,aMax=0,hMin=Infinity,hMax=0;
    for(let i=0;i<4;i++){const k=i*3;rMin=Math.min(rMin,R[k]*this.#rMid.x+R[k+1]*this.#rMid.y+R[k+2]*this.#rMid.z);rMax=Math.max(rMax,Math.hypot(R[k],R[k+1],R[k+2]));}
    for(let i=0;i<3;i++)vMax=Math.max(vMax,Math.hypot(V[i*3],V[i*3+1],V[i*3+2]));for(let i=0;i<2;i++)aMax=Math.max(aMax,Math.hypot(A[i*3],A[i*3+1],A[i*3+2]));
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){const r=i*3,v=j*3,k=(i+j)*3,weight=C3[i]*C2[j]/C5[i+j];H[k]+=weight*(R[r+1]*V[v+2]-R[r+2]*V[v+1]);H[k+1]+=weight*(R[r+2]*V[v]-R[r]*V[v+2]);H[k+2]+=weight*(R[r]*V[v+1]-R[r+1]*V[v]);}
    for(let i=0;i<6;i++){const k=i*3;hMin=Math.min(hMin,H[k]*this.#hMid.x+H[k+1]*this.#hMid.y+H[k+2]*this.#hMid.z);hMax=Math.max(hMax,Math.hypot(H[k],H[k+1],H[k+2]));}
    for(let i=0;i<6;i++)for(let j=0;j<2;j++){const h=i*3,k=j*3;T[i+j]+=C5[i]/C6[i+j]*(H[h]*A[k]+H[h+1]*A[k+1]+H[h+2]*A[k+2]);}let triple=0;for(let i=0;i<7;i++)triple=Math.max(triple,Math.abs(T[i]));
    const rError=this.#meta.positionPaddingM*.001,vError=this.#meta.derivativePaddingKmS,aError=this.#meta.accelerationPaddingKmS2,hError=4096*Number.EPSILON*(1+rMax*vMax)+rMax*vError+vMax*rError;rMin-=rError;hMin-=hError;rMax+=rError;hMax+=hError;triple+=4096*Number.EPSILON*(1+hMax*aMax)+hMax*aError+aMax*hError;
    b.rLowerKm=rMin;b.hLowerKm2S=hMin;if(!(rMin>0&&hMin>0)){b.status='unresolved';b.reason='unresolved-radius-or-angular-momentum';return b;}if(!(hMin/rMax>1e-9+4*vError)){b.status='unresolved';b.reason='near-radial-lvlh-fallback-domain';return b;}
    const omega=Math.hypot(hMax/(rMin*rMin),rMax*triple/(hMin*hMin))*(1+4096*Number.EPSILON),angle=omega*(this.#meta.durationS*(hi-lo)/2+2*this.#meta.coordinateTimePaddingS)+4096*Number.EPSILON;if(!Number.isFinite(omega)||!Number.isFinite(angle)){b.status='unresolved';b.reason='bound-overflow';return b;}b.angularSpeedUpperRadS=omega;b.angularPathFromMidRad=angle;b.maxAngleFromMidRad=Math.min(Math.PI,angle);b.status='bounded';b.reason='actual-hermite-lvlh-bernstein-bound';return b;
  }
}
