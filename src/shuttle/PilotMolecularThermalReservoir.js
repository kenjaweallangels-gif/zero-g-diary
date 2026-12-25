import {PilotMolecularReservoir} from './PilotMolecularReservoir.js';
const R=8.31446261815324,NA=6.02214076e23,MASS=Object.freeze([.0319988,.0440095,.0280134]),SIZE=7;
const volumeOK=v=>Number.isFinite(v)&&v>=1e-6&&v<=1e4,areaOK=a=>Number.isFinite(a)&&a>=0&&a<=1e4;
const positive=v=>Number.isFinite(v)&&v>0;

/** Finite gas + finite wall energy, under an EXPLICIT single-temperature
 * Maxwellian moment closure. This is not a kinetic distribution solver.
 * A thin energy-neutral effusive aperture is required: the historical H1
 * transmission coefficient cannot describe a non-isothermal reflecting duct.
 * Wall energy accommodation, active wall area and heat capacity are supplied
 * assumptions, never inferred from a render material. Other walls are adiabatic.
 * No heaters/radiation/conduction, ordinary pressure or mechanical force authority.
 * Qwall=sum(incidentMolS_i*alpha_i*(Cv_i+R/2))*(Tw-Tg).
 * dUg=Qwall-P*dV-Eout; dUw=-Qwall. Internal heat cancels exactly in the ODE. */
export class PilotMolecularThermalReservoir{
 #owner=null;#time;#volume;#area;#initialN=new Float64Array(3);#collision=new Float64Array(9);#initialGasEnergy;#initialMass=0;
 // log(N_i/N_i0), log(T/T0), wall energy CHANGE, work and outgoing energy.
 // A wall-energy delta preserves tiny gas heat next to a large wall reservoir.
 #y=new Float64Array(SIZE);#trial=new Float64Array(SIZE);#full=new Float64Array(SIZE);#half=new Float64Array(SIZE);#mid=new Float64Array(SIZE);
 #k1=new Float64Array(SIZE);#k2=new Float64Array(SIZE);#k3=new Float64Array(SIZE);#k4=new Float64Array(SIZE);#temp=new Float64Array(SIZE);
 #cells=0;#attempts=0;#maxError=0;
 constructor({time,volumeM3,pressurePa,temperatureK,oxygenFraction,co2Fraction,heatCapacityMolJK,collisionDiameterM,characteristicLengthM,apertureAreaM2,wallAreaM2,wallTemperatureK,wallHeatCapacityJK,thermalAccommodation,closure,outletModel}={}){
  if(closure!=='maxwellian-moment'||outletModel!=='thin-effusive-aperture'||!areaOK(wallAreaM2)||!positive(wallTemperatureK)||wallTemperatureK>1e5||!positive(wallHeatCapacityJK)||wallHeatCapacityJK>1e12||thermalAccommodation?.length!==3)throw new RangeError('Explicit finite wall, accommodation, gas closure and thin aperture are required');
  const alpha=Array.from(thermalAccommodation);for(let i=0;i<3;i++)if(!Number.isFinite(alpha[i])||alpha[i]<0||alpha[i]>1)throw new RangeError('Energy accommodation must be explicit in [0,1]');
  // Share the already checked initial ideal-gas/species and hard-sphere contract;
  // the isothermal object is used only for construction, never for evolution.
  const initial=new PilotMolecularReservoir({time,volumeM3,pressurePa,temperatureK,oxygenFraction,co2Fraction,heatCapacityMolJK,collisionDiameterM,characteristicLengthM,transmissionAreaM2:apertureAreaM2,thermalModel:'prescribed-isothermal'}),s=initial.writeState({}),c=initial.config;
  if(!Number.isFinite(wallTemperatureK*wallHeatCapacityJK))throw new RangeError('Unrepresentable wall energy');
  this.#initialN.set([s.oxygenMol,s.co2Mol,s.inertMol]);this.#initialGasEnergy=s.internalEnergyJ;this.#initialMass=s.massKg;
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)this.#collision[3*i+j]=NA*Math.PI*((c.collisionDiameterM[i]+c.collisionDiameterM[j])/2)**2*Math.sqrt(1+MASS[i]/MASS[j]);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'molecular-finite-wall-vacuum',closure,outletModel,temperatureK,wallTemperatureK,wallHeatCapacityJK,wallAreaM2,thermalAccommodation:Object.freeze(alpha),heatCapacityMolJK:c.heatCapacityMolJK,collisionDiameterM:c.collisionDiameterM,characteristicLengthM,pressureAuthority:false,hardwareQualified:false}),enumerable:true});
  this.#time=time;this.#volume=volumeM3;this.#area=apertureAreaM2;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Thermal reservoir requires one aligned owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 #moles(y,i){return this.#initialN[i]*Math.exp(y[i]);}
 #minimumKn(y,v){let minimum=Infinity;for(let i=0;i<3;i++)if(this.#initialN[i]>0){let collisions=0;for(let j=0;j<3;j++)collisions+=this.#collision[3*i+j]*this.#moles(y,j);minimum=Math.min(minimum,v/collisions/this.config.characteristicLengthM);}return minimum;}
 #gasEnergy(y){let cv=0;for(let i=0;i<3;i++)cv+=this.#moles(y,i)*this.config.heatCapacityMolJK[i];return cv*this.config.temperatureK*Math.exp(y[3]);}
 // Derivatives with respect to normalized path fraction s, not wall-clock time.
 #rhs(y,s,dt,v0,v1,a0,a1,out){
  const c=this.config,T=c.temperatureK*Math.exp(y[3]),Tw=c.wallTemperatureK+y[4]/c.wallHeatCapacityJK,dv=v1-v0,v=(1-s)*v0+s*v1,area=(1-s)*a0+s*a1;
  if(!positive(T)||!positive(Tw)||!volumeOK(v)||!areaOK(area))return false;
  let total=0,capacity=0,q=0,power=0,conductance=0;
  for(let i=0;i<3;i++){
   const n=this.#moles(y,i);if(!Number.isFinite(n)||this.#initialN[i]>0&&!(n>0)||y[i]>1e-12)return false;
   const impact=n/v*Math.sqrt(R*T/(2*Math.PI*MASS[i])),flow=impact*area,fluxCv=c.heatCapacityMolJK[i]+R/2;
   total+=n;capacity+=n*c.heatCapacityMolJK[i];q+=flow;power+=fluxCv*T*flow;conductance+=impact*c.wallAreaM2*c.thermalAccommodation[i]*fluxCv;
   out[i]=n>0?-dt*area/v*Math.sqrt(R*T/(2*Math.PI*MASS[i])):0;
  }
  const heat=conductance*(Tw-T),work=total*R*T/v*dv;
  out[3]=capacity>0?(dt*(heat/T-R*q/2)-total*R*dv/v)/capacity:0;
  out[4]=-dt*heat;out[5]=work;out[6]=dt*power;
  for(let i=0;i<SIZE;i++)if(!Number.isFinite(out[i]))return false;return true;
 }
 #rk4(y,s,h,out,dt,v0,v1,a0,a1){
  if(!this.#rhs(y,s,dt,v0,v1,a0,a1,this.#k1))return false;
  for(let i=0;i<SIZE;i++)this.#temp[i]=y[i]+h*this.#k1[i]/2;
  if(!this.#rhs(this.#temp,s+h/2,dt,v0,v1,a0,a1,this.#k2))return false;
  for(let i=0;i<SIZE;i++)this.#temp[i]=y[i]+h*this.#k2[i]/2;
  if(!this.#rhs(this.#temp,s+h/2,dt,v0,v1,a0,a1,this.#k3))return false;
  for(let i=0;i<SIZE;i++)this.#temp[i]=y[i]+h*this.#k3[i];
  if(!this.#rhs(this.#temp,s+h,dt,v0,v1,a0,a1,this.#k4))return false;
  for(let i=0;i<SIZE;i++)out[i]=y[i]+h*(this.#k1[i]+2*this.#k2[i]+2*this.#k3[i]+this.#k4[i])/6;
  return this.#rhs(out,s+h,dt,v0,v1,a0,a1,this.#temp);
 }
 /** Atomic whole interval, linear prescribed volume/aperture area. Numerical
  * subdivisions never commit partial gas/wall time. The 4096-attempt budget is
  * a refusal boundary, not permission to clamp temperature or empty the gas. */
 advanceTo(owner,b){
  if(!owner||owner!==this.#owner||b?.model!=='molecular-finite-wall-vacuum'||b.fromTime!==this.#time||!Number.isFinite(b.throughTime)||b.throughTime<this.#time||b.fromVolumeM3!==this.#volume||b.fromApertureAreaM2!==this.#area||!volumeOK(b.volumeM3)||!areaOK(b.apertureAreaM2))throw new RangeError('Invalid thermal interval or owner');
  const dt=b.throughTime-this.#time,v0=this.#volume,v1=b.volumeM3,dv=v1-v0,a0=this.#area,a1=b.apertureAreaM2,da=a1-a0;
  if(!Number.isFinite(dt))throw new RangeError('Unrepresentable thermal duration');
  if(!dt){if(dv||da)throw new RangeError('Zero time cannot change the thermal boundary');return;}
  if(this.#minimumKn(this.#y,Math.min(v0,b.volumeM3))<10)throw new RangeError('Thermal interval fails whole-path hard-sphere Kn>=10 screen');
  this.#trial.set(this.#y);let cells=0,attempts=0,maxError=0;
  if(this.#initialGasEnergy>0){
   let s=0,h=1;const tol=1e-10;
   while(s<1){
    if(++attempts>4096||h<1e-14||s+h===s)throw new RangeError('Thermal integration budget/precision exceeded; subdivide the prescribed path');
    h=Math.min(h,1-s);
    const valid=this.#rk4(this.#trial,s,h,this.#full,dt,v0,v1,a0,a1)&&this.#rk4(this.#trial,s,h/2,this.#mid,dt,v0,v1,a0,a1)&&this.#rk4(this.#mid,s+h/2,h/2,this.#half,dt,v0,v1,a0,a1);
    if(!valid){h*=.5;continue;}
    let error=0;const energyScale=Math.max(this.#initialGasEnergy,this.#gasEnergy(this.#trial),Math.abs(this.#half[4]-this.#trial[4]),Math.abs(this.#half[5]-this.#trial[5]),Math.abs(this.#half[6]-this.#trial[6]));
    for(let i=0;i<SIZE;i++)error=Math.max(error,Math.abs(this.#half[i]-this.#full[i])/(15*(i<4?1:energyScale)));
    if(!Number.isFinite(error)){h*=.5;continue;}
    if(error>tol){h*=Math.max(.1,.8*(tol/error)**.2);continue;}
    this.#trial.set(this.#half);s+=h;cells++;maxError=Math.max(maxError,error);h*=error>0?Math.min(2,.9*(tol/error)**.2):2;
   }
  }
  const gasEnergy=this.#gasEnergy(this.#trial),residual=this.#initialGasEnergy-gasEnergy-this.#trial[4]-this.#trial[5]-this.#trial[6],scale=Math.max(this.#initialGasEnergy,gasEnergy,Math.abs(this.#trial[4]),Math.abs(this.#trial[5]),this.#trial[6],1e-300);
  for(let i=0;i<3;i++)if(this.#trial[i]>this.#y[i]||this.#initialN[i]>0&&!(this.#moles(this.#trial,i)>0))throw new RangeError('Thermal inventory positivity/monotonicity check failed');
  if(!Number.isFinite(residual)||Math.abs(residual)>2e-8*scale||this.#trial[6]<this.#y[6]||!(this.config.wallTemperatureK+this.#trial[4]/this.config.wallHeatCapacityJK>0))throw new RangeError('Thermal energy/temperature check failed');
  this.#y.set(this.#trial);this.#time=b.throughTime;this.#volume=b.volumeM3;this.#area=b.apertureAreaM2;this.#cells=cells;this.#attempts=attempts;this.#maxError=maxError;
 }
 writeState(out){
  const c=this.config,y=this.#y,T=c.temperatureK*Math.exp(y[3]),Tw=c.wallTemperatureK+y[4]/c.wallHeatCapacityJK;let total=0,mass=0,capacity=0,q=0,qMass=0,power=0,conductance=0;
  for(let i=0;i<3;i++){const n=this.#moles(y,i),impact=n/this.#volume*Math.sqrt(R*T/(2*Math.PI*MASS[i])),flow=impact*this.#area;total+=n;mass+=n*MASS[i];capacity+=n*c.heatCapacityMolJK[i];q+=flow;qMass+=flow*MASS[i];power+=flow*(c.heatCapacityMolJK[i]+R/2)*T;conductance+=impact*c.wallAreaM2*c.thermalAccommodation[i]*(c.heatCapacityMolJK[i]+R/2);}
  const energy=capacity*T;
  out.time=this.#time;out.model=c.model;out.pressureAuthority=false;out.hardwareQualified=false;out.closure=c.closure;out.outletModel=c.outletModel;out.volumeM3=this.#volume;out.apertureAreaM2=this.#area;
  out.temperatureK=total>0?T:NaN;out.wallTemperatureK=Tw;out.wallHeatCapacityJK=c.wallHeatCapacityJK;out.wallEnergyChangeJ=y[4];out.wallEnergyJ=c.wallTemperatureK*c.wallHeatCapacityJK+y[4];out.gasHeatFromWallJ=-y[4];out.gasHeatFromWallW=conductance*(Tw-T);out.gasWallConductanceWK=conductance;out.gasHeatCapacityJK=capacity;
  out.moles=total;out.massKg=mass;out.initialMassKg=this.#initialMass;out.ejectedMassKg=this.#initialMass-mass;out.pressurePa=total*R*T/this.#volume;
  out.oxygenMol=this.#moles(y,0);out.co2Mol=this.#moles(y,1);out.inertMol=this.#moles(y,2);out.oxygenKg=out.oxygenMol*MASS[0];out.co2Kg=out.co2Mol*MASS[1];out.inertKg=out.inertMol*MASS[2];out.oxygenFraction=total>0?out.oxygenMol/total:NaN;out.co2Fraction=total>0?out.co2Mol/total:NaN;out.inertFraction=total>0?out.inertMol/total:NaN;
  out.ejectedOxygenKg=(this.#initialN[0]-out.oxygenMol)*MASS[0];out.ejectedCo2Kg=(this.#initialN[1]-out.co2Mol)*MASS[1];out.ejectedInertKg=(this.#initialN[2]-out.inertMol)*MASS[2];out.outflowMolS=q;out.outflowKgS=qMass;out.outflowPowerW=power;
  out.initialGasEnergyJ=this.#initialGasEnergy;out.gasEnergyJ=energy;out.boundaryWorkJ=y[5];out.outflowEnergyJ=y[6];out.energyResidualJ=this.#initialGasEnergy-energy-y[4]-y[5]-y[6];out.minimumKnudsenNumber=this.#minimumKn(y,this.#volume);out.integrationCells=this.#cells;out.integrationAttempts=this.#attempts;out.maximumEstimatedRelativeError=this.#maxError;return out;
 }
}
