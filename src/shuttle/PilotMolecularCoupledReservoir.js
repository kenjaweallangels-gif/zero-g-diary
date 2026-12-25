import {PilotMolecularExchangeRates} from './PilotMolecularExchangeRates.js';
import {pilotThermalMaterial,pilotSpecificHeat,pilotSpecificHeatIntegral} from './PilotThermalMaterials.js';
const R=8.31446261815324,MASS=Object.freeze([.0319988,.0440095,.0280134]);
const OUTPUT_ARRAYS=Object.freeze(['moles','ejectedMoles','wallTemperatureK','wallEnergyChangeJ']);

/** Accepted finite gas/material-wall evolution under a frozen path response.
 * Geometry, volume, scattering and prescribed-node temperatures remain fixed.
 * The caller still assumes a stationary path and common-Maxwellian closure.
 * State: log species ratios, log gas-temperature ratio, signed wall ENERGY
 * CHANGES and outgoing energy. Tiny wall heat is never recovered by subtracting
 * two huge absolute energies. Material temperature is an enthalpy inversion;
 * the prior moment-rate equations supply all derivatives. No pressure authority,
 * moving-boundary work, conduction, radiation or mechanical reaction. */
export class PilotMolecularCoupledReservoir{
 #rates;#ratesOut;#input;#owner=null;#time;#initialN;#initialT;#initialWallT;#initialGasEnergy=0;#initialMass=0;#size;#outIndex;
 #lowHeat;#highHeat;#referenceC;#minimumT;#maximumT;
 #y;#trial;#full;#half;#mid;#k1;#k2;#k3;#k4;#temp;
 #cells=0;#attempts=0;#maxError=0;
 constructor({time,moles,gasTemperatureK,volumeM3,wallTemperatureK,...rateOptions}={}){
  if(!Number.isFinite(time)||moles?.length!==3||!Number.isFinite(gasTemperatureK)||gasTemperatureK<=0||!wallTemperatureK)throw new RangeError('Explicit initial coupled state is required');
  this.#rates=new PilotMolecularExchangeRates(rateOptions);const c=this.#rates.config,n=c.walls.length;
  if(wallTemperatureK.length!==n)throw new RangeError('Every wall needs an initial temperature');
  for(let i=0;i<3;i++)if(!Number.isFinite(moles[i])||moles[i]<0)throw new RangeError('Explicit finite nonnegative species amounts are required');
  for(let j=0;j<n;j++)if(!Number.isFinite(wallTemperatureK[j]))throw new RangeError('Explicit numeric wall temperatures are required');
  this.#initialN=Float64Array.from(moles);this.#initialWallT=Float64Array.from(wallTemperatureK);this.#initialT=gasTemperatureK;this.#time=time;
  this.#input={moles:new Float64Array(3),gasTemperatureK,volumeM3,wallTemperatureK:new Float64Array(n)};this.#input.moles.set(this.#initialN);this.#input.wallTemperatureK.set(this.#initialWallT);this.#ratesOut=this.#rates.createOutput();this.#rates.writeRates(this.#input,this.#ratesOut);
  this.#lowHeat=new Float64Array(n);this.#highHeat=new Float64Array(n);this.#referenceC=new Float64Array(n);this.#minimumT=new Float64Array(n);this.#maximumT=new Float64Array(n);
  let initialCapacity=0;for(let i=0;i<3;i++){initialCapacity+=this.#initialN[i]*c.heatCapacityMolJK[i];this.#initialMass+=this.#initialN[i]*MASS[i];}this.#initialGasEnergy=initialCapacity*gasTemperatureK;
  if(!Number.isFinite(this.#initialGasEnergy)||!Number.isFinite(this.#initialMass))throw new RangeError('Unrepresentable initial gas energy or mass');
  for(let j=0;j<n;j++){const w=c.walls[j];if(w.mode==='finite-material'){const m=pilotThermalMaterial(w.materialId),t=this.#initialWallT[j];this.#minimumT[j]=m.minimumTemperatureK;this.#maximumT[j]=m.maximumTemperatureK;this.#referenceC[j]=w.massKg*pilotSpecificHeat(w.materialId,t);this.#lowHeat[j]=w.massKg*pilotSpecificHeatIntegral(w.materialId,t,m.minimumTemperatureK);this.#highHeat[j]=w.massKg*pilotSpecificHeatIntegral(w.materialId,t,m.maximumTemperatureK);if(!Number.isFinite(this.#lowHeat[j])||!Number.isFinite(this.#highHeat[j])||!(this.#referenceC[j]>0))throw new RangeError('Unrepresentable material energy range');}}
  this.#outIndex=4+n;this.#size=this.#outIndex+1;
  this.#y=new Float64Array(this.#size);this.#trial=new Float64Array(this.#size);this.#full=new Float64Array(this.#size);this.#half=new Float64Array(this.#size);this.#mid=new Float64Array(this.#size);this.#k1=new Float64Array(this.#size);this.#k2=new Float64Array(this.#size);this.#k3=new Float64Array(this.#size);this.#k4=new Float64Array(this.#size);this.#temp=new Float64Array(this.#size);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'molecular-coupled-stationary',volumeM3,gasTemperatureK,wallTemperatureK:Object.freeze(Array.from(this.#initialWallT)),rateConfig:c,relativeTolerance:1e-10,maximumAttempts:4096,pressureAuthority:false,hardwareQualified:false}),enumerable:true});
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Coupled reservoir requires one aligned owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 #wallTemperature(j,heat){
  const w=this.#rates.config.walls[j],reference=this.#initialWallT[j];if(w.mode==='prescribed-temperature')return reference;
  if(!Number.isFinite(heat)||heat<this.#lowHeat[j]||heat>this.#highHeat[j])throw new RangeError('Coupled wall leaves its material data range');
  if(heat===0)return reference;if(heat===this.#lowHeat[j])return this.#minimumT[j];if(heat===this.#highHeat[j])return this.#maximumT[j];
  let lo=this.#minimumT[j],hi=this.#maximumT[j],t=Math.max(lo,Math.min(hi,reference+heat/this.#referenceC[j]));
  // The delta ledger remains authoritative even below one representable kelvin
  // increment. The stopping bound accounts for temperature quantization only;
  // no heat is discarded or replaced by a rounded temperature-derived value.
  for(let k=0;k<48;k++){
   const actual=w.massKg*pilotSpecificHeatIntegral(w.materialId,reference,t),capacity=w.massKg*pilotSpecificHeat(w.materialId,t),error=actual-heat,bound=Math.max(Math.abs(heat)*1e-12,8*Number.EPSILON*Math.max(reference,t)*capacity);
   if(Math.abs(error)<=bound)return t;if(error>0)hi=t;else lo=t;const candidate=t-error/capacity;t=candidate>lo&&candidate<hi?candidate:(lo+hi)/2;
  }
  throw new RangeError('Material enthalpy inversion did not converge');
 }
 #decode(y){
  for(let i=0;i<3;i++){const value=this.#initialN[i]*Math.exp(y[i]);if(!Number.isFinite(value)||y[i]>1e-12||this.#initialN[i]>0&&!(value>0))return false;this.#input.moles[i]=value;}
  this.#input.gasTemperatureK=this.#initialT*Math.exp(y[3]);if(!Number.isFinite(this.#input.gasTemperatureK)||this.#input.gasTemperatureK<=0)return false;
  for(let j=0;j<this.#initialWallT.length;j++)this.#input.wallTemperatureK[j]=this.#wallTemperature(j,y[4+j]);return true;
 }
 #gasEnergy(y){let capacity=0;for(let i=0;i<3;i++)capacity+=this.#initialN[i]*Math.exp(y[i])*this.#rates.config.heatCapacityMolJK[i];return capacity*this.#initialT*Math.exp(y[3]);}
 #rhs(y,out){
  try{if(!this.#decode(y))return false;this.#rates.writeRates(this.#input,this.#ratesOut);}catch(e){if(e instanceof RangeError)return false;throw e;}
  const r=this.#ratesOut;for(let i=0;i<3;i++)out[i]=this.#initialN[i]>0?r.molesRateMolS[i]/this.#input.moles[i]:0;
  out[3]=r.gasTemperatureRateKS/this.#input.gasTemperatureK;for(let j=0;j<this.#initialWallT.length;j++)out[4+j]=r.wallHeatW[j];out[this.#outIndex]=r.outflowPowerW;
  for(let i=0;i<this.#size;i++)if(!Number.isFinite(out[i]))return false;return true;
 }
 #rk4(y,h,out){
  if(!this.#rhs(y,this.#k1))return false;for(let i=0;i<this.#size;i++)this.#temp[i]=y[i]+h*this.#k1[i]/2;
  if(!this.#rhs(this.#temp,this.#k2))return false;for(let i=0;i<this.#size;i++)this.#temp[i]=y[i]+h*this.#k2[i]/2;
  if(!this.#rhs(this.#temp,this.#k3))return false;for(let i=0;i<this.#size;i++)this.#temp[i]=y[i]+h*this.#k3[i];
  if(!this.#rhs(this.#temp,this.#k4))return false;for(let i=0;i<this.#size;i++)out[i]=y[i]+h*(this.#k1[i]+2*this.#k2[i]+2*this.#k3[i]+this.#k4[i])/6;
  return this.#rhs(out,this.#temp);
 }
 /** All-or-nothing accepted time. The explicit solver can refuse stiff/long
  * intervals or material-range crossings; no partial clock or energy commits. */
 advanceTo(owner,b){
  if(!owner||owner!==this.#owner||b?.model!==this.config.model||b.fromTime!==this.#time||!Number.isFinite(b.throughTime)||b.throughTime<this.#time||b.volumeM3!==undefined&&b.volumeM3!==this.config.volumeM3)throw new RangeError('Invalid stationary coupled interval or owner');
  const dt=b.throughTime-this.#time;if(!Number.isFinite(dt))throw new RangeError('Unrepresentable coupled duration');if(dt===0)return;
  this.#trial.set(this.#y);let cells=0,attempts=0,maxError=0;
  if(this.#initialGasEnergy>0){let s=0,h=1;while(s<1){
   if(++attempts>this.config.maximumAttempts||h<1e-14||s+h===s)throw new RangeError('Coupled integration budget/precision exceeded; subdivide the interval');h=Math.min(h,1-s);
   const valid=this.#rk4(this.#trial,dt*h,this.#full)&&this.#rk4(this.#trial,dt*h/2,this.#mid)&&this.#rk4(this.#mid,dt*h/2,this.#half);
   if(!valid){h*=.5;continue;}const gasScale=Math.max(this.#initialGasEnergy,this.#gasEnergy(this.#trial),1e-300);let error=0;
   for(let i=0;i<this.#size;i++){const scale=i<4?1:Math.max(gasScale,Math.abs(this.#half[i]-this.#trial[i]));error=Math.max(error,Math.abs(this.#half[i]-this.#full[i])/(15*scale));}
   if(!Number.isFinite(error)){h*=.5;continue;}if(error>this.config.relativeTolerance){h*=Math.max(.1,.8*(this.config.relativeTolerance/error)**.2);continue;}
   this.#trial.set(this.#half);s+=h;cells++;maxError=Math.max(maxError,error);h*=error>0?Math.min(2,.9*(this.config.relativeTolerance/error)**.2):2;
  }}
  const gas=this.#gasEnergy(this.#trial);let wall=0,correction=0,scale=Math.max(this.#initialGasEnergy,gas,this.#trial[this.#outIndex],1e-300);
  for(let j=0;j<this.#initialWallT.length;j++){const q=this.#trial[4+j],y=q-correction,next=wall+y;correction=(next-wall)-y;wall=next;scale=Math.max(scale,Math.abs(q));}
  const residual=this.#initialGasEnergy-gas-wall-this.#trial[this.#outIndex];
  if(!Number.isFinite(residual)||Math.abs(residual)>2e-8*scale||this.#trial[this.#outIndex]<this.#y[this.#outIndex]||!this.#decode(this.#trial))throw new RangeError('Coupled energy or temperature acceptance failed');
  for(let i=0;i<3;i++)if(this.#trial[i]>this.#y[i])throw new RangeError('Coupled inventory monotonicity failed');
  this.#y.set(this.#trial);this.#time=b.throughTime;this.#cells=cells;this.#attempts=attempts;this.#maxError=maxError;
 }
 createOutput(){return{moles:new Float64Array(3),ejectedMoles:new Float64Array(3),wallTemperatureK:new Float64Array(this.#initialWallT.length),wallEnergyChangeJ:new Float64Array(this.#initialWallT.length)};}
 writeState(out){
  for(const key of OUTPUT_ARRAYS)if(!(out?.[key] instanceof Float64Array)||out[key].length!==(key==='moles'||key==='ejectedMoles'?3:this.#initialWallT.length))throw new RangeError('Preallocated coupled state output is required');
  for(let i=0;i<OUTPUT_ARRAYS.length;i++)for(let j=0;j<i;j++){const a=out[OUTPUT_ARRAYS[i]],b=out[OUTPUT_ARRAYS[j]];if(a.buffer===b.buffer&&a.byteOffset<b.byteOffset+b.byteLength&&b.byteOffset<a.byteOffset+a.byteLength)throw new RangeError('Coupled output arrays must not overlap');}
  if(!this.#decode(this.#y))throw new RangeError('Invalid accepted coupled state');let total=0,mass=0,finite=0,prescribed=0,fc=0,pc=0;
  for(let i=0;i<3;i++){out.moles[i]=this.#input.moles[i];out.ejectedMoles[i]=-this.#initialN[i]*Math.expm1(this.#y[i]);total+=out.moles[i];mass+=out.moles[i]*MASS[i];}
  for(let j=0;j<this.#initialWallT.length;j++){const q=this.#y[4+j];out.wallTemperatureK[j]=this.#input.wallTemperatureK[j];out.wallEnergyChangeJ[j]=q;if(this.#rates.config.walls[j].mode==='finite-material'){const y=q-fc,next=finite+y;fc=(next-finite)-y;finite=next;}else{const y=q-pc,next=prescribed+y;pc=(next-prescribed)-y;prescribed=next;}}
  const gas=this.#gasEnergy(this.#y);out.time=this.#time;out.model=this.config.model;out.pressureAuthority=false;out.hardwareQualified=false;out.volumeM3=this.config.volumeM3;out.temperatureK=total>0?this.#input.gasTemperatureK:NaN;out.pressurePa=total*R*this.#input.gasTemperatureK/this.config.volumeM3;out.massKg=mass;out.initialMassKg=this.#initialMass;out.initialGasEnergyJ=this.#initialGasEnergy;out.gasEnergyJ=gas;out.finiteWallEnergyChangeJ=finite;out.externalThermostatEnergyJ=-prescribed;out.outflowEnergyJ=this.#y[this.#outIndex];out.energyResidualJ=this.#initialGasEnergy-gas-finite-prescribed-out.outflowEnergyJ;out.integrationCells=this.#cells;out.integrationAttempts=this.#attempts;out.maximumEstimatedRelativeError=this.#maxError;return out;
 }
}
