import {BufferGeometry,Float32BufferAttribute,Vector3,Ray,DoubleSide} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
import {writeCosineDirection} from './PilotMolecularOutlet.js';
import {PilotMolecularFlightTime} from './PilotMolecularFlightTime.js';
import {molecularPathSeed} from './PilotMolecularSampling.js';
import {PilotMolecularDelayLedger} from './PilotMolecularDelayLedger.js';
import {PilotMolecularOrigin} from './PilotMolecularOrigin.js';
import {PilotMolecularPathWitnesses} from './PilotMolecularPathWitnesses.js';
import {PilotMolecularWallIncidence} from './PilotMolecularWallIncidence.js';
const R=8.31446261815324;
function triangles(source){
 const p=source?.getAttribute?.('position'),index=source?.index,count=index?index.count:p?.count;
 if(!p||!Number.isInteger(count)||count<3||count%3)throw new RangeError('A nonempty triangle surface is required');
 const data=new Float32Array(count*3);
 for(let i=0;i<count;i++){const j=index?index.getX(i):i;if(!Number.isInteger(j)||j<0||j>=p.count)throw new RangeError('Invalid surface index');for(let k=0;k<3;k++){const v=k===0?p.getX(j):k===1?p.getY(j):p.getZ(j);data[3*i+k]=v;if(!Number.isFinite(v)||!Number.isFinite(data[3*i+k]))throw new RangeError('Nonfinite surface vertex');}}
 return data;
}
function geometry(data){const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(data,3));return g;}
function add(sum,correction,i,value){const y=value-correction[i],next=sum[i]+y;correction[i]=(next-sum[i])-y;sum[i]=next;}

/** Cold, stationary collisionless paths with conditional mean flux energy.
 * Maxwell wall law: diffuseFraction selects fully accommodated cosine emission;
 * the remaining events are elastic specular reflections. This couples angular
 * and energy accommodation explicitly; it is not an arbitrary independent alpha.
 * E=(Cv+R/2)T is energy per mole crossing a surface, not bulk Cv*T. Speed and
 * internal-energy randomness are integrated out because geometry, branch choice
 * and wall temperatures are independent of speed. Optional flight-time sampling
 * uses an independent random stream and does not alter this mean-energy ledger.
 * No momentum, finite wall evolution, collisions, adsorption or ordinary
 * pressure authority.
 * Source: SAND2005-6084 section2.3. Surface parameters must be supplied, never
 * inferred from shader names. BVH allocations forbid use in an App hot loop. */
export class PilotMolecularEnergyTransport{
 #inlet;#walls;#inletTree;#wallTree;#surfaceByTriangle;#surfaces;#cdf;#normals;#rng;#ray=new Ray();#normal=new Vector3();#disposed=false;
 #samples=0;#counts=new Float64Array(3);#energy=new Float64Array(3);#energyCorrection=new Float64Array(3);#heat;#heatCorrection;#hits;#diffuse;#censoredHits;#maximumBounces=0;
 #transitions;#terminalEmitters;#flight;#delay;#origin;#censoredWitnesses=[];#pathWitnesses;#wallIncidence;
 constructor({inletGeometry,surfaces,gasTemperatureK,heatCapacityMolJK,wallLaw,epsilonM,maxBounces,seed,flightTime,pathWitnesses,wallIncidence,samplingModel='sequential'}={}){
  if(!['sequential','indexed-path'].includes(samplingModel))throw new RangeError('Unknown path sampling model');
  if(wallLaw!=='maxwell-specular-diffuse'||!Array.isArray(surfaces)||!Number.isFinite(gasTemperatureK)||gasTemperatureK<=0||!Number.isFinite(heatCapacityMolJK)||heatCapacityMolJK<1.5*R||!Number.isFinite(epsilonM)||epsilonM<=0||epsilonM>.001||!Number.isInteger(maxBounces)||maxBounces<0||maxBounces>10000||!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Explicit stationary gas, Maxwell surfaces and numerical budget are required');
  const factor=heatCapacityMolJK+R/2,ids=new Set(),buffers=[];let size=0;
  const energyAt=t=>{const e=factor*t;if(!Number.isFinite(e*Number.MAX_SAFE_INTEGER*10001))throw new RangeError('Unrepresentable flux energy');return e;};
  const sourceEnergy=energyAt(gasTemperatureK);
  this.#surfaces=surfaces.map(s=>{
   if(typeof s?.id!=='string'||!s.id.trim()||ids.has(s.id)||!Number.isFinite(s.temperatureK)||s.temperatureK<=0||!Number.isFinite(s.diffuseFraction)||s.diffuseFraction<0||s.diffuseFraction>1)throw new RangeError('Every surface needs a unique identity, temperature and Maxwell diffuse fraction');
   ids.add(s.id);const data=triangles(s.geometry),row=Object.freeze({id:s.id,temperatureK:s.temperatureK,diffuseFraction:s.diffuseFraction,equilibriumFluxEnergyJMol:energyAt(s.temperatureK),firstTriangle:size/9,triangles:data.length/9});buffers.push(data);size+=data.length;return row;
  });
  if(pathWitnesses!==undefined)this.#pathWitnesses=new PilotMolecularPathWitnesses(pathWitnesses,this.#surfaces.map(s=>s.id));
  if(wallIncidence!==undefined)this.#wallIncidence=new PilotMolecularWallIncidence(wallIncidence,this.#surfaces.map(s=>s.id));
  const combined=new Float32Array(size);this.#surfaceByTriangle=new Uint32Array(size/9);let offset=0;
  for(let i=0;i<buffers.length;i++){combined.set(buffers[i],offset);this.#surfaceByTriangle.fill(i,offset/9,(offset+buffers[i].length)/9);offset+=buffers[i].length;}
  this.#walls=size?geometry(combined):null;this.#inlet=geometry(triangles(inletGeometry));
  if(flightTime!==undefined){if(flightTime?.seed===seed)throw new RangeError('Flight speed and geometry seeds must differ');this.#flight=new PilotMolecularFlightTime(flightTime,epsilonM);this.#flight.validateGeometry(this.#inlet);if(this.#walls)this.#flight.validateGeometry(this.#walls);this.#flight.validateTemperature(gasTemperatureK);for(const s of this.#surfaces)this.#flight.validateTemperature(s.temperatureK);}
  if(flightTime?.delayEdgesS!==undefined){if(heatCapacityMolJK>1e5)throw new RangeError('Delay caloric capacity exceeds the supported range');this.#delay=new PilotMolecularDelayLedger({edgesS:flightTime.delayEdgesS,surfaceIds:this.#surfaces.map(s=>s.id)});}
  const p=this.#inlet.getAttribute('position'),a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3();this.#cdf=new Float64Array(p.count/3);this.#normals=new Float64Array(p.count);let area=0;
  for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);n.crossVectors(b.sub(a),c.sub(a));const part=n.length()/2;if(!(part>0))throw new RangeError('Inlet triangles must have positive area');area+=part;this.#cdf[i/3]=area;n.normalize().toArray(this.#normals,i);}
  if(!Number.isFinite(area))throw new RangeError('Unrepresentable inlet area');
  this.#inletTree=new MeshBVH(this.#inlet,{indirect:true});this.#wallTree=this.#walls?new MeshBVH(this.#walls,{indirect:true}):null;this.#rng=seed;
  this.#origin=new PilotMolecularOrigin(this.#wallTree,this.#inletTree,epsilonM);
  this.#heat=new Float64Array(surfaces.length);this.#heatCorrection=new Float64Array(surfaces.length);this.#hits=new Float64Array(surfaces.length);this.#diffuse=new Float64Array(surfaces.length);this.#censoredHits=new Float64Array(surfaces.length);
  this.#transitions=new Float64Array(surfaces.length*(surfaces.length+1));this.#terminalEmitters=new Float64Array(3*(surfaces.length+1));
  Object.defineProperty(this,'config',{value:Object.freeze({model:'stationary-molecular-energy-paths',wallLaw,gasTemperatureK,heatCapacityMolJK,sourceFluxEnergyJMol:sourceEnergy,epsilonM,maxBounces,seed,samplingModel,inletAreaM2:area,wallTriangles:size/9,surfaces:Object.freeze(this.#surfaces)}),enumerable:true});
 }
 #random(){this.#rng=(this.#rng+0x6D2B79F5)>>>0;let t=this.#rng;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;}
 #sampleEnergy(temperatureK){return .5*this.#flight.config.molarMassKgMol*this.#flight.speedMps**2+(this.config.heatCapacityMolJK-1.5*R)*temperatureK;}
 #censor(reason,wall,last,previous){if(this.#censoredWitnesses.length<16)this.#censoredWitnesses.push({pathIndex:this.#samples,reason,positionM:this.#ray.origin.toArray(),direction:this.#ray.direction.toArray(),nextHitDistanceM:wall.distance,nextSurfaceId:this.#surfaces[this.#surfaceByTriangle[wall.faceIndex]].id,lastSurfaceId:last<0?null:this.#surfaces[last].id,previousSurfaceId:previous<0?null:this.#surfaces[previous].id});}
 #censorOrigin(stage){if(this.#censoredWitnesses.length<16)this.#censoredWitnesses.push({pathIndex:this.#samples,reason:this.#origin.reason,stage,positionM:this.#ray.origin.toArray(),direction:this.#ray.direction.toArray(),obstacleKind:this.#origin.obstacleKind,obstacleSurfaceId:this.#origin.obstacleKind==='wall'?this.#surfaces[this.#surfaceByTriangle[this.#origin.obstacleTriangle]].id:null,obstacleDistanceM:this.#origin.obstacleDistanceM});}
 #launch(){
  const target=this.#random()*this.config.inletAreaM2;let lo=0,hi=this.#cdf.length-1;while(lo<hi){const mid=(lo+hi)>>>1;if(target<this.#cdf[mid])hi=mid;else lo=mid+1;}
  const i=lo*3,p=this.#inlet.getAttribute('position'),root=Math.sqrt(this.#random()),v=this.#random(),a=1-root,b=root*(1-v),c=root*v;
  this.#normal.fromArray(this.#normals,i);this.#ray.origin.set(a*p.getX(i)+b*p.getX(i+1)+c*p.getX(i+2),a*p.getY(i)+b*p.getY(i+1)+c*p.getY(i+2),a*p.getZ(i)+b*p.getZ(i+1)+c*p.getZ(i+2));this.#pathWitnesses?.begin(this.#samples,this.#ray.origin,lo);const valid=this.#origin.place(this.#ray.origin,this.#ray.origin,this.#normal,-1,lo);writeCosineDirection(this.#normal,this.#random(),this.#random(),this.#ray.direction);this.#pathWitnesses?.departure(this.#ray.origin,this.#ray.direction);return valid;
 }
 run(count,out){
  if(this.#disposed||!Number.isSafeInteger(count)||count<0||count>1e7||!Number.isSafeInteger(this.#samples+count)||(this.#samples+count)*(this.config.maxBounces+1)>Number.MAX_SAFE_INTEGER)throw new RangeError('Invalid energy-path sample budget');
  this.#flight?.assertCapacity(count);
  if(this.config.samplingModel==='indexed-path'&&this.#samples+count>0xffffffff)throw new RangeError('Indexed path budget exceeded');
  const c=this.config,ray=this.#ray,n=this.#normal;
  for(let i=0;i<count;i++){
   if(c.samplingModel==='indexed-path')this.#rng=molecularPathSeed(c.seed,this.#samples);
   const launched=this.#launch();this.#flight?.begin(c.gasTemperatureK);if(this.#delay)this.#delay.begin(this.#sampleEnergy(c.gasTemperatureK));let energy=c.sourceFluxEnergyJMol,hits=0,terminal=2,emitter=0,lastSurface=-1,previousSurface=-1,terminalPoint=ray.origin,terminalDistance=0;if(!launched)this.#censorOrigin('launch');
   for(;launched;){
    const wall=this.#wallTree?.raycastFirst(ray,DoubleSide,0),inlet=this.#inletTree.raycastFirst(ray,DoubleSide,0);
    if(inlet&&(!wall||inlet.distance<=wall.distance)){this.#flight?.travel(inlet.distance);terminal=1;terminalPoint=inlet.point;terminalDistance=inlet.distance;break;}
    if(!wall){this.#flight?.escape(ray);terminal=0;break;}
    if(hits>=c.maxBounces){this.#censor('bounce-budget',wall,lastSurface,previousSurface);terminal=2;break;}
    n.copy(wall.face.normal);if(n.dot(ray.direction)>0)n.negate();if(!(n.lengthSq()>.99)){this.#censor('invalid-normal',wall,lastSurface,previousSurface);terminal=2;break;}
    this.#flight?.travel(wall.distance);this.#flight?.wallEncounter();
    const surface=this.#surfaceByTriangle[wall.faceIndex],s=this.#surfaces[surface];this.#wallIncidence?.record(this.#samples,surface,wall.faceIndex-s.firstTriangle,wall.distance,wall.point,ray.direction,wall.face.normal);this.#pathWitnesses?.wall(surface,wall.faceIndex-s.firstTriangle,wall.distance,wall.point,ray.direction);hits++;this.#hits[surface]++;
    previousSurface=lastSurface;lastSurface=surface;
    // Endpoint fractions consume no extra random draw, allowing exact geometric
    // regression against the existing all-diffuse/all-specular path tracer.
    const diffuse=s.diffuseFraction===1||(s.diffuseFraction>0&&this.#random()<s.diffuseFraction);
    ray.origin.copy(wall.point);if(!this.#origin.place(ray.origin,ray.origin,n,wall.faceIndex,-1)){this.#censoredHits[surface]++;this.#censorOrigin('reflection');terminal=2;break;}
    if(diffuse){this.#flight?.diffuse(s.temperatureK);if(this.#delay)this.#delay.wall(this.#flight.elapsedS,surface,this.#sampleEnergy(s.temperatureK));this.#diffuse[surface]++;this.#transitions[surface*(this.#surfaces.length+1)+emitter]++;emitter=surface+1;const next=s.equilibriumFluxEnergyJMol;add(this.#heat,this.#heatCorrection,surface,energy-next);energy=next;writeCosineDirection(n,this.#random(),this.#random(),ray.direction);}else ray.direction.reflect(n).normalize();
    this.#pathWitnesses?.departure(ray.origin,ray.direction);
   }
   this.#pathWitnesses?.finish(terminal,terminalPoint,ray.direction,terminalDistance);
   if(this.#delay)this.#delay.finish(this.#flight.elapsedS,terminal);this.#flight?.finish(terminal,hits);this.#samples++;this.#counts[terminal]++;this.#terminalEmitters[terminal*(this.#surfaces.length+1)+emitter]++;add(this.#energy,this.#energyCorrection,terminal,energy);this.#maximumBounces=Math.max(this.#maximumBounces,hits);
  }
  return this.writeState(out);
 }
 writeState(out){
  const n=this.#samples,complete=n>0&&this.#counts[2]===0,e=this.#energy,initial=this.config.sourceFluxEnergyJMol;let heat=0,correction=0;
  const surfaces=this.#surfaces.map((s,i)=>{const y=this.#heat[i]-correction,next=heat+y;correction=(next-heat)-y;heat=next;return{id:s.id,hits:this.#hits[i],diffuseHits:this.#diffuse[i],specularHits:this.#hits[i]-this.#diffuse[i]-this.#censoredHits[i],censoredHits:this.#censoredHits[i],heatToWallJPerInjectedMol:n?this.#heat[i]/n:NaN};});
  Object.assign(out,{model:this.config.model,pressureAuthority:false,hardwareQualified:false,samples:n,escaped:this.#counts[0],returned:this.#counts[1],unresolved:this.#counts[2],complete,transmission:complete?this.#counts[0]/n:NaN,maximumBounces:this.#maximumBounces,sourceFluxEnergyJMol:initial,escapedEnergyJPerInjectedMol:n?e[0]/n:NaN,returnedEnergyJPerInjectedMol:n?e[1]/n:NaN,unresolvedEnergyJPerInjectedMol:n?e[2]/n:NaN,heatToWallsJPerInjectedMol:n?heat/n:NaN,energyResidualJPerInjectedMol:n?initial-e[0]/n-e[1]/n-e[2]/n-heat/n:NaN,netReservoirLossJPerInjectedMol:complete?initial-e[1]/n:NaN,surfaces});return out;
 }
 /** Cold immutable counts, independent of temperatures and caloric constants.
  * Emitter0 is the reservoir; emitter j+1 is wall j's last diffuse event.
  * Specular hits retain that emitter. Counts conserve every emitter's flow,
  * enabling a response at new temperatures without rerunning the geometry.
  * Geometry, inlet and scattering fractions must remain stationary. */
 writeResponse(){return Object.freeze({model:'stationary-molecular-response-counts',wallLaw:this.config.wallLaw,inletAreaM2:this.config.inletAreaM2,samples:this.#samples,escaped:this.#counts[0],returned:this.#counts[1],unresolved:this.#counts[2],surfaceIds:Object.freeze(this.#surfaces.map(s=>s.id)),diffuseFractions:Object.freeze(this.#surfaces.map(s=>s.diffuseFraction)),transitions:Object.freeze(Array.from(this.#transitions)),terminalEmitters:Object.freeze(Array.from(this.#terminalEmitters))});}
 writeFlightTimes(options){if(!this.#flight)throw new Error('Flight-time sampling was not configured');return this.#flight.writeState(options);}
 writeDelayResponse(){if(!this.#delay)throw new Error('Delay-energy sampling was not configured');return this.#delay.writeState();}
 writeCensoredWitnesses(){return this.#censoredWitnesses.map(w=>({...w,positionM:[...w.positionM],direction:[...w.direction]}));}
 writePathWitnesses(){if(!this.#pathWitnesses)throw new Error('Path witnesses were not configured');return this.#pathWitnesses.writeState();}
 writeWallIncidence(){if(!this.#wallIncidence)throw new Error('Wall incidence diagnostics were not configured');return this.#wallIncidence.writeState();}
 writeOriginDiagnostics(){return this.#origin.writeState();}
 dispose(){this.#disposed=true;this.#inlet.dispose();this.#walls?.dispose();this.#inletTree=this.#wallTree=null;}
}
