import {molecularPathSeed} from './PilotMolecularSampling.js';
const R=8.31446261815324;

/** Surface-crossing flux: x=M*v*v/(2*R*T) has density x*exp(-x).
 * The two open uniform variates yield Gamma(2,1), not the bulk Maxwell speed.
 * Internal molecular energy does not contribute to translational velocity. */
export function molecularFluxSpeed(temperatureK,molarMassKgMol,u,v){
 if(!Number.isFinite(temperatureK)||temperatureK<1e-6||temperatureK>1e6||!Number.isFinite(molarMassKgMol)||molarMassKgMol<1e-6||molarMassKgMol>1||!(u>0&&u<1&&v>0&&v<1))throw new RangeError('Invalid flux-speed sample');
 return Math.sqrt(2*R*temperatureK/molarMassKgMol*(-Math.log(u)-Math.log(v)));
}

function summary(values){
 if(!values.length)return{samples:0,mean:null,p50:null,p95:null,p99:null,maximumObserved:null};
 let sum=0,correction=0;for(const v of values){const y=v-correction,next=sum+y;correction=(next-sum)-y;sum=next;}
 values.sort((a,b)=>a-b);const rank=q=>values[Math.ceil(q*values.length)-1];
 return{samples:values.length,mean:sum/values.length,p50:rank(.5),p95:rank(.95),p99:rank(.99),maximumObserved:values.at(-1)};
}

/** Optional cold path diagnostic owned by the energy tracer. A convex sphere
 * encloses every supplied triangle, so an unblocked ray has a finite exit time.
 * Recorded times start at the epsilon-offset launch and exclude numerical
 * origin shifts at reflections. Those offsets require convergence checks.
 * No adsorption delay, intermolecular collisions or time-dependent surfaces.
 * Samples/quantiles describe observations, never bounds on unobserved tails. */
export class PilotMolecularFlightTime{
 #rng;#count=0;#time=0;#length=0;#speed=0;#initialSpeed=0;#times;#lengths;#terminals;#initial;#final;#bounces;#lastWall=0;#lastWalls;
 constructor({centerM,radiusM,molarMassKgMol,seed,maxSamples}={},epsilonM){
  if(!Array.isArray(centerM)||centerM.length!==3||centerM.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)||!Number.isFinite(radiusM)||radiusM<=0||radiusM>1e6||!Number.isFinite(epsilonM)||epsilonM<=0||radiusM<=8*epsilonM||epsilonM<64*Number.EPSILON*(radiusM+Math.max(...centerM.map(Math.abs)))||!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Number.isInteger(maxSamples)||maxSamples<1||maxSamples>1e6)throw new RangeError('Explicit enclosing sphere, independent speed seed and sample capacity are required');
  molecularFluxSpeed(300,molarMassKgMol,.5,.5);
  this.#rng=seed;this.#lastWalls=new Float64Array(maxSamples);this.#times=new Float64Array(maxSamples);this.#lengths=new Float64Array(maxSamples);this.#terminals=new Uint8Array(maxSamples);this.#initial=new Float64Array(maxSamples);this.#final=new Float64Array(maxSamples);this.#bounces=new Uint16Array(maxSamples);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'stationary-finite-domain-flight-time',boundary:'enclosing-sphere',speedSamplingModel:'indexed-path',centerM:Object.freeze([...centerM]),radiusM,molarMassKgMol,seed,maxSamples,epsilonM}),enumerable:true});
 }
 validateGeometry(g){
  const p=g.getAttribute('position'),c=this.config;
  for(let i=0;i<p.count;i++)if(Math.hypot(p.getX(i)-c.centerM[0],p.getY(i)-c.centerM[1],p.getZ(i)-c.centerM[2])>=c.radiusM-4*c.epsilonM)throw new RangeError('Flight boundary must strictly enclose every inlet and wall vertex');
 }
 validateTemperature(t){molecularFluxSpeed(t,this.config.molarMassKgMol,.5,.5);}
 get elapsedS(){return this.#time;}
 get speedMps(){return this.#speed;}
 assertCapacity(count){if(this.#count+count>this.config.maxSamples)throw new RangeError('Flight sample capacity exceeded');}
 #random(){this.#rng=(this.#rng+0x6D2B79F5)>>>0;let t=this.#rng;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return(((t^(t>>>14))>>>0)+.5)/4294967296;}
 diffuse(temperatureK){this.#speed=molecularFluxSpeed(temperatureK,this.config.molarMassKgMol,this.#random(),this.#random());}
 begin(temperatureK){this.#rng=molecularPathSeed(this.config.seed,this.#count);this.#lastWall=0;this.#time=0;this.#length=0;this.diffuse(temperatureK);this.#initialSpeed=this.#speed;}
 travel(distanceM){this.#length+=distanceM;this.#time+=distanceM/this.#speed;}
 wallEncounter(){this.#lastWall=this.#time;}
 escape(ray){
  const c=this.config,x=ray.origin.x-c.centerM[0],y=ray.origin.y-c.centerM[1],z=ray.origin.z-c.centerM[2],b=x*ray.direction.x+y*ray.direction.y+z*ray.direction.z,remaining=c.radiusM*c.radiusM-x*x-y*y-z*z;
  // Positive root, rationalized for outward rays near the boundary.
  const root=Math.sqrt(b*b+remaining);this.travel(b>=0?remaining/(root+b):root-b);
 }
 finish(terminal,bounces){const i=this.#count++;this.#lastWalls[i]=this.#lastWall;this.#times[i]=this.#time;this.#lengths[i]=this.#length;this.#terminals[i]=terminal;this.#initial[i]=this.#initialSpeed;this.#final[i]=this.#speed;this.#bounces[i]=bounces;}
 writeState({includeSamples=false}={}){
  const elapsed=[[],[],[]],length=[[],[],[]],lastWall=[];for(let i=0;i<this.#count;i++){elapsed[this.#terminals[i]].push(this.#times[i]);lastWall.push(this.#lastWalls[i]);length[this.#terminals[i]].push(this.#lengths[i]);}
  const complete=this.#count>0&&!elapsed[2].length,out={config:this.config,samples:this.#count,complete,pressureAuthority:false,stationarityQualified:false,
   lastWallEncounterS:complete?summary(lastWall):null,elapsedS:{all:complete?summary([...elapsed[0],...elapsed[1]]):null,escaped:summary(elapsed[0]),returned:summary(elapsed[1]),censoredPrefix:summary(elapsed[2])},
   distanceM:{all:complete?summary([...length[0],...length[1]]):null,escaped:summary(length[0]),returned:summary(length[1]),censoredPrefix:summary(length[2])},
   interpretation:'Nearest-rank empirical quantiles and maximum observed only. Escape is to the declared sphere; return is to the inlet. Last-wall time is zero for paths without wall encounters. Censored prefixes are not completed times. Numerical origin offsets and missing geometry remain unqualified; no adsorption or gas collisions.'};
  if(includeSamples)out.paths={lastWallEncounterS:Array.from(this.#lastWalls.subarray(0,this.#count)),elapsedS:Array.from(this.#times.subarray(0,this.#count)),distanceM:Array.from(this.#lengths.subarray(0,this.#count)),terminal:Array.from(this.#terminals.subarray(0,this.#count)),initialSpeedMps:Array.from(this.#initial.subarray(0,this.#count)),finalSpeedMps:Array.from(this.#final.subarray(0,this.#count)),bounces:Array.from(this.#bounces.subarray(0,this.#count))};
  return out;
 }
}
