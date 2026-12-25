const R=8.31446261815324;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
function sum(values){let s=0;for(const x of values){if(!integer(x)||!integer(s+x))throw new RangeError('Response counts must remain exact nonnegative integers');s+=x;}return s;}
/** Compile complete stationary paths into a temperature-independent response.
 * The measured angular branches are fixed. Emitter conservation is checked in
 * integer counts before normalization; incomplete paths cannot supply rates.
 * This is conditional sampled transport, not proof of gas/surface properties. */
export class PilotMolecularResponse{
 #transitions;#terminals;#trialHeat;
 constructor(c){
  if(c?.model!=='stationary-molecular-response-counts'||c.wallLaw!=='maxwell-specular-diffuse'||!integer(c.samples)||c.samples===0||!integer(c.escaped)||!integer(c.returned)||c.unresolved!==0||c.escaped+c.returned!==c.samples||!Number.isFinite(c.inletAreaM2)||c.inletAreaM2<=0||c.inletAreaM2>1e4||!Array.isArray(c.surfaceIds)||!Array.isArray(c.diffuseFractions)||!Array.isArray(c.transitions)||!Array.isArray(c.terminalEmitters))throw new RangeError('Complete stationary response counts are required');
  const ids=[...c.surfaceIds],n=ids.length,m=n+1;if(n>4096||new Set(ids).size!==n||ids.some(id=>typeof id!=='string'||!id.trim())||c.diffuseFractions.length!==n||c.diffuseFractions.some(a=>!Number.isFinite(a)||a<0||a>1)||c.transitions.length!==n*m||c.terminalEmitters.length!==3*m)throw new RangeError('Invalid response surface binding');
  sum(c.transitions);sum(c.terminalEmitters);
  if(sum(c.terminalEmitters.slice(0,m))!==c.escaped||sum(c.terminalEmitters.slice(m,2*m))!==c.returned||sum(c.terminalEmitters.slice(2*m))!==0)throw new RangeError('Response terminal counts disagree');
  for(let j=0;j<m;j++){
   const arrivals=j===0?c.samples:sum(c.transitions.slice((j-1)*m,j*m));let departures=c.terminalEmitters[j]+c.terminalEmitters[m+j];
   for(let i=0;i<n;i++)departures+=c.transitions[i*m+j];if(!integer(departures)||arrivals!==departures)throw new RangeError('Thermal emitter count is not conserved');
   if(j>0&&c.diffuseFractions[j-1]===0&&arrivals!==0)throw new RangeError('A specular-only surface cannot become a thermal emitter');
  }
  this.#transitions=Float64Array.from(c.transitions,x=>x/c.samples);this.#terminals=Float64Array.from(c.terminalEmitters,x=>x/c.samples);this.#trialHeat=new Float64Array(n);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'stationary-molecular-response',samples:c.samples,inletAreaM2:c.inletAreaM2,transmission:c.escaped/c.samples,surfaceIds:Object.freeze(ids),diffuseFractions:Object.freeze([...c.diffuseFractions]),pressureAuthority:false,hardwareQualified:false}),enumerable:true});
 }
 createOutput(){return{wallHeatJPerInjectedMol:new Float64Array(this.config.surfaceIds.length)};}
 /** Reuses caller storage; evaluate before committing a coupled state. Each
  * wall term uses temperature differences, preserving exact isothermal zero. */
 writeEnergy(gasTemperatureK,wallTemperatureK,heatCapacityMolJK,out){
  const n=this.config.surfaceIds.length,m=n+1;
  if(!Number.isFinite(gasTemperatureK)||gasTemperatureK<=0||!Number.isFinite(heatCapacityMolJK)||heatCapacityMolJK<1.5*R||wallTemperatureK?.length!==n||!(out?.wallHeatJPerInjectedMol instanceof Float64Array)||out.wallHeatJPerInjectedMol.length!==n)throw new RangeError('Explicit gas/wall temperatures and response storage are required');
  for(let i=0;i<n;i++)if(!Number.isFinite(wallTemperatureK[i])||wallTemperatureK[i]<=0)throw new RangeError('Invalid wall temperature');
  const factor=heatCapacityMolJK+R/2;let escaped=0,returned=0,returnExcess=0,heat=0,correction=0;
  for(let j=0;j<m;j++){const t=j===0?gasTemperatureK:wallTemperatureK[j-1];escaped+=this.#terminals[j]*t;returned+=this.#terminals[m+j]*t;returnExcess+=this.#terminals[m+j]*(t-gasTemperatureK);}
  for(let i=0;i<n;i++){let q=0,qc=0;for(let j=0;j<m;j++){const t=j===0?gasTemperatureK:wallTemperatureK[j-1],y=this.#transitions[i*m+j]*(t-wallTemperatureK[i])-qc,next=q+y;qc=(next-q)-y;q=next;}this.#trialHeat[i]=q*factor;const y=this.#trialHeat[i]-correction,next=heat+y;correction=(next-heat)-y;heat=next;}
  // Avoid subtracting two large equal source/return energies at equilibrium.
  escaped*=factor;returned*=factor;const source=factor*gasTemperatureK,netLoss=source*this.config.transmission-factor*returnExcess,residual=netLoss-escaped-heat,scale=Math.max(source,escaped,returned,Math.abs(heat));
  if(!Number.isFinite(scale)||!Number.isFinite(residual)||Math.abs(residual)>1e-10*scale)throw new RangeError('Response energy is unrepresentable or unbalanced');
  out.wallHeatJPerInjectedMol.set(this.#trialHeat);out.sourceFluxEnergyJMol=source;out.escapedEnergyJPerInjectedMol=escaped;out.returnedEnergyJPerInjectedMol=returned;out.heatToWallsJPerInjectedMol=heat;out.netReservoirLossJPerInjectedMol=netLoss;out.energyResidualJPerInjectedMol=residual;return out;
 }
}
