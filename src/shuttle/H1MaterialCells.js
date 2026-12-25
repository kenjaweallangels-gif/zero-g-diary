import {createFacetedMaterialCells} from './FacetedMaterialCells.js';
import {H1_TRANSFER as M,H1_TRANSFER_RING_PARTS,h1OuterProfile} from '../station/parts/H1Transfer.js';

/** Convex positive volume of the seven actual H1 transfer-part meshes, in port
 * coordinates. This differs from the deliberately broader legacy EVA proxy.
 * MLI geometry does not imply rigid MLI material response. Other port fittings,
 * station inner hatch, pressure authority, manifold/forces and App remain open. */
export function createH1MaterialCells(){
  const cells=[],outer=h1OuterProfile(),facets=M.facets,phaseRad=-Math.PI/facets;
  for(let i=1;i<M.inner.length;i++)cells.push(...createFacetedMaterialCells({id:`h1:pressure-tube:${i-1}`,facets,phaseRad,inner0:M.inner[i-1][0],inner1:M.inner[i][0],outer0:outer[i-1][0],outer1:outer[i][0],z0:M.inner[i-1][1],z1:M.inner[i][1],outerZ0:outer[i-1][1],outerZ1:outer[i][1],metadata:Object.freeze({part:'pressure-tube',material:'hullWhite',segment:i-1})}));
  for(const p of H1_TRANSFER_RING_PARTS)cells.push(...createFacetedMaterialCells({id:`h1:${p.name}`,facets,phaseRad,inner0:p.inner,inner1:p.inner,outer0:p.outer,outer1:p.outer,z0:p.z0,z1:p.z1,metadata:Object.freeze({part:p.name,material:p.material})}));
  return{cells,volumeM3:cells.reduce((s,c)=>s+c.volumeM3,0),pointBytes:cells.reduce((s,c)=>s+c.support.points.byteLength,0),scope:'Positive volume of seven transfer meshes only. Legacy EVA proxy unchanged. No port fittings/inner door or response/dynamics installation.'};
}
