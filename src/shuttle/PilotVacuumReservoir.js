const R=8.31446261815324,MO2=.0319988,MCO2=.0440095,MN2=.0280134;
// Gauss-Legendre nodes/weights on [0,1], allocated once, never in an update.
const X=Object.freeze([.019855071751231884,.10166676129318664,.2372337950418355,.4082826787521751,.5917173212478248,.7627662049581645,.8983332387068134,.9801449282487681]);
const W=Object.freeze([.05061426814518813,.11119051722668724,.15685332293894365,.18134189168918088,.18134189168918088,.15685332293894365,.11119051722668724,.05061426814518813]);
const volumeOK=v=>Number.isFinite(v)&&v>=1e-6&&v<=1e4;
const areaOK=a=>Number.isFinite(a)&&a>=0&&a<=1e4;
// Dimensionless exposure integral for a linear volume and effective-area path.
function exposure(u,h,k,v,dv,area,da,a){
 let sum=0;for(let j=0;j<8;j++){const s=u*X[j],vs=v+dv*s;sum+=W[j]*(area+da*s)/vs*(vs/v)**(-a);}return u*h*k*sum;
}

/** Finite, well-mixed calorically perfect gas with an ideal sonic vacuum outlet.
 * Required effective area means Cd*A, supplied explicitly by the caller. No
 * geometric curtain, seal or hydraulic resistance is inferred here. This is a
 * diagnostic kernel, NOT the ordinary H1 pressure provider.
 * NASA Glenn mass-flow choking; MIT control-volume first law (links in ARCH).
 * dN/dt=-q, dU/dt=-P*dV/dt-Cp*T*q, U=N*Cv*T, P=NRT/V.
 * No heat/inflow/crew, chemistry, effusion, spatial gradients or jet/body recoil.
 * Fixed gamma/composition and continuum/quasi-steady nozzle flow are assumptions,
 * not validity certificates for H1 or a deeply evacuated/cooled real gas. */
export class PilotVacuumReservoir{
 #owner=null;#time;#volume;#area;#moles;#temperature;#initialMoles;#initialEnergy;
 #work=0;#outEnergy=0;#lastResidual=0;#maxResidual=0;#substeps=0;
 constructor({time,volumeM3,pressurePa,temperatureK,oxygenFraction,co2Fraction,gamma,effectiveAreaM2}={}){
  if(!Number.isFinite(time)||!volumeOK(volumeM3)||!areaOK(effectiveAreaM2)||!Number.isFinite(pressurePa)||pressurePa<0||pressurePa>1e9||!Number.isFinite(temperatureK)||temperatureK<=0||temperatureK>1e5||!Number.isFinite(oxygenFraction)||!Number.isFinite(co2Fraction)||oxygenFraction<0||co2Fraction<0||oxygenFraction+co2Fraction>1||!Number.isFinite(gamma)||gamma<=1||gamma>5/3)throw new RangeError('Explicit finite gas and ideal-outlet initial conditions are required');
  const inertFraction=1-(oxygenFraction+co2Fraction),molarMassKg=oxygenFraction*MO2+co2Fraction*MCO2+inertFraction*MN2,cv=R/(gamma-1),critical=Math.exp(-(gamma+1)/(2*(gamma-1))*Math.log1p((gamma-1)/2));
  const moles=pressurePa*volumeM3/(R*temperatureK),energy=moles*cv*temperatureK;
  if(!Number.isFinite(cv)||!(critical>0)||!Number.isFinite(moles)||!Number.isFinite(energy))throw new RangeError('Unrepresentable caloric model');
  Object.defineProperty(this,'config',{value:Object.freeze({gamma,oxygenFraction,co2Fraction,inertFraction,molarMassKg,cv,cp:gamma*cv,critical,model:'ideal-sonic-vacuum',pressureAuthority:false}),enumerable:true});
  this.#time=time;this.#volume=volumeM3;this.#area=effectiveAreaM2;this.#temperature=temperatureK;this.#initialMoles=this.#moles=moles;this.#initialEnergy=energy;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Reservoir requires one aligned owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 /** Entire prescribed interval must be supplied, including its starting state.
  * V and Cd*A interpolate linearly. Zero-time reads cannot change geometry.
  * Compute into locals, then commit atomically: even a numerical refusal leaves
  * time, species and every energy ledger at the previous accepted endpoint. */
 advanceTo(owner,b){
  if(!owner||owner!==this.#owner||b?.model!=='ideal-sonic-vacuum'||b.fromTime!==this.#time||!Number.isFinite(b.throughTime)||b.throughTime<this.#time||b.fromVolumeM3!==this.#volume||b.fromEffectiveAreaM2!==this.#area||!volumeOK(b.volumeM3)||!areaOK(b.effectiveAreaM2))throw new RangeError('Invalid reservoir interval or owner');
  const dt=b.throughTime-this.#time,v0=this.#volume,v1=b.volumeM3,area0=this.#area,area1=b.effectiveAreaM2;
  if(!Number.isFinite(dt))throw new RangeError('Unrepresentable reservoir duration');
  if(!dt){if(v1!==v0||area1!==area0)throw new RangeError('Zero time cannot change the reservoir boundary');return;}
  const c=this.config,g=c.gamma,a=(g-1)/2,n0=this.#moles,t0=this.#temperature,u0=n0*c.cv*t0;
  let n=n0,t=t0,work=0,outEnergy=0,count=0;
  if(n0>0){
   const k0=Math.sqrt(g*R*t0/c.molarMassKg)*c.critical;
   if(v1===v0){
    // Exact blowdown with a linear area ramp; outgoing enthalpy integral is U0-U1.
    const e=k0*dt*(area0+area1)/(2*v0),logRatio=-Math.log1p(a*e)/a;
    n=n0*Math.exp(logRatio);t=t0*Math.exp((g-1)*logRatio);outEnergy=-u0*Math.expm1(g*logRatio);count=1;
   }else if(area0===0&&area1===0){
    // Closed adiabatic compression/expansion: integral(P dV) = U0-U1.
    const logTemperatureRatio=(g-1)*Math.log(v0/v1);t=t0*Math.exp(logTemperatureRatio);work=-u0*Math.expm1(logTemperatureRatio);count=1;
   }else{
    // Bound variation of V and log(N) per numerical cell. The temperature bound
    // allows compression but no invented heat. Oversized work is refused whole.
    const minV=Math.min(v0,v1),maxT=t0*(v0/minV)**(g-1),rateBound=Math.sqrt(g*R*maxT/c.molarMassKg)*c.critical*Math.max(area0,area1)/minV;
    count=Math.max(1,Math.ceil(Math.abs(v1-v0)/minV/.04),Math.ceil(rateBound*dt/.04));
    if(count>4096)throw new RangeError('Reservoir interval exceeds integration budget; subdivide the prescribed path');
    const h=dt/count;let wc=0,ec=0;
    for(let i=0;i<count;i++){
     const v=v0+(v1-v0)*(i/count),endV=v0+(v1-v0)*((i+1)/count),dv=endV-v,area=area0+(area1-area0)*(i/count),da=(area1-area0)/count,k=Math.sqrt(g*R*t/c.molarMassKg)*c.critical;
     let dw=0,de=0;
     for(let j=0;j<8;j++){
      const s=X[j],vs=v+dv*s,ratio=Math.exp(-Math.log1p(a*exposure(s,h,k,v,dv,area,da,a))/a),ns=n*ratio,ts=t*(ratio*v/vs)**(g-1),p=ns*R*ts/vs,q=ns/vs*Math.sqrt(g*R*ts/c.molarMassKg)*c.critical*(area+da*s);
      dw+=W[j]*p*dv;de+=W[j]*c.cp*ts*q*h;
     }
     const ratio=Math.exp(-Math.log1p(a*exposure(1,h,k,v,dv,area,da,a))/a);
     n*=ratio;t*= (ratio*v/endV)**(g-1);
     const wy=dw-wc,wn=work+wy;wc=(wn-work)-wy;work=wn;const ey=de-ec,en=outEnergy+ey;ec=(en-outEnergy)-ey;outEnergy=en;
    }
   }
  }
  const energy=n*c.cv*t,residual=u0-energy-work-outEnergy,nextWork=this.#work+work,nextOut=this.#outEnergy+outEnergy,scale=Math.max(1,u0,energy,Math.abs(work),outEnergy);
  if(!Number.isFinite(energy)||!Number.isFinite(nextWork)||!Number.isFinite(nextOut)||!Number.isFinite(residual)||n<0||n>n0||n0>0&&(!(n>0)||!(t>0))||outEnergy<0||Math.abs(residual)>2e-10*scale)throw new RangeError('Reservoir numerical/energy check failed');
  this.#time=b.throughTime;this.#volume=v1;this.#area=area1;this.#moles=n;this.#temperature=t;this.#work=nextWork;this.#outEnergy=nextOut;this.#lastResidual=residual;this.#maxResidual=Math.max(this.#maxResidual,Math.abs(residual));this.#substeps=count;
 }
 writeState(out){
  const c=this.config,n=this.#moles,ejected=this.#initialMoles-n,u=n*c.cv*this.#temperature,q=n>0?n/this.#volume*Math.sqrt(c.gamma*R*this.#temperature/c.molarMassKg)*c.critical*this.#area:0;
  out.time=this.#time;out.model=c.model;out.pressureAuthority=false;out.volumeM3=this.#volume;out.effectiveAreaM2=this.#area;out.temperatureK=n>0?this.#temperature:NaN;out.pressurePa=n*R*this.#temperature/this.#volume;out.moles=n;out.massKg=n*c.molarMassKg;out.oxygenKg=n*c.oxygenFraction*MO2;out.co2Kg=n*c.co2Fraction*MCO2;out.inertKg=n*c.inertFraction*MN2;
  out.initialMassKg=this.#initialMoles*c.molarMassKg;out.initialEnergyJ=this.#initialEnergy;out.ejectedMassKg=ejected*c.molarMassKg;out.ejectedOxygenKg=ejected*c.oxygenFraction*MO2;out.ejectedCo2Kg=ejected*c.co2Fraction*MCO2;out.ejectedInertKg=ejected*c.inertFraction*MN2;out.outflowMolS=q;out.outflowKgS=q*c.molarMassKg;out.outflowPowerW=c.cp*this.#temperature*q;out.internalEnergyJ=u;out.boundaryWorkJ=this.#work;out.outflowEnergyJ=this.#outEnergy;out.energyResidualJ=this.#initialEnergy-u-this.#work-this.#outEnergy;out.lastStepEnergyResidualJ=this.#lastResidual;out.maximumStepEnergyResidualJ=this.#maxResidual;out.integrationCells=this.#substeps;return out;
 }
}
