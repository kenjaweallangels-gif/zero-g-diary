import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {sorbentLowerNeckGeometry} from './SorbentCanisterShell.js';
import {closedPipeWall} from './ClosedPipeWall.js';

export const SORBENT_SELECTOR_SHAFT=Object.freeze([[.32,-.62,-.235],[.32,-.62,.02],[.40,-.62,.02],[.40,.30,.085]].map(p=>Object.freeze(p)));
const shaftZAt=y=>{const a=SORBENT_SELECTOR_SHAFT.at(-2),b=SORBENT_SELECTOR_SHAFT.at(-1);return a[2]+(y-a[1])*(b[2]-a[2])/(b[1]-a[1]);};

/** Proposed hollow selector housing and actual lower branch material. Existing
 * logical selection is retained; pressure-driven valves/seals/actuation/torque
 * and gas inventory are not supplied by this static housing. */
export function buildSorbentSelectorHousing(B,g){
 const M=B.mats,w=.72,h=.14,d=.13,t=.003,y=-.62,z=-.285,inner=w-2*t;
 for(const side of[-1,1]){
  B.box(g,[side*(w-t)/2,y,z],[t,h,d],M.paint,'Sorbent selector housing X wall');
  const face=B.mesh(g,portedPlate(inner,h,t,side<0?[{x:0,y:0,r:.0465}]:[{x:.32,y:0,r:.0105}],{radius:0}),M.paint,'Sorbent selector housing Z wall');face.position.set(0,y,z+side*(d-t)/2);
  const horizontal=B.mesh(g,portedPlate(inner,d-2*t,t,side<0?[-.22,.22].map(x=>({x,y:0,r:.01325})):[],{radius:0}),M.paint,'Sorbent selector housing Y wall');horizontal.position.set(0,y+side*(h-t)/2,z);horizontal.rotation.x=Math.PI/2;
 }
 for(const x of[-.22,.22]){
  const neck=B.mesh(g,sorbentLowerNeckGeometry(),M.steel,'Sorbent matched lower reducer neck');neck.position.set(x,0,-.12);
  const tube=B.pipe(g,[[x,-.69,z],[x,-.748,z],[x,-.748,-.12],[x,-.67,-.12]],.013,M.steel,'Sorbent lower branch to matched neck',{precise:true,bendLimit:.03}),outer=tube.geometry;
  tube.geometry=closedPipeWall(outer,.0105);B.geometries.add(tube.geometry);B.geometries.delete(outer);outer.dispose();
 }
 const plate=g.userData.backplate;if(!plate)throw new Error('Selector housing needs actual backplate');plate.updateMatrix();plate.geometry.computeBoundingBox();const front=plate.geometry.boundingBox.clone().applyMatrix4(plate.matrix).max.z,rear=z-d/2;
 if(!(rear>front))throw new Error('Selector rear would intersect retained backplate');for(const x of[-.30,.30])B.box(g,[x,y,(front+rear)/2],[.04,.08,rear-front],M.metal,'Sorbent selector support to actual backplate');
 B.box(g,[-.08,-.64,0],[.48,.12,.020],M.paint,'Sorbent selector readout support panel');
 for(const x of[-.30,.14])B.box(g,[x,-.64,(-.22-.010)/2],[.020,.040,.210],M.metal,'Sorbent selector readout standoff');
 g.userData.selectorHousing={outerBoundsM:[[-w/2,y-h/2,z-d/2],[w/2,y+h/2,z+d/2]],wallThicknessM:t,mainInletRadiusM:.0465,lowerBranchInnerRadiusM:.0105,physicalValveActuationQualified:false,pressureAndHoldUpQualified:false,sealsQualified:false,supportForcesQualified:false};
}

/** Existing logical lever/shaft remain separate from a pressure/torque model.
 * Retain actual lever placement, with a conservative full-travel front slot. */
export function buildSorbentCommandHousing(B,g,p){
 const t=.003,M=B.mats,w=.08,h=.12,d=.06,c=[p[0],p[1]+.02,p[2]-.02],plate=g.userData.backplate;
 for(const side of[-1,1]){
  B.box(g,[c[0]+side*(w-t)/2,c[1],c[2]],[t,h,d],M.dark,'Sorbent selector command housing X wall');
  const horizontal=B.mesh(g,portedPlate(w-2*t,d,t,side<0?[{x:0,y:shaftZAt(c[1]-h/2)-c[2],r:.014}]:[],{radius:0}),M.dark,'Sorbent selector command housing Y wall');horizontal.position.set(c[0],c[1]+side*(h-t)/2,c[2]);horizontal.rotation.x=Math.PI/2;
  let geometry;
  if(side<0)geometry=portedPlate(w-2*t,h-2*t,t,[],{radius:0});
  else{const shape=new T.Shape([new T.Vector2(-.037,-.057),new T.Vector2(.037,-.057),new T.Vector2(.037,.057),new T.Vector2(-.037,.057)]);shape.closePath();const hole=new T.Path([new T.Vector2(-.0175,-.041),new T.Vector2(-.0175,.042),new T.Vector2(.0175,.042),new T.Vector2(.0175,-.041)]);hole.closePath();shape.holes.push(hole);geometry=new T.ExtrudeGeometry(shape,{depth:t,steps:1,bevelEnabled:false});geometry.translate(0,0,-t/2);}
  const face=B.mesh(g,geometry,M.dark,'Sorbent selector command housing Z wall');face.position.set(c[0],c[1],c[2]+side*(d-t)/2);
 }
 const upright=g.children.find(m=>m.name==='Returned load frame upright'&&m.position.x>0);if(!upright||!plate)throw new Error('Command housing needs actual right structural frame');upright.updateMatrix();upright.geometry.computeBoundingBox();const frame=upright.geometry.boundingBox.clone().applyMatrix4(upright.matrix),right=c[0]+w/2;
 for(const y of[p[1]-.015,p[1]+.060])B.box(g,[(right+frame.min.x)/2,y,.065],[frame.min.x-right,.015,.020],M.metal,'Sorbent selector command bridge to right upright');
}

export function buildSorbentShaftBearings(B,g){
 const upright=g.children.find(m=>m.name==='Returned load frame upright'&&m.position.x>0);if(!upright)throw new Error('Selector bearing needs actual right upright');upright.updateMatrix();upright.geometry.computeBoundingBox();const frame=upright.geometry.boundingBox.clone().applyMatrix4(upright.matrix);
 for(const y of[-.5,.21]){const z=shaftZAt(y),bearing=B.mesh(g,portedPlate(.04,.06,.045,[{x:0,y:0,r:.012}],{radius:0}),B.mats.metal,'Selector shaft bearing mounted on frame');bearing.position.set(.4,y,z);bearing.rotation.x=Math.PI/2;B.box(g,[(.42+frame.min.x)/2,y,z-.014],[frame.min.x-.42,.025,.018],B.mats.metal,'Sorbent selector shaft bearing bridge');}
}
