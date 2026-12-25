import {BufferGeometry,Float32BufferAttribute,Vector3,Ray,DoubleSide} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
import {molecularPathSeed} from './PilotMolecularSampling.js';
import {PilotMolecularOrigin} from './PilotMolecularOrigin.js';
const R=8.31446261815324,K=1.380649e-23;

/** Cosine-weighted flux for a unit normal and two independent uniform[0,1)
 * samples, NOT a uniform solid-angle hemisphere. */
export function writeCosineDirection(n,u,v,out){
 const tx=Math.abs(n.z)<.9?-n.y:0,ty=Math.abs(n.z)<.9?n.x:-n.z,tz=Math.abs(n.z)<.9?0:n.y,l=Math.hypot(tx,ty,tz),x=tx/l,y=ty/l,z=tz/l;
 const r=Math.sqrt(u),phi=2*Math.PI*v,a=r*Math.cos(phi),b=r*Math.sin(phi),c=Math.sqrt(1-u);
 return out.set(a*x+b*(n.y*z-n.z*y)+c*n.x,a*y+b*(n.z*x-n.x*z)+c*n.y,a*z+b*(n.x*y-n.y*x)+c*n.z);
}
function snapshot(source){
 const p=source?.getAttribute?.('position'),index=source?.index,count=index?index.count:p?.count;
 if(!p||!Number.isInteger(count)||count%3||count<3)throw new RangeError('A nonempty triangle surface is required');
 const data=new Float32Array(count*3);for(let i=0;i<count;i++){const j=index?index.getX(i):i;for(let k=0;k<3;k++){const v=k===0?p.getX(j):k===1?p.getY(j):p.getZ(j);if(!Number.isFinite(v))throw new RangeError('Nonfinite surface vertex');data[3*i+k]=v;if(!Number.isFinite(data[3*i+k]))throw new RangeError('Surface exceeds local float coordinates');}}
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(data,3));return g;
}
function wilson(k,n,upper){const z=1.959963984540054,p=k/n,d=1+z*z/n,m=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return Math.max(0,Math.min(1,m+(upper?h:-h)));}

/** Cold CPU molecular-transport experiment on an immutable triangle snapshot.
 * No intermolecular collisions, sticking, gas inventory or body forces. Inlet
 * triangles point from reservoir to exterior; crossing them again returns gas.
 * No later wall intersection means escape from the supplied geometry domain.
 * Diffuse/specular wall laws are explicit hypotheses, not material calibration.
 * BVH ray hits allocate: this tool must NEVER run in an App update/render path.
 * Source method: CERN Molflow cosine desorption/reflection and transmission. */
export class PilotMolecularOutlet{
 #walls;#inlet;#wallTree;#inletTree;#cdf;#normals;#rng;#ray=new Ray();#normal=new Vector3();#origin;
 #launched=0;#escaped=0;#returned=0;#unresolved=0;#hits=0;#maxHits=0;#disposed=false;
 constructor({inletGeometry,wallGeometry=null,wallModel,epsilonM,maxBounces,seed,samplingModel='sequential'}={}){
  if(!['sequential','indexed-path'].includes(samplingModel))throw new RangeError('Unknown path sampling model');
  if(!['diffuse','specular'].includes(wallModel)||!Number.isFinite(epsilonM)||epsilonM<=0||epsilonM>.001||!Number.isInteger(maxBounces)||maxBounces<0||maxBounces>10000||!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Explicit molecular wall law, tolerance, budget and seed are required');
  this.#inlet=snapshot(inletGeometry);this.#walls=wallGeometry?snapshot(wallGeometry):null;const p=this.#inlet.getAttribute('position'),a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3();
  this.#cdf=new Float64Array(p.count/3);this.#normals=new Float64Array(p.count);let area=0;
  for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);normal.crossVectors(b.sub(a),c.sub(a));const size=normal.length()/2;if(!(size>0))throw new RangeError('Inlet triangles must have positive area');area+=size;this.#cdf[i/3]=area;normal.normalize().toArray(this.#normals,i);}
  if(!Number.isFinite(area)||!(area>0))throw new RangeError('Invalid inlet area');
  this.#inletTree=new MeshBVH(this.#inlet,{indirect:true});this.#wallTree=this.#walls?new MeshBVH(this.#walls,{indirect:true}):null;this.#rng=seed;
  this.#origin=new PilotMolecularOrigin(this.#wallTree,this.#inletTree,epsilonM);
  Object.defineProperty(this,'config',{value:Object.freeze({model:'collisionless-molecular-transmission',wallModel,epsilonM,maxBounces,seed,samplingModel,inletAreaM2:area,inletTriangles:p.count/3,wallTriangles:this.#walls?this.#walls.getAttribute('position').count/3:0}),enumerable:true});
 }
 #random(){this.#rng=(this.#rng+0x6D2B79F5)>>>0;let t=this.#rng;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;}
 #launch(){
  const target=this.#random()*this.config.inletAreaM2;let low=0,high=this.#cdf.length-1;while(low<high){const middle=(low+high)>>>1;if(target<this.#cdf[middle])high=middle;else low=middle+1;}
  const i=low*3,p=this.#inlet.getAttribute('position'),root=Math.sqrt(this.#random()),v=this.#random(),a=1-root,b=root*(1-v),c=root*v;
  this.#normal.fromArray(this.#normals,i);this.#ray.origin.set(a*p.getX(i)+b*p.getX(i+1)+c*p.getX(i+2),a*p.getY(i)+b*p.getY(i+1)+c*p.getY(i+2),a*p.getZ(i)+b*p.getZ(i+1)+c*p.getZ(i+2));const valid=this.#origin.place(this.#ray.origin,this.#ray.origin,this.#normal,-1,low);
  writeCosineDirection(this.#normal,this.#random(),this.#random(),this.#ray.direction);return valid;
 }
 run(count,out){
  if(this.#disposed||!Number.isSafeInteger(count)||count<0||count>1e7||!Number.isSafeInteger(this.#launched+count))throw new RangeError('Invalid molecular sample budget');
  if(this.config.samplingModel==='indexed-path'&&this.#launched+count>0xffffffff)throw new RangeError('Indexed path budget exceeded');
  const c=this.config,ray=this.#ray,n=this.#normal;
  for(let i=0;i<count;i++){
   if(c.samplingModel==='indexed-path')this.#rng=molecularPathSeed(c.seed,this.#launched);
   if(!this.#launch()){this.#unresolved++;this.#launched++;continue;}let hits=0;
   for(;;){
    const wall=this.#wallTree?.raycastFirst(ray,DoubleSide,0),inlet=this.#inletTree.raycastFirst(ray,DoubleSide,0);
    if(inlet&&(!wall||inlet.distance<=wall.distance)){this.#returned++;break;}
    if(!wall){this.#escaped++;break;}
    if(hits>=c.maxBounces){this.#unresolved++;break;}
    hits++;n.copy(wall.face.normal);if(n.dot(ray.direction)>0)n.negate();
    if(!(n.lengthSq()>.99)){this.#unresolved++;break;}
    ray.origin.copy(wall.point);if(!this.#origin.place(ray.origin,ray.origin,n,wall.faceIndex,-1)){this.#unresolved++;break;}
    if(c.wallModel==='specular')ray.direction.reflect(n).normalize();else writeCosineDirection(n,this.#random(),this.#random(),ray.direction);
   }
   this.#launched++;this.#hits+=hits;this.#maxHits=Math.max(this.#maxHits,hits);
  }
  return this.writeState(out);
 }
 writeState(out){
  const n=this.#launched;out.model=this.config.model;out.pressureAuthority=false;out.inletAreaM2=this.config.inletAreaM2;out.samples=n;out.escaped=this.#escaped;out.returned=this.#returned;out.unresolved=this.#unresolved;out.wallHits=this.#hits;out.maximumBounces=this.#maxHits;
  out.transmission=n&&!this.#unresolved?this.#escaped/n:NaN;out.censoredLower=n?this.#escaped/n:NaN;out.censoredUpper=n?(this.#escaped+this.#unresolved)/n:NaN;out.samplingLower95=n?wilson(this.#escaped,n,false):NaN;out.samplingUpper95=n?wilson(this.#escaped+this.#unresolved,n,true):NaN;return out;
 }
 writeOriginDiagnostics(){return this.#origin.writeState();}
 dispose(){this.#disposed=true;this.#inlet.dispose();this.#walls?.dispose();this.#wallTree=this.#inletTree=null;}
}

/** Hard-sphere estimate only; collision diameter and length must be explicit.
 * A local gap Kn alone does not establish collisionless flow along a long path. */
export function hardSphereMeanFreePath({temperatureK,pressurePa,collisionDiameterM}={}){
 if(!Number.isFinite(temperatureK)||temperatureK<=0||!Number.isFinite(pressurePa)||pressurePa<0||!Number.isFinite(collisionDiameterM)||collisionDiameterM<=0)throw new RangeError('Explicit hard-sphere gas data are required');
 return pressurePa===0?Infinity:K*temperatureK/(Math.SQRT2*Math.PI*collisionDiameterM**2*pressurePa);
}
/** Isothermal molecular conductance C=A*vbar*tau/4, not a sonic Cd*A.
 * Kn>=10 is a declared screening rule, NOT a whole-domain regime certificate.
 * It does not supply the heat/energy/species law for a finite cooling reservoir. */
export function writeMolecularConductance(transport,{temperatureK,molarMassKg,meanFreePathM,characteristicLengthM}={},out){
 if(transport?.model!=='collisionless-molecular-transmission'||!(transport.samples>0)||!Number.isFinite(transport.inletAreaM2)||transport.inletAreaM2<=0||!Number.isFinite(temperatureK)||temperatureK<=0||!Number.isFinite(molarMassKg)||molarMassKg<=0||!(meanFreePathM>0)||!(Number.isFinite(meanFreePathM)||meanFreePathM===Infinity)||!Number.isFinite(characteristicLengthM)||characteristicLengthM<=0)throw new RangeError('Explicit molecular state and transport samples are required');
 const kn=meanFreePathM/characteristicLengthM,supported=kn>=10,orifice=transport.inletAreaM2*Math.sqrt(8*R*temperatureK/(Math.PI*molarMassKg))/4;
 if(!Number.isFinite(orifice)||!Number.isFinite(transport.samplingLower95)||!Number.isFinite(transport.samplingUpper95)||transport.samplingLower95<0||transport.samplingUpper95>1||transport.samplingLower95>transport.samplingUpper95||!(Number.isNaN(transport.transmission)||Number.isFinite(transport.transmission)&&transport.transmission>=0&&transport.transmission<=1))throw new RangeError('Unrepresentable molecular conductance or sample bounds');
 out.knudsenNumber=kn;out.screenPassed=supported;out.pressureAuthority=false;out.orificeM3S=orifice;out.conductanceM3S=supported?orifice*transport.transmission:NaN;out.lower95M3S=supported?orifice*transport.samplingLower95:NaN;out.upper95M3S=supported?orifice*transport.samplingUpper95:NaN;return out;
}
