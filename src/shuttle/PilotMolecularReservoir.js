const R=8.31446261815324,NA=6.02214076e23;
const MASS=Object.freeze([.0319988,.0440095,.0280134]); // O2, CO2, N2 proxy for inert gas.
const X=Object.freeze([.019855071751231884,.10166676129318664,.2372337950418355,.4082826787521751,.5917173212478248,.7627662049581645,.8983332387068134,.9801449282487681]);
const W=Object.freeze([.05061426814518813,.11119051722668724,.15685332293894365,.18134189168918088,.18134189168918088,.15685332293894365,.11119051722668724,.05061426814518813]);
const volumeOK=v=>Number.isFinite(v)&&v>=1e-6&&v<=1e4;
const areaOK=a=>Number.isFinite(a)&&a>=0&&a<=1e4;
const positive=v=>Number.isFinite(v)&&v>0;
function exposure(u,h,v,dv,area,da){let sum=0;for(let j=0;j<8;j++){const s=u*X[j];sum+=W[j]*(area+da*s)/(v+dv*s);}return u*h*sum;}

/** Conditional A*tau, NOT a sonic Cd*A or a physical seal certificate.
 * A censored experiment (including JSON null for NaN) cannot supply a point law. */
export function molecularTransmissionArea(t){
 if(t?.model!=='collisionless-molecular-transmission'||!positive(t.inletAreaM2)||!Number.isSafeInteger(t.samples)||t.samples<=0||!Number.isSafeInteger(t.escaped)||t.escaped<0||!Number.isSafeInteger(t.returned)||t.returned<0||t.unresolved!==0||t.escaped+t.returned!==t.samples||!Number.isFinite(t.transmission)||t.transmission<0||t.transmission>1||Math.abs(t.transmission-t.escaped/t.samples)>1e-14||!areaOK(t.inletAreaM2*t.transmission))throw new RangeError('Resolved molecular transmission with explicit inlet area is required');
 return t.inletAreaM2*t.transmission;
}

/** Finite Maxwellian O2/CO2/N2 reservoir, prescribed constant temperature,
 * quasi-static volume and speed-independent transmission to perfect vacuum.
 * All walls are assumed at the reservoir temperature. Rethermalization and
 * heat supply are ASSUMED boundary conditions, not simulated hardware.
 * q_i=N_i*A*tau/V*sqrt(RT/(2*pi*M_i)); effusive energy=(Cv_i+R/2)*T per mole.
 * Q_required=W+RT/2*sum(N_i lost), W=integral(P dV). No supplied-heat claim.
 * Explicit hard-sphere mixture screen is necessary, not a spatial certificate.
 * Standalone diagnostic: no ordinary pressure/force/thermal authority. */
export class PilotMolecularReservoir{
 #owner=null;#time;#volume;#area;#n=new Float64Array(3);#initial=new Float64Array(3);#trial=new Float64Array(3);
 #speed=new Float64Array(3);#collision=new Float64Array(9);#initialEnergy=0;
 #work=0;#outEnergy=0;#requiredHeat=0;#lastResidual=0;#maxResidual=0;#cells=0;
 constructor({time,volumeM3,pressurePa,temperatureK,oxygenFraction,co2Fraction,heatCapacityMolJK,collisionDiameterM,characteristicLengthM,transmissionAreaM2,thermalModel}={}){
  if(!Number.isFinite(time)||!volumeOK(volumeM3)||!areaOK(transmissionAreaM2)||!Number.isFinite(pressurePa)||pressurePa<0||pressurePa>1e9||!positive(temperatureK)||temperatureK>1e5||!Number.isFinite(oxygenFraction)||!Number.isFinite(co2Fraction)||oxygenFraction<0||co2Fraction<0||oxygenFraction+co2Fraction>1||!positive(characteristicLengthM)||characteristicLengthM<1e-9||characteristicLengthM>1e6||thermalModel!=='prescribed-isothermal'||heatCapacityMolJK?.length!==3||collisionDiameterM?.length!==3)throw new RangeError('Explicit molecular gas, thermal boundary and collision model are required');
  const cv=Array.from(heatCapacityMolJK),diameters=Array.from(collisionDiameterM),fractions=[oxygenFraction,co2Fraction,1-(oxygenFraction+co2Fraction)],moles=pressurePa*volumeM3/(R*temperatureK);
  for(let i=0;i<3;i++){
   if(!Number.isFinite(cv[i])||cv[i]<1.5*R||cv[i]>1e5||!Number.isFinite(diameters[i])||diameters[i]<1e-12||diameters[i]>1e-7)throw new RangeError('Explicit finite species heat capacities and hard-sphere diameters are required');
   this.#n[i]=this.#initial[i]=moles*fractions[i];this.#speed[i]=Math.sqrt(R*temperatureK/(2*Math.PI*MASS[i]));
   if(!Number.isFinite(this.#n[i])||pressurePa>0&&fractions[i]>0&&!(this.#n[i]>0)||!positive(this.#speed[i]))throw new RangeError('Unrepresentable species inventory');
   this.#initialEnergy+=this.#n[i]*cv[i]*temperatureK;
  }
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)this.#collision[3*i+j]=NA*Math.PI*((diameters[i]+diameters[j])/2)**2*Math.sqrt(1+MASS[i]/MASS[j]);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'molecular-isothermal-vacuum',thermalModel,temperatureK,characteristicLengthM,heatCapacityMolJK:Object.freeze(cv),collisionDiameterM:Object.freeze(diameters),pressureAuthority:false,thermalSupplyModelled:false}),enumerable:true});
  if(!Number.isFinite(this.#initialEnergy)||this.#minimumKn(this.#n,volumeM3)<10)throw new RangeError('Molecular reservoir fails hard-sphere Kn>=10 screen');
  this.#time=time;this.#volume=volumeM3;this.#area=transmissionAreaM2;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Molecular reservoir requires one aligned owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 #lambda(i,n,v){let collisions=0;for(let j=0;j<3;j++)collisions+=this.#collision[3*i+j]*n[j];return collisions>0?v/collisions:Infinity;}
 #minimumKn(n,v){let minimum=Infinity;for(let i=0;i<3;i++)if(n[i]>0)minimum=Math.min(minimum,this.#lambda(i,n,v)/this.config.characteristicLengthM);return minimum;}
 /** Caller declares the entire linear V and A*tau path. Preallocated trial state
  * commits only after every check; refused intervals retain all accepted ledgers.
  * Initial species and minimum path volume bound the density for the whole path. */
 advanceTo(owner,b){
  if(!owner||owner!==this.#owner||b?.model!=='molecular-isothermal-vacuum'||b.fromTime!==this.#time||!Number.isFinite(b.throughTime)||b.throughTime<this.#time||b.fromVolumeM3!==this.#volume||b.fromTransmissionAreaM2!==this.#area||!volumeOK(b.volumeM3)||!areaOK(b.transmissionAreaM2))throw new RangeError('Invalid molecular interval or owner');
  const dt=b.throughTime-this.#time,v0=this.#volume,v1=b.volumeM3,a0=this.#area,a1=b.transmissionAreaM2;
  if(!Number.isFinite(dt))throw new RangeError('Unrepresentable molecular duration');
  if(!dt){if(v1!==v0||a1!==a0)throw new RangeError('Zero time cannot change the molecular boundary');return;}
  if(this.#minimumKn(this.#n,Math.min(v0,v1))<10)throw new RangeError('Molecular interval fails whole-path hard-sphere Kn>=10 screen');
  const c=this.config,T=c.temperatureK;let n0=0,u0=0,work=0,lost=0,outEnergy=0,cells=0;
  for(let i=0;i<3;i++){this.#trial[i]=this.#n[i];n0+=this.#n[i];u0+=this.#n[i]*c.heatCapacityMolJK[i]*T;}
  if(n0>0){
   if(v0===v1||a0===0&&a1===0){
    const e=dt*((a0+a1)/(2*v0));
    for(let i=0;i<3;i++)if(this.#trial[i]>0){const exponent=-this.#speed[i]*e,dn=-this.#trial[i]*Math.expm1(exponent);this.#trial[i]*=Math.exp(exponent);lost+=dn;outEnergy+=dn*(c.heatCapacityMolJK[i]+R/2)*T;}
    work=v0===v1?0:n0*R*T*Math.log(v1/v0);cells=1;
   }else{
    const minV=Math.min(v0,v1),speed=Math.max(this.#speed[0],this.#speed[1],this.#speed[2]);
    cells=Math.max(1,Math.ceil(Math.abs(v1-v0)/minV/.04),Math.ceil(speed*Math.max(a0,a1)/minV*dt/.04));
    if(cells>4096)throw new RangeError('Molecular interval exceeds integration budget; subdivide the prescribed path');
    const h=dt/cells;let wc=0;
    for(let cell=0;cell<cells;cell++){
     const v=v0+(v1-v0)*(cell/cells),dv=v0+(v1-v0)*((cell+1)/cells)-v,area=a0+(a1-a0)*(cell/cells),da=(a1-a0)/cells;let dw=0;
     for(let j=0;j<8;j++){
      const s=X[j],e=exposure(s,h,v,dv,area,da);let ns=0;
      for(let i=0;i<3;i++)ns+=this.#trial[i]*Math.exp(-this.#speed[i]*e);
      dw+=W[j]*ns*R*T/(v+dv*s)*dv;
     }
     const e=exposure(1,h,v,dv,area,da);
     for(let i=0;i<3;i++)if(this.#trial[i]>0){const exponent=-this.#speed[i]*e,dn=-this.#trial[i]*Math.expm1(exponent);this.#trial[i]*=Math.exp(exponent);lost+=dn;outEnergy+=dn*(c.heatCapacityMolJK[i]+R/2)*T;}
     const wy=dw-wc,wn=work+wy;wc=(wn-work)-wy;work=wn;
    }
   }
  }
  let energy=0;for(let i=0;i<3;i++){
   if(!Number.isFinite(this.#trial[i])||this.#trial[i]<0||this.#trial[i]>this.#n[i]||this.#n[i]>0&&!(this.#trial[i]>0))throw new RangeError('Molecular species overflow/underflow; interval refused');
   energy+=this.#trial[i]*c.heatCapacityMolJK[i]*T;
  }
  const heat=work+R*T/2*lost,residual=u0+heat-energy-work-outEnergy,nextWork=this.#work+work,nextOut=this.#outEnergy+outEnergy,nextHeat=this.#requiredHeat+heat,scale=Math.max(1e-300,u0,energy,Math.abs(work),outEnergy,Math.abs(heat));
  if(!Number.isFinite(energy)||!Number.isFinite(nextWork)||!Number.isFinite(nextOut)||!Number.isFinite(nextHeat)||!Number.isFinite(residual)||outEnergy<0||Math.abs(residual)>2e-10*scale)throw new RangeError('Molecular energy check failed');
  this.#n.set(this.#trial);this.#time=b.throughTime;this.#volume=v1;this.#area=a1;this.#work=nextWork;this.#outEnergy=nextOut;this.#requiredHeat=nextHeat;this.#lastResidual=residual;this.#maxResidual=Math.max(this.#maxResidual,Math.abs(residual));this.#cells=cells;
 }
 writeState(out){
  const c=this.config,T=c.temperatureK,n=this.#n,v=this.#volume;let total=0,mass=0,energy=0,ejectedMass=0,q=0,qMass=0,power=0;
  for(let i=0;i<3;i++){const qi=n[i]*this.#speed[i]*this.#area/v;total+=n[i];mass+=n[i]*MASS[i];energy+=n[i]*c.heatCapacityMolJK[i]*T;ejectedMass+=(this.#initial[i]-n[i])*MASS[i];q+=qi;qMass+=qi*MASS[i];power+=qi*(c.heatCapacityMolJK[i]+R/2)*T;}
  out.time=this.#time;out.model=c.model;out.pressureAuthority=false;out.thermalSupplyModelled=false;out.thermalModel=c.thermalModel;out.prescribedTemperatureK=T;out.temperatureK=total>0?T:NaN;out.volumeM3=v;out.transmissionAreaM2=this.#area;out.moles=total;out.massKg=mass;out.pressurePa=total*R*T/v;
  out.oxygenMol=n[0];out.co2Mol=n[1];out.inertMol=n[2];out.oxygenKg=n[0]*MASS[0];out.co2Kg=n[1]*MASS[1];out.inertKg=n[2]*MASS[2];out.oxygenFraction=total>0?n[0]/total:NaN;out.co2Fraction=total>0?n[1]/total:NaN;out.inertFraction=total>0?n[2]/total:NaN;
  out.ejectedOxygenKg=(this.#initial[0]-n[0])*MASS[0];out.ejectedCo2Kg=(this.#initial[1]-n[1])*MASS[1];out.ejectedInertKg=(this.#initial[2]-n[2])*MASS[2];out.ejectedMassKg=ejectedMass;out.outflowMolS=q;out.outflowKgS=qMass;out.outflowPowerW=power;
  out.oxygenMeanFreePathM=this.#lambda(0,n,v);out.co2MeanFreePathM=this.#lambda(1,n,v);out.inertMeanFreePathM=this.#lambda(2,n,v);out.minimumKnudsenNumber=this.#minimumKn(n,v);
  out.initialEnergyJ=this.#initialEnergy;out.internalEnergyJ=energy;out.boundaryWorkJ=this.#work;out.outflowEnergyJ=this.#outEnergy;out.requiredHeatJ=this.#requiredHeat;out.energyResidualJ=this.#initialEnergy+this.#requiredHeat-energy-this.#work-this.#outEnergy;out.lastStepEnergyResidualJ=this.#lastResidual;out.maximumStepEnergyResidualJ=this.#maxResidual;out.integrationCells=this.#cells;return out;
 }
}
