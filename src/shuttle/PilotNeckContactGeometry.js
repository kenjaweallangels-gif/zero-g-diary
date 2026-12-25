import {createFacetedMaterialCells} from './FacetedMaterialCells.js';
import {PILOT_NECK_MATERIAL as M} from './PilotCabinShell.js';

/** Positive convex MATERIAL cells, not the convex hull of the hollow neck.
 * The actual three annular bands include the axial seal groove. Internal
 * band/facet boundaries must be merged by a future union contact manifold.
 * Only the straight neck up to the outer shoulder is represented here. */
export function createPilotNeckContactGeometry(){
  const cells=[];for(let band=0;band<M.bands.length;band++){const p=M.bands[band];cells.push(...createFacetedMaterialCells({id:`neck:${band}`,facets:M.facets,phaseRad:M.phaseRad,inner0:p.innerApothemM,inner1:p.innerApothemM,outer0:p.outerApothemM,outer1:p.outerApothemM,z0:p.frontZM,z1:p.rearZM,metadata:Object.freeze({band,profile:p})}));}
  return{cells,profile:M,volumeM3:cells.reduce((s,c)=>s+c.volumeM3,0),pointBytes:cells.reduce((s,c)=>s+c.support.points.byteLength,0),scope:'Straight neck material only; no shoulder/body/windows, hatch/seal cord, force manifold or App installation.'};
}
