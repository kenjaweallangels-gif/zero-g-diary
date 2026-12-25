import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {STACK_MOUNT_PORTS} from './ElectrolysisStackMounts.js';

// Authored nominal hardware only; threads, preload, stack seals and forces remain open.
const faceToStack=()=>new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0));
function stackGeometry(raw,kind){raw.applyMatrix4(faceToStack());const geometry=new T.BufferGeometry().copy(raw);raw.dispose();geometry.userData.stackClosure={kind,boreRadiusM:.0125,threadAndPreloadQualified:false};return geometry;}
function nutBlank(){
 const shape=new T.Shape(),radius=.04/Math.sqrt(3);for(let i=0;i<6;i++){const a=i*Math.PI/3,x=radius*Math.cos(a),y=radius*Math.sin(a);if(i)shape.lineTo(x,y);else shape.moveTo(x,y);}shape.closePath();
 const hole=new T.Path();hole.absarc(0,0,.0125,0,2*Math.PI,true);shape.holes.push(hole);const raw=new T.ExtrudeGeometry(shape,{depth:.014,bevelEnabled:false,curveSegments:16});raw.translate(0,0,-.007);return stackGeometry(raw,'unthreaded-nut-blank');
}
function washerBlank(){const shape=new T.Shape(),hole=new T.Path();shape.absarc(0,0,.026,0,2*Math.PI,false);hole.absarc(0,0,.0125,0,2*Math.PI,true);shape.holes.push(hole);const raw=new T.ExtrudeGeometry(shape,{depth:.002,bevelEnabled:false,curveSegments:16});raw.translate(0,0,-.001);return stackGeometry(raw,'washer');}
export function buildElectrolysisStackClosure(B,g){
 for(const side of[-1,1]){
  const end=B.mesh(g,stackGeometry(portedPlate(.84,.36,.06,[-.31,.31].flatMap(x=>[-.13,.13].map(y=>({x,y,r:.0125}))).concat(STACK_MOUNT_PORTS),{radius:.015}),'endplate'),B.mats.paint,'Compressed stack endplate');end.position.set(side*.38,-.03,-.12);
  for(const y of[-.34,.28])for(const z of[-.25,.01]){
   B.mesh(g,washerBlank(),B.mats.steel,'Electrolysis tie rod nominal washer').position.set(side*.411,y,z);
   B.mesh(g,nutBlank(),B.mats.steel,'Electrolysis tie rod unthreaded nut blank').position.set(side*.419,y,z);
  }
 }
}
