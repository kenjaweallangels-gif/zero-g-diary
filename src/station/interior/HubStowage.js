import * as T from 'three';
import {offset} from './Mesh.js';
import {ff} from './Zone.js';
import {COL,pt,bag,boxSolid,handrail} from './Kit.js';
const V=(...a)=>new T.Vector3(...a),X=V(1,0,0);

/** Three retained logistics cassettes per de-spun end, replacing loose wall bags.
 * The1.5m axial transit radius and rotating collar are reserved, not storage volume.
 * CTB IDs use the shared built-object registry; contents/retrieval are not simulated. */
export function hubStowage(K,x,wallRadius){
 const records=[];
 for(let k=0;k<3;k++){
  const phi=k*Math.PI*2/3+Math.PI/6,c=Math.cos(phi),s=Math.sin(phi),normal=V(0,-c,-s);
  const F=ff(V(x,2.85*c,2.85*s),normal,X),W=K.W;
  // Loaded closed pouch, backed by a formed tray and four captive edge rails.
  bag(K,offset(F,0,0,.3),1.00,1.35,.50,k===1?'w':'ctb');
  W.box('metal',offset(F,0,0,-.015),1.15,1.50,.03,COL.dark);
  for(const side of [-1,1]){
   W.box('metal',offset(F,side*.56,0,.28),.03,1.50,.59,COL.alu);
   W.box('metal',offset(F,0,side*.735,.28),1.15,.03,.59,COL.alu);
  }
  // Four triangulated brackets terminate on the actual stationary pressure wall.
  // Their feet lie within the static end section, never in the collar's travel.
  for(const a of [-.45,.45])for(const b of [-.57,.57]){
   const rear=pt(F,a,b,-.035),foot=rear.clone(),rho=Math.hypot(foot.y,foot.z),angle=Math.atan2(foot.z,foot.y),facet=Math.round(angle/(Math.PI/8))*Math.PI/8;
   const wall=wallRadius*Math.cos(Math.PI/16)/Math.cos(angle-facet);
   foot.y*=wall/rho;foot.z*=wall/rho;
   W.tube('metal',[rear,foot],.025,8,COL.alu);
   K.solids.push({type:'capsule',a:rear.clone(),b:foot.clone(),radius:.025,name:'hub cassette wall bracket'});
   const brace=pt(F,a,b>0?.72:-.72,-.035);
   W.tube('metal',[brace,foot],.02,8,COL.alu);
   K.solids.push({type:'capsule',a:brace.clone(),b:foot.clone(),radius:.02,name:'hub cassette diagonal brace'});
   const toward=foot.clone().addScaledVector(normal,.035);
   W.tube('metal',[foot,toward],.07,12,COL.dark);
  }
  K.solids.push(boxSolid(offset(F,0,0,.28),.575,.75,.315,'hub retained logistics cassette'));
  handrail(K,pt(F,-.56,-.48,.60),pt(F,-.56,.48,.60),normal,COL.rail,.04);
  records.push({x,phi,frontRadiusM:2.21,halfAxialM:.575,capacityEnvelopeM3:1*1.35*.5});
 }
 return records;
}
