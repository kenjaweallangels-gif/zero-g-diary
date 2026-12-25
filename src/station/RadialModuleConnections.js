import * as T from 'three';
import {MODULE_SKIN_REFERENCE} from './parts/PortedModuleShell.js';
// Only the seven existing open interior routes. Sealed/retired/external ports
// keep their present covers until their own interface and hatch gates are met.
export const RADIAL_MODULE_CONNECTIONS=Object.freeze([
 ['node1','+z','airlockE'],['node1','-y','cupola'],['node2','+z','hab1'],['node2','-z','greenhouse'],['node2','+y','spine'],['node3','+z','medical'],['node3','-y','stowage'],
].map(([node,side,to])=>Object.freeze({node,side,to})));
export const RADIAL_STUB=Object.freeze({outerRadiusM:1.35,wallRadialThicknessM:MODULE_SKIN_REFERENCE.thicknessM,lengthM:1.9,centreInsetM:.4});
const dirs={'+y':[0,1,0],'-y':[0,-1,0],'+z':[0,0,1],'-z':[0,0,-1]};
export function nodeRadialPorts(hull,sides){
 return Object.freeze(RADIAL_MODULE_CONNECTIONS.filter(c=>c.node===hull.name).map(c=>{
  if(!sides.includes(c.side))throw Error('Open radial connection has no authored stub');
  const theta=hull.thetaFor(new T.Vector3(...dirs[c.side])),radius=RADIAL_STUB.outerRadiusM-RADIAL_STUB.wallRadialThicknessM;
  return Object.freeze({id:`${hull.name}:radial:${c.side}`,role:'radial',type:'disc',side:c.side,to:c.to,t:0,theta,r:radius,cutRadius:radius,c:hull.point(0,theta,hull.r),n:hull.normal(theta)});
 }));
}
