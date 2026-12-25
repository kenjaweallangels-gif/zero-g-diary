import * as T from 'three';

/** Proposed lower coolant interface. Keep a20mm web beyond the actual35mm
 * bearing envelope; this locates geometry only, not a pressure/strength rating. */
export function lowerTankFeedthrough(g){
 if(g.userData.lowerTankFeedthrough)return g.userData.lowerTankFeedthrough.port;
 const headers=g.children.filter(m=>m.name==='Closed cross-frame section');if(headers.length!==2)throw new Error('Accumulator port requires its real frame');
 const boxes=headers.map(m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);}),bottom=Math.min(...boxes.map(b=>b.max.y)),bearingRadiusM=.012+.005+.018,webM=.020,port=[.35,bottom+bearingRadiusM+webM,-.31];
 g.userData.lowerTankFeedthrough={port,bearingRadiusM,webM,frameBottomY:bottom,pressureAndForceQualified:false};return port;
}
// Preserve the already authored accumulator metadata and callers exactly.
export function accumulatorFeedthrough(g){const port=lowerTankFeedthrough(g);g.userData.accumulatorFeedthrough=g.userData.lowerTankFeedthrough;return port;}

/** Nominal axial foot between the real sheet face and retaining strap extremum.
 * Its tangent strap contact is not a qualified curved saddle or force joint. */
export function accumulatorVesselFoot(g,strap,y){
 const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);},rear=bounds(g.userData.backplate).max.z,front=bounds(strap).min.z;
 if(!(front>rear))throw new Error('Accumulator foot requires a positive actual sheet-to-vessel gap');
 return{position:[0,y,(rear+front)/2],size:[.08,.06,front-rear]};
}

