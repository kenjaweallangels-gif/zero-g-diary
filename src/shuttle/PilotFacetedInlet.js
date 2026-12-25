import {BufferGeometry,Float32BufferAttribute} from 'three';
import {PilotFacetedMaterial} from './PilotFacetedMaterial.js';

/** Cold curtain between an actual planar annular cap and an actual front rim.
 * The two materials must have registered same-phase authored facets. This
 * removes a nominal-plane mismatch; it does not qualify the rest of the domain,
 * material contacts, coordinate precision or moving geometry. */
export function createFacetedMolecularInlet({lowerMaterial,lowerProfileEdge,upperMaterial,upperProfileEdge,upperParameter=0}={}){
 if(!(lowerMaterial instanceof PilotFacetedMaterial)||!(upperMaterial instanceof PilotFacetedMaterial)||![0,1].includes(upperParameter))throw new RangeError('Registered lower cap and upper rim required');
 const lower=lowerMaterial.writeSnapshot(),upper=upperMaterial.writeSnapshot(),n=lower.registration.facets,phaseRad=lower.registration.phaseRad;
 if(upper.registration.facets!==n||upper.registration.phaseRad!==phaseRad)throw new RangeError('Mismatched curtain facet phase/count');
 const edge=(s,i)=>{if(!Number.isInteger(i)||i<0||i>=s.profile.length)throw new RangeError('Invalid registered profile edge');return[s.profile[i],s.profile[(i+1)%s.profile.length]];};
 const [a,b]=edge(lower,lowerProfileEdge),up=edge(upper,upperProfileEdge),corner=up[upperParameter],band=lower.registration.vertexToleranceM+upper.registration.vertexToleranceM;
 if(a[1]!==b[1]||up[0][1]!==up[1][1]||corner[1]<=a[1])throw new RangeError('Curtain requires ordered planar front boundaries');
 const inner=Math.min(a[0],b[0]),outer=Math.max(a[0],b[0]),nominalMargin=Math.min(corner[0]-inner,outer-corner[0]),roundoff=128*Number.EPSILON*Math.max(1,...a.map(Math.abs),...b.map(Math.abs),...corner.map(Math.abs));
 // The rim lies well within the cap's radial material, never on its unknown
 // contact boundary. Registration bands bound radial and coordinate error.
 if(nominalMargin<=2*band+roundoff)throw new RangeError('Rim does not attach within the registered cap material');
 const caps=lower.triangles.filter(t=>t.profileEdge===lowerProfileEdge),rims=upper.triangles.filter(t=>t.profileEdge===upperProfileEdge),zValues=new Set(caps.flatMap(t=>t.vertices.map(p=>p[2]))),points=new Map();
 if(zValues.size!==1)throw new RangeError('Actual lower cap is not exactly planar in the transport frame');
 for(const t of rims)for(let i=0;i<3;i++)if(t.parameter[i]===upperParameter){const p=t.vertices[i];points.set(p.join(','),p);}
 if(points.size!==n)throw new RangeError('Actual rim does not have one shared vertex per facet');
 const sorted=[...points.values()].sort((p,q)=>Math.atan2(p[1],p[0])-Math.atan2(q[1],q[0]));
 const phase=phaseRad-Math.PI/n,angularDistance=p=>Math.abs(Math.atan2(Math.sin(Math.atan2(p[1],p[0])-phase),Math.cos(Math.atan2(p[1],p[0])-phase)));
 let first=0;for(let i=1;i<n;i++)if(angularDistance(sorted[i])<angularDistance(sorted[first]))first=i;
 const ring=[...sorted.slice(first),...sorted.slice(0,first)],lowerZ=[...zValues][0],upperZ=ring[0][2];
 if(ring.some(p=>p[2]!==upperZ)||!(upperZ>lowerZ))throw new RangeError('Actual rim is not an ordered planar boundary');
 const positions=[];let area=0;
 for(let i=0;i<n;i++){
  const u=ring[i],v=ring[(i+1)%n],lo=[u[0],u[1],lowerZ],next=[v[0],v[1],lowerZ];
  positions.push(...lo,...next,...v,...lo,...v,...u);area+=Math.hypot(v[0]-u[0],v[1]-u[1])*(upperZ-lowerZ);
 }
 // Current transport copies float32 vertices. Refuse silent rerounding of the
 // boundary we just joined; all supplied registered corners must survive it.
 if(positions.some(x=>Math.fround(x)!==x))throw new RangeError('Joined inlet exceeds current transport coordinate precision');
 const geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(positions,3));
 return{geometry,registration:Object.freeze({model:'actual-cap-to-rim-curtain',facets:n,phaseRad,lowerId:lower.registration.id,upperId:upper.registration.id,lowerProfileEdge,upperProfileEdge,upperParameter,lowerZM:lowerZ,upperZM:upperZ,nominalLowerZM:a[1],nominalUpperZM:corner[1],nominalCapRadialMarginM:nominalMargin,combinedRegistrationBandM:band,inletAreaM2:area,gasDomainQualified:false,physicalQualified:false})};
}
