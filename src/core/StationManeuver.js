import * as THREE from 'three';

const G0=9.80665,MU=398600.4418,RE=6378.137,J2=1.08263e-3,DAY=86400,D=Math.PI/180,N=11;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

/** Fictional station EP allocation, not a specification of an existing engine or a qualified power plant.
 * NASA/JPL: T/P=2*eta/(g0*Isp); mdot=T/(g0*Isp). The default 0.25-degree change takes months. */
export const STATION_MANEUVER_ASSUMPTIONS=Object.freeze({
  dryMassKg:1200000,propellantCapacityKg:5000,nominalThrustN:20,ispSeconds:2500,efficiency:.60,
  powerAllocationW:250000,solarAvailableW:600000,batteryKWh:100,batteryReserveFraction:.10,
  batteryChargePowerW:150000,batteryDischargePowerW:250000,
  sampleSeconds:30,integrationStepSeconds:10,maxCachedDays:4,maxPredictionDays:3650,maxCommands:32,
  planningAvailability:.80,
  scope:'Explicit coast initialization/inclination requests. Finite normal thrust; default Earth + J2 or an explicitly shared ECI gravity callback. No automatic plane schedule.',
  limitations:'Author mass/power budgets; frozen control pole per command, approximate eclipse power. Default gravity omits drag/third bodies; optional callback defines its own force scope. No attitude/structure/plume/thermal coupling or full optimal-control solution.',
  sources:Object.freeze(['https://descanso.jpl.nasa.gov/SciTechBook/series4/Electric_Propulsion_2nd_edition.pdf',
    'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/specific-impulse/',
    'https://science.nasa.gov/learn/basics-of-space-flight/chapter13-1/']),
});

/** Causal ECI trajectory. Prediction fills bounded caches; it never spends resources at another clock time.
 * State: r[km],v[km/s],mass[kg],battery[J],used electrical energy[J],integrated thrust dV[m/s],thrust-only di[rad].
 * A cancellation creates a continuous coast segment; it never switches back to the original analytic orbit. */
export class StationManeuver {
  constructor(orbit,options={}) {
    this.orbit=orbit;this.config={...STATION_MANEUVER_ASSUMPTIONS,...options};
    const c=this.config;
    for(const key of ['dryMassKg','ispSeconds','integrationStepSeconds','sampleSeconds'])if(!(c[key]>0))throw new RangeError(`StationManeuver ${key} must be positive`);
    if(DAY%c.sampleSeconds)throw new RangeError('StationManeuver sample interval must divide a day');
    this.segments=[];this.hasTrajectory=false;this.rejectedReason=null;
    this.exhaustVelocity=c.ispSeconds*G0;this.initialMass=c.dryMassKg+c.propellantCapacityKg;
    this.batteryCapacityJ=c.batteryKWh*3600000;this.batteryReserveJ=this.batteryCapacityJ*c.batteryReserveFraction;
    this.powerLimitedThrustN=Math.min(c.nominalThrustN,2*c.efficiency*c.powerAllocationW/this.exhaustVelocity);
    this._seedState={r:new THREE.Vector3(),v:new THREE.Vector3(),s:new THREE.Vector3(),dateRotation:new THREE.Matrix4()};
    this._sunState={r:new THREE.Vector3(),v:new THREE.Vector3(),s:new THREE.Vector3(),dateRotation:new THREE.Matrix4()};
    this._snapshotState=new Float64Array(N);this._reportState=new Float64Array(N);this._integrated=new Float64Array(N);
    this._a=new Float64Array(N);this._b=new Float64Array(N);this._c=new Float64Array(N);this._d=new Float64Array(N);this._tmp=new Float64Array(N);
    this._sun=new Float64Array(3);this._sunCache=new Map();this._pole=new THREE.Vector3();this._forceN=0;this._powerW=0;
    this._gravityPosition=new THREE.Vector3();this._gravityAcceleration=new THREE.Vector3();
    this.assumptions=this.config;
  }
  _base(t,out) {return this.orbit.computeState(t,out,true);}
  _snapshot(t,out) {
    const trajectory=this.sampleState(t,out),base=this._base(t,this._seedState);
    if(!trajectory){base.r.toArray(out,0);base.v.toArray(out,3);out[6]=this.initialMass;out[7]=this.batteryCapacityJ;out[8]=0;out[9]=0;out[10]=0;}
    return base;
  }
  _inclination(y,pole) {
    const hx=y[1]*y[5]-y[2]*y[4],hy=y[2]*y[3]-y[0]*y[5],hz=y[0]*y[4]-y[1]*y[3];
    return Math.acos(clamp((hx*pole[0]+hy*pole[1]+hz*pole[2])/Math.hypot(hx,hy,hz),-1,1));
  }
  _reject(reason,message) {return {ok:false,reason,message,isEstimate:true};}
  /** Explicit pilot bootstrap, never called by ordinary orbit updates. Keep the accepted
   * r/v exactly at the boundary, then propagate one causal path for station and craft.
   * An existing burn/history is never cancelled or silently assigned another gravity. */
  ensureDynamicTrajectory(t=this.orbit.simTime||0,gravity=null) {
    if(!Number.isFinite(t))return this._commandReject('invalid-time','Некорректное время начала численной траектории.');
    if(gravity!==null&&typeof gravity!=='function')return this._commandReject('invalid-gravity','Нужна функция ускорения в ECI или стандартная модель тяготения.');
    if(this.segments.length&&t<this.segments.at(-1).t0)return this._commandReject('historical-command','Начало полёта в прошлом требует отдельной ветви истории.');
    if(!this.canSample(t))return this._commandReject('prediction-limit','Запрошенное время находится за горизонтом текущей траектории.');
    const existing=this._find(t);
    if(existing){
      if(existing.gravity!==gravity)return this._commandReject('gravity-mismatch','Существующая траектория использует другую модель тяготения; её история и тяга сохранены.');
      this.rejectedReason=null;return {ok:true,created:false,startedAt:existing.t0,gravityModel:gravity?'shared-eci':'earth-j2'};
    }
    if(this.segments.length>=this.config.maxCommands)return this._commandReject('history-limit','Достигнут предел сохранённых команд этого сеанса.');
    const base=this._snapshot(t,this._snapshotState),state=this._snapshotState.slice();
    if(gravity){
      try{this._sharedGravity(t,state,gravity);}catch(error){return this._commandReject('invalid-gravity','Функция тяготения не вернула конечное ускорение в ECI.');}
    }
    const pole=new THREE.Vector3(0,0,1).applyMatrix4(base.dateRotation).normalize().toArray();
    // Close-range flight needs finer interpolation without eagerly predicting a day.
    // Retain the configured cache/horizon duration; only this explicit branch changes cadence.
    const sampling={sampleSeconds:Math.min(2,this.config.sampleSeconds),integrationStepSeconds:Math.min(2,this.config.integrationStepSeconds),pageSeconds:600};
    this.segments.push(this._segment(t,state,pole,0,null,'coasting',null,gravity,sampling));
    this.hasTrajectory=true;this.rejectedReason=null;return {ok:true,created:true,startedAt:t,gravityModel:gravity?'shared-eci':'earth-j2'};
  }
  /** Logical preview only: no command, clock, resource snapshot or orbital element is changed. */
  estimate({deltaInclinationDeg=.25}={},t=this.orbit.simTime||0) {
    if(!Number.isFinite(t))return this._reject('invalid-time','Некорректное время запроса.');
    if(!this.canSample(t))return this._reject('prediction-limit','Запрошенное время находится за проверяемым горизонтом текущей траектории.');
    if(!Number.isFinite(deltaInclinationDeg)||Math.abs(deltaInclinationDeg)>5||Math.abs(deltaInclinationDeg)<1e-6)return this._reject('invalid-inclination','Нужна ненулевая смена наклонения в пределах ±5°.');
    const base=this._snapshot(t,this._snapshotState),y=this._snapshotState;
    this._pole.set(0,0,1).applyMatrix4(base.dateRotation).normalize();
    const pole=this._sun;pole[0]=this._pole.x;pole[1]=this._pole.y;pole[2]=this._pole.z;
    const inclination=this._inclination(y,pole),target=inclination+deltaInclinationDeg*D;
    if(target<5*D||target>175*D)return this._reject('polar-limit','Этот контроллер не поддерживает переход через экваториальную/полярную особую ветвь.');
    const speed=Math.hypot(y[3],y[4],y[5])*1000,angle=Math.abs(deltaInclinationDeg)*D;
    // Smooth normal acceleration proportional to cos(u): mean di/dt=T/(2*m*v), accumulated dV≈4*v*di/pi.
    const deltaVMps=4/Math.PI*speed*angle,propellant=y[6]*(1-Math.exp(-deltaVMps/this.exhaustVelocity));
    const remaining=y[6]-this.config.dryMassKg;
    if(propellant>remaining*.98)return this._reject('insufficient-propellant','Запаса рабочего тела недостаточно для запрошенной смены наклонения.');
    if(!(this.powerLimitedThrustN>0))return this._reject('no-power','Нет выделенной мощности или доступной тяги.');
    const minimumSeconds=2*y[6]*speed*angle/this.powerLimitedThrustN;
    return {ok:true,isEstimate:true,deltaVMps,estimatedPropellantKg:propellant,minimumSeconds,
      estimatedSeconds:minimumSeconds/this.config.planningAvailability,
      currentInclinationDeg:inclination/D,targetInclinationDeg:target/D,deltaInclinationDeg,
      thrustN:this.powerLimitedThrustN,powerW:this.powerLimitedThrustN*this.exhaustVelocity/(2*this.config.efficiency)};
  }
  request(command={},t=this.orbit.simTime||0) {
    if(this.segments.length&&t<this.segments.at(-1).t0)return this._commandReject('historical-command','Новая команда в прошлом требует отдельной ветви истории; перемотка не переписывает манёвр.');
    if(this.segments.length>=this.config.maxCommands)return this._commandReject('history-limit','Достигнут предел сохранённых команд этого сеанса.');
    const preview=this.estimate(command,t);if(!preview.ok){this.rejectedReason=preview.reason;return preview;}
    const base=this._snapshot(t,this._snapshotState),state=this._snapshotState.slice();state[10]=0;
    const pole=new THREE.Vector3(0,0,1).applyMatrix4(base.dateRotation).normalize().toArray();
    const previous=this._find(t);
    this.segments.push(this._segment(t,state,pole,preview.deltaInclinationDeg*D,preview.targetInclinationDeg,'requested',preview,previous?.gravity??null,previous?.sampling));
    this.hasTrajectory=true;this.rejectedReason=null;return {...preview,startedAt:t};
  }
  _commandReject(reason,message) {this.rejectedReason=reason;return {ok:false,reason,message};}
  get supportedUntilSeconds() {return this.segments.length?this.segments.at(-1).t0+this.config.maxPredictionDays*DAY:Infinity;}
  cancel(t=this.orbit.simTime||0) {
    if(!this.hasTrajectory)return {ok:true,status:'off'};
    if(!this.canSample(t))return this._commandReject('prediction-limit','Запрошенное время находится за горизонтом текущей траектории.');
    if(t<this.segments.at(-1).t0)return this._commandReject('historical-command','Нельзя отменить манёвр до последней записанной команды.');
    if(this.segments.at(-1).status==='cancelled')return {ok:true,status:'cancelled'};
    // A full command history must never prevent stopping thrust. One terminal coast slot is reserved.
    const base=this._snapshot(t,this._snapshotState),state=this._snapshotState.slice();state[10]=0;
    const pole=new THREE.Vector3(0,0,1).applyMatrix4(base.dateRotation).normalize().toArray();
    const previous=this._find(t);
    this.segments.push(this._segment(t,state,pole,0,null,'cancelled',null,previous?.gravity??null,previous?.sampling));
    this.rejectedReason=null;return {ok:true,status:'cancelled'};
  }
  _segment(t,state,pole,delta,target,status,estimate,gravity=null,sampling=null) {
    sampling??={sampleSeconds:this.config.sampleSeconds,integrationStepSeconds:this.config.integrationStepSeconds,pageSeconds:DAY};
    return {t0:t,seed:state,pole,delta,target,status,estimate,gravity,sampling,checkpoints:[state.slice()],pages:new Map()};
  }
  _find(t) {for(let i=this.segments.length-1;i>=0;i--)if(t>=this.segments[i].t0)return this.segments[i];return null;}
  canSample(t) {const segment=this._find(t);return Number.isFinite(t)&&(!segment||t<segment.t0+this.config.maxPredictionDays*DAY);}
  _sunPoint(slot) {
    let point=this._sunCache.get(slot);if(point)return point;
    const s=this._base(slot*21600,this._sunState).s;point=new Float64Array([s.x,s.y,s.z]);this._sunCache.set(slot,point);
    if(this._sunCache.size>256)this._sunCache.delete(this._sunCache.keys().next().value);return point;
  }
  _sunAt(t,out) {
    const slot=Math.floor(t/21600),a=this._sunPoint(slot),b=this._sunPoint(slot+1),u=t/21600-slot;
    out[0]=a[0]+(b[0]-a[0])*u;out[1]=a[1]+(b[1]-a[1])*u;out[2]=a[2]+(b[2]-a[2])*u;
    const length=Math.hypot(out[0],out[1],out[2]);out[0]/=length;out[1]/=length;out[2]/=length;
  }
  _sharedGravity(t,y,gravity) {
    this._gravityPosition.set(y[0],y[1],y[2]);const a=this._gravityAcceleration.set(NaN,NaN,NaN);
    gravity(this._gravityPosition,t,a);
    if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||!Number.isFinite(a.z))throw new RangeError('Shared ECI gravity must write finite km/s² acceleration');
    return a;
  }
  _derivative(t,y,out,segment) {
    const c=this.config,x=y[0],yy=y[1],z=y[2],vx=y[3],vy=y[4],vz=y[5],r2=x*x+yy*yy+z*z,r=Math.sqrt(r2),r3=r2*r;
    const pole=segment.pole,pz=x*pole[0]+yy*pole[1]+z*pole[2],q=5*pz*pz/r2;
    const j=1.5*(c.j2??J2)*MU*RE*RE/(r2*r2*r);
    let ax=-MU*x/r3+j*((q-1)*x-2*pz*pole[0]),ay=-MU*yy/r3+j*((q-1)*yy-2*pz*pole[1]),az=-MU*z/r3+j*((q-1)*z-2*pz*pole[2]);
    if(segment.gravity){const a=this._sharedGravity(t,y,segment.gravity);ax=a.x;ay=a.y;az=a.z;}
    this._sunAt(t,this._sun);const along=x*this._sun[0]+yy*this._sun[1]+z*this._sun[2];
    const illuminated=along>=0||r2-along*along>(RE+45)**2,solarW=illuminated?c.solarAvailableW:0;
    const batteryPower=Math.min(c.batteryDischargePowerW,Math.max(0,(y[7]-this.batteryReserveJ)/c.integrationStepSeconds));
    const availableW=Math.min(c.powerAllocationW,solarW+batteryPower);
    let force=0,controlRate=0;
    const remaining=Math.abs(segment.delta)-Math.abs(y[10]);
    if(segment.delta&&remaining>1e-8&&y[6]>c.dryMassKg+1e-7&&availableW>0){
      const hx=yy*vz-z*vy,hy=z*vx-x*vz,hz=x*vy-yy*vx,h=Math.hypot(hx,hy,hz);
      const nx=pole[1]*hz-pole[2]*hy,ny=pole[2]*hx-pole[0]*hz,nz=pole[0]*hy-pole[1]*hx,nn=Math.hypot(nx,ny,nz);
      if(nn>1e-9&&h>1e-9){
        const cosU=(nx*x+ny*yy+nz*z)/(nn*r);
        const maximum=Math.min(c.nominalThrustN,2*c.efficiency*availableW/this.exhaustVelocity,(y[6]-c.dryMassKg)*this.exhaustVelocity/c.integrationStepSeconds);
        force=maximum*cosU*Math.sign(segment.delta)*clamp(remaining/1e-5,0,1);
        const acceleration=force/y[6]*.001;ax+=acceleration*hx/h;ay+=acceleration*hy/h;az+=acceleration*hz/h;
        controlRate=r*cosU/h*acceleration;
      }
    }
    const thrust=Math.abs(force),power=thrust*this.exhaustVelocity/(2*c.efficiency);
    const surplus=solarW-power,charge=Math.min(c.batteryChargePowerW,Math.max(0,surplus)),discharge=Math.max(0,-surplus);
    out[0]=vx;out[1]=vy;out[2]=vz;out[3]=ax;out[4]=ay;out[5]=az;out[6]=-thrust/this.exhaustVelocity;
    out[7]=(y[7]>=this.batteryCapacityJ?0:charge)-discharge;out[8]=power;out[9]=thrust/y[6];out[10]=controlRate;
    this._forceN=thrust;this._powerW=power;this._availablePowerW=availableW;
  }
  _step(t,y,h,segment) {
    const a=this._a,b=this._b,c=this._c,d=this._d,tmp=this._tmp;
    this._derivative(t,y,a,segment);for(let i=0;i<N;i++)tmp[i]=y[i]+a[i]*h*.5;
    this._derivative(t+h*.5,tmp,b,segment);for(let i=0;i<N;i++)tmp[i]=y[i]+b[i]*h*.5;
    this._derivative(t+h*.5,tmp,c,segment);for(let i=0;i<N;i++)tmp[i]=y[i]+c[i]*h;
    this._derivative(t+h,tmp,d,segment);for(let i=0;i<N;i++)y[i]+=h*(a[i]+2*b[i]+2*c[i]+d[i])/6;
    y[6]=Math.max(this.config.dryMassKg,y[6]);y[7]=clamp(y[7],this.batteryReserveJ,this.batteryCapacityJ);
  }
  _buildPage(segment,day) {
    const c=this.config,s=segment.sampling,count=s.pageSeconds/s.sampleSeconds+1,data=new Float64Array(count*N),y=this._integrated;
    y.set(segment.checkpoints[day]);data.set(y);let t=segment.t0+day*s.pageSeconds;
    for(let row=1;row<count;row++){
      let remaining=s.sampleSeconds;
      while(remaining>1e-9){const h=Math.min(s.integrationStepSeconds,remaining);this._step(t,y,h,segment);t+=h;remaining-=h;}
      data.set(y,row*N);
    }
    if(!segment.checkpoints[day+1])segment.checkpoints[day+1]=y.slice();
    segment.pages.set(day,data);while(segment.pages.size>c.maxCachedDays*DAY/s.pageSeconds)segment.pages.delete(segment.pages.keys().next().value);
    return data;
  }
  _page(segment,day) {
    if(day*segment.sampling.pageSeconds>=this.config.maxPredictionDays*DAY)throw new RangeError('StationManeuver prediction exceeds its explicit ten-year horizon; the trajectory is not replaced by a snapped fallback.');
    let data=segment.pages.get(day);if(data)return data;
    for(let i=segment.checkpoints.length-1;i<day;i++)this._buildPage(segment,i);
    return this._buildPage(segment,day);
  }
  /** r/v and optional acceleration are derivatives of one Hermite interpolant.
   * Acceleration is one-sided at sample/command boundaries (C1, not globally C2). */
  sampleState(t,out,outAcceleration=null) {
    const segment=this._find(t);if(!segment)return false;
    const s=segment.sampling,elapsed=t-segment.t0,day=Math.floor(elapsed/s.pageSeconds),data=this._page(segment,day);
    const offset=(elapsed-day*s.pageSeconds)/s.sampleSeconds,row=Math.min(s.pageSeconds/s.sampleSeconds-1,Math.floor(offset)),u=offset-row,h=s.sampleSeconds;
    const a=row*N,b=(row+1)*N,u2=u*u,u3=u2*u;
    for(let k=0;k<3;k++){
      out[k]=(2*u3-3*u2+1)*data[a+k]+(u3-2*u2+u)*h*data[a+k+3]+(-2*u3+3*u2)*data[b+k]+(u3-u2)*h*data[b+k+3];
      out[k+3]=(6*u2-6*u)/h*data[a+k]+(3*u2-4*u+1)*data[a+k+3]+(-6*u2+6*u)/h*data[b+k]+(3*u2-2*u)*data[b+k+3];
      if(outAcceleration)outAcceleration.setComponent(k,(12*u-6)/(h*h)*data[a+k]+(6*u-4)/h*data[a+k+3]+(-12*u+6)/(h*h)*data[b+k]+(6*u-2)/h*data[b+k+3]);
    }
    for(let k=6;k<N;k++)out[k]=data[a+k]+(data[b+k]-data[a+k])*u;
    return true;
  }
  sample(t,outR,outV,outAcceleration=null) {
    if(!this.sampleState(t,this._reportState,outAcceleration))return false;
    outR.fromArray(this._reportState,0);outV.fromArray(this._reportState,3);return true;
  }
  /** Copy the ACTUAL numerical Hermite cell into caller-owned storage. No
   * trajectory is created, fitted or rewritten. Prediction may fill its normal
   * bounded cache. validUntilS clips the cell at a later recorded command or
   * explicit prediction horizon; it must not be crossed as one polynomial.
   * endpointsKm = [r0(3),v0(3),r1(3),v1(3)], km and km/s. */
  writePositionSpan(t,out) {
    if(!out||!(out.endpointsKm instanceof Float64Array)||out.endpointsKm.length!==12)throw new TypeError('Caller-owned twelve-component Hermite span required');
    out.status='invalid';out.reason='unsupported-time';out.t0S=out.t1S=out.validUntilS=out.segmentStartS=NaN;out.segmentIndex=-1;out.historyLength=this.segments.length;out.endpointsKm.fill(NaN);
    if(!Number.isFinite(t)||!this.canSample(t))return out;
    const segment=this._find(t);if(!segment){out.status='unavailable';out.reason='no-numerical-trajectory';return out;}
    let segmentIndex=-1;for(let i=this.segments.length-1;i>=0;i--)if(this.segments[i]===segment){segmentIndex=i;break;}
    const s=segment.sampling,elapsed=t-segment.t0,day=Math.floor(elapsed/s.pageSeconds),offset=(elapsed-day*s.pageSeconds)/s.sampleSeconds,row=Math.min(s.pageSeconds/s.sampleSeconds-1,Math.floor(offset)),t0=segment.t0+day*s.pageSeconds+row*s.sampleSeconds,t1=t0+s.sampleSeconds,next=this.segments[segmentIndex+1]?.t0??Infinity,until=Math.min(t1,next,segment.t0+this.config.maxPredictionDays*DAY);
    if(!(t>=t0&&t<until)){out.reason='unresolved-cell-domain';return out;}
    let data;try{data=this._page(segment,day);}catch{out.reason='source-page-failed';return out;}
    const a=row*N,b=(row+1)*N;for(let k=0;k<3;k++){out.endpointsKm[k]=data[a+k];out.endpointsKm[k+3]=data[a+k+3];out.endpointsKm[k+6]=data[b+k];out.endpointsKm[k+9]=data[b+k+3];}
    for(let k=0;k<12;k++)if(!Number.isFinite(out.endpointsKm[k])){out.endpointsKm.fill(NaN);out.reason='nonfinite-source-cell';return out;}
    out.t0S=t0;out.t1S=t1;out.validUntilS=until;out.segmentStartS=segment.t0;out.segmentIndex=segmentIndex;out.status='available';out.reason='actual-numerical-hermite-cell';return out;
  }
  info(t=this.orbit.simTime||0) {
    const segment=this._find(t),y=this._reportState;
    if(!segment){const s=this._base(t,this._seedState);this._pole.set(0,0,1).applyMatrix4(s.dateRotation).normalize();s.r.toArray(y);s.v.toArray(y,3);
      return {active:false,hasTrajectory:false,status:'off',targetInclinationDeg:null,currentInclinationDeg:this._inclination(y,this._pole.toArray())/D,
        estimatedRemainingSeconds:null,propellantKg:0,remainingPropellantKg:this.config.propellantCapacityKg,thrustN:0,powerW:0,progress:0,rejectedReason:this.rejectedReason,assumptions:this.assumptions,supportedUntilSeconds:Infinity};}
    this.sampleState(t,y);this._derivative(t,y,this._a,segment);
    const progress=segment.delta?clamp(Math.abs(y[10]/segment.delta),0,1):0,complete=segment.delta&&Math.abs(segment.delta)-Math.abs(y[10])<=1e-8;
    let status=segment.status==='cancelled'?'cancelled':complete?'completed':y[6]<=this.config.dryMassKg+1e-5?'propellant-exhausted':this._forceN>1e-5?'burning':segment.delta&&this._availablePowerW<1?'power-limited':'coasting';
    const active=!!segment.delta&&!complete&&status!=='propellant-exhausted';
    return {active,hasTrajectory:true,status,targetInclinationDeg:segment.target,currentInclinationDeg:this._inclination(y,segment.pole)/D,
      estimatedRemainingSeconds:active?segment.estimate.estimatedSeconds*(1-progress):complete?0:null,
      isEstimate:true,propellantKg:this.initialMass-y[6],remainingPropellantKg:y[6]-this.config.dryMassKg,
      thrustN:this._forceN,powerW:this._powerW,progress,rejectedReason:this.rejectedReason,assumptions:this.assumptions,
      energyUsedKWh:y[8]/3600000,batteryKWh:y[7]/3600000,totalDeltaVMps:y[9],appliedInclinationDeg:y[10]/D,
      predictionHorizonSeconds:this.config.maxPredictionDays*DAY,supportedUntilSeconds:segment.t0+this.config.maxPredictionDays*DAY};
  }
}
