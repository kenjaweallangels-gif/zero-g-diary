import * as T from 'three';
const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);};
function sheetFront(g){if(!g.userData.fitMountingPanel||!g.userData.backplate)throw new Error('Passive support requires actual fitted mounting sheet');return bounds(g.userData.backplate).max.z;}
/** Closed support material meets the actual sheet; preserve the old front unless
 * an explicit receiving face replaces its old penetration. No joint force model. */
export function passiveMountingBox(g,p,size,{frontPartName}={}){
 const rear=sheetFront(g),target=frontPartName?g.children.find(m=>m.isMesh&&m.name===frontPartName):null;
 if(frontPartName&&!target)throw new Error('Missing passive support receiving material');
 const front=target?bounds(target).min.z:p[2]+size[2]/2;if(!(front>rear))throw new Error('No positive passive mounting depth');
 return {position:[p[0],p[1],(rear+front)/2],size:[size[0],size[1],front-rear]};
}
/** Four proposed closed posts touch the actual flat rear of the retained pad.
 * They are neither fasteners nor accepted structural/restraint hardware. */
export function buildPassivePadStandoffs(B,g,targetName,positions){
 const target=g.children.find(m=>m.isMesh&&m.name===targetName);if(!target)throw new Error('Missing retained passive pad');
 const rear=sheetFront(g),front=bounds(target).min.z;if(!(front>rear))throw new Error('No positive passive pad support gap');
 for(const[x,y]of positions){const m=B.box(g,[x,y,(rear+front)/2],[.06,.06,front-rear],B.mats.metal,'Closed passive pad standoff to actual sheet');m.userData.passiveSupport={targetName,sheetFrontZ:rear,receiverRearZ:front,fastenersAndStrengthQualified:false};}
}
