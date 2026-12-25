import {PilotMolecularResponse} from './PilotMolecularResponse.js';
import {pilotThermalMaterial,pilotSpecificHeat} from './PilotThermalMaterials.js';
const R=8.31446261815324,NA=6.02214076e23,MASS=Object.freeze([.0319988,.0440095,.0280134]);
const ARRAY_KEYS=Object.freeze(['molesRateMolS','launchedMolS','returnedMolS','escapedMolS','wallHeatW','wallHeatCapacityJK','wallTemperatureRateKS']);
const positive=x=>Number.isFinite(x)&&x>0;

/** Instantaneous coupled derivatives, not an accepted time step. Explicit
 * common-Maxwellian reservoir closure and stationary paths; one scattering
 * response is shared by all three species as an authored approximation.
 * Returned molecules restore energy and number to the same reservoir. Only
 * escaped species reduce inventory. Finite walls use mass*Cp(T); prescribed
 * walls expose the external thermostat power rather than hiding a heat source.
 * No motion/work, applied force, pressure authority or automatic integration. */
export class PilotMolecularExchangeRates{
 #response;#responseOut;#collision=new Float64Array(9);#trial;#cv;#walls;
 constructor({response,heatCapacityMolJK,collisionDiameterM,characteristicLengthM,walls,closure,timeModel,scatteringModel}={}){
  if(!(response instanceof PilotMolecularResponse)||closure!=='maxwellian-moment'||timeModel!=='stationary-path-response'||scatteringModel!=='shared-species-scattering'||heatCapacityMolJK?.length!==3||collisionDiameterM?.length!==3||!positive(characteristicLengthM)||characteristicLengthM<1e-9||characteristicLengthM>1e6||!Array.isArray(walls)||walls.length!==response.config.surfaceIds.length)throw new RangeError('Explicit stationary response, gas closure, species and wall binding are required');
  this.#cv=Array.from(heatCapacityMolJK);const diameter=Array.from(collisionDiameterM);
  for(let i=0;i<3;i++){if(!positive(this.#cv[i])||this.#cv[i]<1.5*R||this.#cv[i]>1e5||!Number.isFinite(diameter[i])||diameter[i]<1e-12||diameter[i]>1e-7)throw new RangeError('Invalid species caloric or hard-sphere data');for(let j=0;j<3;j++)this.#collision[3*i+j]=NA*Math.PI*((diameter[i]+diameter[j])/2)**2*Math.sqrt(1+MASS[i]/MASS[j]);}
  this.#walls=walls.map((w,i)=>{
   if(w?.id!==response.config.surfaceIds[i]||!['finite-material','prescribed-temperature'].includes(w.mode))throw new RangeError('Every response surface needs an explicit ordered thermal binding');
   if(w.mode==='finite-material'){pilotThermalMaterial(w.materialId);if(!positive(w.massKg)||w.massKg>1e12)throw new RangeError('Finite wall material mass is required');return Object.freeze({id:w.id,mode:w.mode,materialId:w.materialId,massKg:w.massKg});}
   return Object.freeze({id:w.id,mode:w.mode});
  });
  this.#response=response;this.#responseOut=response.createOutput();Object.defineProperty(this,'config',{value:Object.freeze({model:'molecular-surface-exchange-rates',closure,timeModel,scatteringModel,heatCapacityMolJK:Object.freeze(this.#cv),collisionDiameterM:Object.freeze(diameter),characteristicLengthM,walls:Object.freeze(this.#walls),inletAreaM2:response.config.inletAreaM2,pressureAuthority:false,hardwareQualified:false}),enumerable:true});this.#trial=this.createOutput();
 }
 createOutput(){const n=this.#walls.length;return{molesRateMolS:new Float64Array(3),launchedMolS:new Float64Array(3),returnedMolS:new Float64Array(3),escapedMolS:new Float64Array(3),wallHeatW:new Float64Array(n),wallHeatCapacityJK:new Float64Array(n),wallTemperatureRateKS:new Float64Array(n)};}
 writeRates({moles,gasTemperatureK,volumeM3,wallTemperatureK}={},out){
  const c=this.config,n=this.#walls.length,t=this.#trial;
  if(moles?.length!==3||!positive(gasTemperatureK)||gasTemperatureK>1e5||!Number.isFinite(volumeM3)||volumeM3<1e-6||volumeM3>1e4||wallTemperatureK?.length!==n)throw new RangeError('Explicit finite reservoir state and wall temperatures are required');
  for(const key of ARRAY_KEYS)if(!(out?.[key] instanceof Float64Array)||out[key].length!==t[key].length)throw new RangeError('Preallocated exchange output is required');
  for(let i=0;i<ARRAY_KEYS.length;i++)for(let j=0;j<i;j++){const a=out[ARRAY_KEYS[i]],b=out[ARRAY_KEYS[j]];if(a.buffer===b.buffer&&a.byteOffset<b.byteOffset+b.byteLength&&b.byteOffset<a.byteOffset+a.byteLength)throw new RangeError('Exchange output arrays must not overlap');}
  let total=0,capacity=0,minKn=Infinity;
  for(let i=0;i<3;i++){if(!Number.isFinite(moles[i])||moles[i]<0)throw new RangeError('Nonnegative finite species inventory is required');total+=moles[i];capacity+=moles[i]*this.#cv[i];}
  for(let i=0;i<3;i++)if(moles[i]>0){let collisions=0;for(let j=0;j<3;j++)collisions+=this.#collision[3*i+j]*moles[j];minKn=Math.min(minKn,volumeM3/collisions/c.characteristicLengthM);}
  if(minKn<10||!Number.isFinite(total)||!Number.isFinite(capacity))throw new RangeError('Exchange state fails mixture Kn>=10 or finite energy screen');
  for(let j=0;j<n;j++){const w=this.#walls[j],temp=wallTemperatureK[j];if(!positive(temp)||temp>1e5)throw new RangeError('Invalid wall temperature');t.wallHeatCapacityJK[j]=w.mode==='finite-material'?w.massKg*pilotSpecificHeat(w.materialId,temp):NaN;t.wallHeatW[j]=0;t.wallTemperatureRateKS[j]=0;}
  let gasRate=0,outPower=0,returnedPower=0,launchedPower=0,capacityRate=0;
  for(let i=0;i<3;i++){
   const incident=moles[i]/volumeM3*c.inletAreaM2*Math.sqrt(R*gasTemperatureK/(2*Math.PI*MASS[i])),escape=incident*this.#response.config.transmission;
   const e=this.#response.writeEnergy(gasTemperatureK,wallTemperatureK,this.#cv[i],this.#responseOut);
   t.launchedMolS[i]=incident;t.escapedMolS[i]=escape;t.returnedMolS[i]=incident*(1-this.#response.config.transmission);t.molesRateMolS[i]=-escape;capacityRate-=escape*this.#cv[i];
   gasRate-=incident*e.netReservoirLossJPerInjectedMol;outPower+=incident*e.escapedEnergyJPerInjectedMol;returnedPower+=incident*e.returnedEnergyJPerInjectedMol;launchedPower+=incident*e.sourceFluxEnergyJMol;
   for(let j=0;j<n;j++)t.wallHeatW[j]+=incident*e.wallHeatJPerInjectedMol[j];
  }
  let finiteWallRate=0,prescribedHeat=0,heatCorrection=0,externalCorrection=0;
  for(let j=0;j<n;j++){
   const heat=t.wallHeatW[j];if(this.#walls[j].mode==='finite-material'){t.wallTemperatureRateKS[j]=heat/t.wallHeatCapacityJK[j];const y=heat-heatCorrection,next=finiteWallRate+y;heatCorrection=(next-finiteWallRate)-y;finiteWallRate=next;}else{const y=heat-externalCorrection,next=prescribedHeat+y;externalCorrection=(next-prescribedHeat)-y;prescribedHeat=next;}
   if(!Number.isFinite(heat)||!Number.isFinite(t.wallTemperatureRateKS[j]))throw new RangeError('Unrepresentable wall exchange rate');
  }
  const external=-prescribedHeat,residual=gasRate+finiteWallRate+outPower-external,scale=Math.max(launchedPower,returnedPower,outPower,Math.abs(finiteWallRate),Math.abs(prescribedHeat),1e-300),gasTRate=capacity>0?(gasRate-gasTemperatureK*capacityRate)/capacity:0,pressure=total*R*gasTemperatureK/volumeM3;
  if(!Number.isFinite(pressure)||!Number.isFinite(gasTRate)||!Number.isFinite(scale)||!Number.isFinite(residual)||Math.abs(residual)>1e-10*scale)throw new RangeError('Unrepresentable or unbalanced coupled exchange rates');
  for(const key of ARRAY_KEYS)out[key].set(t[key]);
  out.model=c.model;out.pressureAuthority=false;out.hardwareQualified=false;out.minimumKnudsenNumber=minKn;out.pressurePa=pressure;out.gasHeatCapacityJK=capacity;out.gasEnergyRateW=gasRate;out.gasTemperatureRateKS=gasTRate;out.outflowPowerW=outPower;out.returnedPowerW=returnedPower;out.launchedPowerW=launchedPower;out.finiteWallEnergyRateW=finiteWallRate;out.heatToPrescribedWallsW=prescribedHeat;out.externalThermostatPowerW=external;out.energyResidualW=residual;return out;
 }
}
