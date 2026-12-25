import * as T from 'three';
import {MeshWriter} from '../interior/Mesh.js';
import {hatchDoorRound} from '../interior/Kit.js';
import {roundHatchSupport,hatchLeafCollider} from '../interior/RoundHatchSupport.js';
import {H1_HATCH as H} from './H1HatchModel.js';
import {createH1HatchFrameParts,h1FrameCollider} from './H1HatchInterface.js';

/** Geometry stays in the existing hub end-frame; all moving solids share the
 * same hinge transform as the render group. The outer port plug is separate. */
export function createH1HatchAssembly({atlas,lite=false,detail=1}){
 // One fixed structural discretisation keeps the face/gland/seal mating under LOD.
 const fixedWriter=new MeshWriter(1),leafWriter=new MeshWriter(1);
 const K={W:leafWriter,T:atlas,lite,detail,set:''},centre=new T.Matrix4().makeTranslation(-H.reach,0,H.leafOffsetZ);
 hatchDoorRound(K,centre,H.leafRadius+.01,{hollow:true});
 const leafSolid=hatchLeafCollider(K,centre,H.leafRadius),fixedSolids=[h1FrameCollider()],movingSolids=[leafSolid],parts=roundHatchSupport({radius:H.leafRadius,reach:H.reach,frameOuter:H.radius+.13,segments:leafWriter.seg(32,5)});
 const frameParts=createH1HatchFrameParts();for(const p of frameParts)fixedWriter.geometry('metal',new T.Matrix4(),p.geometry,0x9b9f97);
 for(const part of parts){
  const M=new T.Matrix4().makeTranslation(...part.position);if(part.rotation)M.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...part.rotation)));
  (part.frame==='leaf'?leafWriter:fixedWriter).geometry('metal',M,part.geometry,0xa1aaad);
  part.geometry.computeBoundingBox();const b=part.geometry.boundingBox;
  const c={type:'box',name:'H1 '+part.name,center:b.getCenter(new T.Vector3()).applyMatrix4(M),halfSize:b.getSize(new T.Vector3()).multiplyScalar(.5),quaternion:new T.Quaternion().setFromRotationMatrix(M)};
  (part.frame==='leaf'?movingSolids:fixedSolids).push(c);
 }
 // Bridge the5mm stand-off between the reused hinge feet and the actual hub liner.
 for(const y of [-.25,.25]){const center=new T.Vector3(H.radius+.13+.075,y,.0125);fixedWriter.box('metal',new T.Matrix4().setPosition(center),.12,.13,.005,0xa1aaad);fixedSolids.push({type:'box',name:'H1 supported hinge-foot pad',center,halfSize:new T.Vector3(.06,.065,.0025),quaternion:new T.Quaternion()});}
 const geos={fixed:fixedWriter.build(),leaf:leafWriter.build()};
 return{geos,frameParts,fixedSolids,movingSolids,hinge:new T.Vector3(H.reach,0,H.hingeZ),sweepRadiusM:H.reach+Math.hypot(H.leafRadius,.18)+.05};
}
