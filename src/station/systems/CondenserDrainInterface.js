import * as T from 'three';

/** Proposed drain interface derives clearance from the actual lower frame/shoe.
 * It does not qualify the separator outlet, pipe wall, seals or support forces. */
export function condenserDrainPort(g){
 if(g.userData.condenserDrainPort)return g.userData.condenserDrainPort.port;
 const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);},headers=g.children.filter(m=>m.name==='Closed cross-frame section').map(bounds),shoes=g.children.filter(m=>m.name==='Frame attachment shoe').map(bounds).filter(b=>b.min.x>0);
 if(headers.length!==2||shoes.length!==2)throw new Error('Condenser drain requires its actual frame/shoes');const bearingRadiusM=.035,lowerWebM=.020,cornerWebM=.025,bottom=Math.min(...headers.map(b=>b.max.y)),right=Math.min(...shoes.map(b=>b.min.x)),port=[right-bearingRadiusM-cornerWebM,bottom+bearingRadiusM+lowerWebM,-.30];
 g.userData.condenserDrainPort={port,bearingRadiusM,lowerWebM,cornerWebM,frameBottomY:bottom,shoeInnerX:right,fluidAndForceQualified:false};return port;
}
export function condenserDrainRoute(g){const p=condenserDrainPort(g);return[[0,-.70,.04],[0,-.76,.04],[p[0],-.76,.04],[p[0],-.76,p[2]],[...p]];}

/** Separate the condensate cross-run from the existing coolant/raw-water lanes.
 * The under-deck crossing stays forward of the observation window as before. */
export function condenserDrainRearRoute(a,b){
 if(!(a[2]<0&&b[2]>0))throw new Error('Condenser cross-run requires its actual port/starboard endpoints');
 return[a,[a[0],a[1],-1.65],[24.9,a[1],-1.65],[24.9,-9.3,-1.65],[24.9,-9.3,1.65],[24.9,b[1],1.65],[b[0],b[1],1.65],[...b]];
}
