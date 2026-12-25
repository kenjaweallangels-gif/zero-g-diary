import {H1_TRANSFER,H1_TRANSFER_RING_PARTS,h1OuterProfile} from '../station/parts/H1Transfer.js';
import {PILOT_NECK_MATERIAL} from './PilotCabinShell.js';
import {CoaxialMaterialBoundary} from './CoaxialMaterialBoundary.js';

/** Component-only boundaries. Tube/neck end closures may be internal to OTHER
 * station/craft parts and cannot be assumed to be global exposed contact faces. */
export function createH1MaterialBoundary(){
  const inner=H1_TRANSFER.inner,outer=h1OuterProfile(),profiles=[];
  for(let i=1;i<inner.length;i++)profiles.push({id:'pressure-tube:'+(i-1),material:'hullWhite',points:[inner[i-1],outer[i-1],outer[i],inner[i]]});
  for(const p of H1_TRANSFER_RING_PARTS)profiles.push({id:p.name,material:p.material,points:[[p.inner,p.z0],[p.outer,p.z0],[p.outer,p.z1],[p.inner,p.z1]]});
  return new CoaxialMaterialBoundary({profiles,facets:H1_TRANSFER.facets,phaseRad:-Math.PI/H1_TRANSFER.facets});
}
export function createPilotNeckMaterialBoundary(){
  // An owner key, not an inferred density/friction law from a render material.
  const p=PILOT_NECK_MATERIAL,profiles=p.bands.map((b,i)=>({id:'neck:'+i,material:'pilot-pressure-wall',points:[[b.innerApothemM,b.frontZM],[b.outerApothemM,b.frontZM],[b.outerApothemM,b.rearZM],[b.innerApothemM,b.rearZM]]}));
  return new CoaxialMaterialBoundary({profiles,facets:p.facets,phaseRad:p.phaseRad});
}
