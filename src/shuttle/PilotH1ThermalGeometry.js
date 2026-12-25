import {Vector3} from 'three';
import {H1_TRANSFER,h1OuterProfile} from '../station/parts/H1Transfer.js';
import {pilotMateCollarProfiles} from './PilotMateCollar.js';
import {PILOT_CABIN_DIMENSIONS as C} from './PilotCabinLayout.js';
import {closedHardwareVolume} from './PilotVestibuleHardwareVolume.js';
import {pilotThermalMaterial,pilotSpecificHeat} from './PilotThermalMaterials.js';
const N=64,STEP=2*Math.PI/N,PHASE=-Math.PI/2+Math.PI/N,EPS=2e-6;
// Authored thermal design choice, not a fact deduced from metalness/colour and
// not certification of welded6061-T6 strength or actual surface condition.
export const PILOT_H1_THERMAL_ASSIGNMENT=Object.freeze({
 'station-pressure-tube':Object.freeze({materialId:'al6061-t6',basis:'authored-thermal-design',accommodation:null}),
 'ship-mate-shell':Object.freeze({materialId:'al6061-t6',basis:'authored-thermal-design',accommodation:null})
});
function shape(kind){
 if(kind==='station-pressure-tube')return{profile:[...h1OuterProfile(),...[...H1_TRANSFER.inner].reverse()],zOffset:0,boreSegments:[6,7,8,9,10]};
 if(kind==='ship-mate-shell')return{profile:pilotMateCollarProfiles().shell,zOffset:C.dockingPlaneZ,boreSegments:[0,1,2]};
 throw new RangeError('Only explicitly audited H1 thermal shells are supported');
}
function adjacent(a,b,count){return a===b?-1:Math.abs(a-b)===1?Math.min(a,b):Math.abs(a-b)===count-1?count-1:-1;}
/** Cold measurement of the actual unscaled source shell in its constructor's
 * local frame. Every vertex and triangle is matched to a canonical faceted
 * profile patch; source changes must requalify this binding. No mutation.
 * Candidate bore areas precede attachment/coating/contact occlusion analysis.
 * Not a total gas-wetted H1 area, shared thermal node, live seal or mass/inertia
 * assignment. Rubber, ribs, hatches and remaining hardware are not included. */
export function measureH1ThermalShell({kind,geometry,materialId,temperatureK}={}){
 const spec=shape(kind),material=pilotThermalMaterial(materialId),cp=pilotSpecificHeat(materialId,temperatureK),p=geometry?.attributes?.position,index=geometry?.index;
 if(!p)throw new RangeError('Actual source shell geometry is required');
 const profile=spec.profile,count=profile.length,triangleCount=(index?.count??p.count)/3;
 if(!Number.isInteger(triangleCount)||triangleCount!==count*N*2)throw new RangeError('Incomplete or changed shell tessellation');
 const profiles=new Uint16Array(p.count),azimuths=new Uint16Array(p.count),counts=new Uint8Array(count*N),areas=new Float64Array(count),a=new Vector3(),b=new Vector3(),c=new Vector3(),cross=new Vector3(),edge=new Vector3();
 for(let i=0;i<p.count;i++){
  a.fromBufferAttribute(p,i);if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||!Number.isFinite(a.z))throw new RangeError('Nonfinite thermal shell vertex');
  const azimuth=((Math.round((Math.atan2(a.y,a.x)-PHASE)/STEP)%N)+N)%N,angle=PHASE+azimuth*STEP;let best=-1,error=Infinity;
  for(let k=0;k<count;k++){const radius=profile[k][0]/Math.cos(Math.PI/N),distance=Math.hypot(a.x-radius*Math.cos(angle),a.y-radius*Math.sin(angle),a.z-profile[k][1]-spec.zOffset);if(distance<error){best=k;error=distance;}}
  if(error>EPS)throw new RangeError('Shell does not match the canonical local profile');profiles[i]=best;azimuths[i]=azimuth;
 }
 for(let t=0;t<triangleCount;t++){
  const ia=index?index.getX(t*3):t*3,ib=index?index.getX(t*3+1):t*3+1,ic=index?index.getX(t*3+2):t*3+2;
  if(![ia,ib,ic].every(i=>Number.isInteger(i)&&i>=0&&i<p.count))throw new RangeError('Invalid thermal shell indices');
  const rings=new Set([profiles[ia],profiles[ib],profiles[ic]]),sides=new Set([azimuths[ia],azimuths[ib],azimuths[ic]]);
  if(rings.size!==2||sides.size!==2)throw new RangeError('Triangle crosses canonical profile patches');
  const rp=[...rings],sp=[...sides],segment=adjacent(rp[0],rp[1],count),facet=adjacent(sp[0],sp[1],N);
  if(segment<0||facet<0||++counts[segment*N+facet]>2)throw new RangeError('Nonadjacent or duplicate thermal shell patch');
  a.fromBufferAttribute(p,ia);b.fromBufferAttribute(p,ib);c.fromBufferAttribute(p,ic);areas[segment]+=cross.subVectors(b,a).cross(edge.subVectors(c,a)).length()/2;
 }
 for(const n of counts)if(n!==2)throw new RangeError('Missing thermal shell patch');
 // Closure/orientation is tested independently from the profile-patch match.
 const volumeM3=closedHardwareVolume(geometry),massKg=volumeM3*material.densityKgM3,segments=[];let surfaceAreaM2=0,candidateBoreAreaM2=0;
 for(let i=0;i<count;i++){
  const from=profile[i],to=profile[(i+1)%count],expected=N*Math.tan(Math.PI/N)*(from[0]+to[0])*Math.hypot(to[0]-from[0],to[1]-from[1]);
  if(Math.abs(areas[i]-expected)>Math.max(1e-8,expected*1e-4))throw new RangeError('Incomplete faceted surface area');
  const candidate=spec.boreSegments.includes(i);surfaceAreaM2+=areas[i];if(candidate)candidateBoreAreaM2+=areas[i];
  segments.push(Object.freeze({segment:i,from:Object.freeze([...from]),to:Object.freeze([...to]),triangles:2*N,areaM2:areas[i],role:candidate?'primary-bore-candidate':'exterior-or-contact-unqualified'}));
 }
 return Object.freeze({kind,frame:kind==='station-pressure-tube'?'H1 port metres':'ship constructor metres',facets:N,triangleCount,volumeM3,massKg,materialId,assignmentBasis:'explicit-caller-assignment',temperatureK,specificHeatJKgK:cp,heatCapacityJK:massKg*cp,surfaceAreaM2,candidateBoreAreaM2,segments:Object.freeze(segments),surfaceAccommodation:null,completeH1Coverage:false,pressureAuthority:false,hardwareQualified:false,scope:'Two supported source shells only. Candidate bore area does not subtract attachments/coatings or prove gas accessibility. Material volume excludes all omitted hardware; no full assembly mass or applied inertia/heat-network update.'});
}
