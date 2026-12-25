import {Group,Mesh,MeshStandardMaterial,BufferGeometry,Float32BufferAttribute,Vector3} from 'three';
import * as T from 'three';
import {PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
import {PILOT_HATCH_LEAF_CONSTRUCTION as LEAF} from './PilotHatchLeafView.js';
const CylinderGeometry=T.ExactCylinderGeometry||T.CylinderGeometry;

/** Authored welded grab rails, not the still-unfinished lock drive. Hollow tubes
 * meet pads on each skin; interior doublers distribute the local mount loads.
 * Dimensions/metal/strength are prototype choices, not qualified hardware. */
export const PILOT_HATCH_GRIPS=Object.freeze({halfSpanM:.15,outerRadiusM:.014,innerRadiusM:.010,bendRadiusM:.035,gripOffsetM:.12,padRadiusM:.025,padDepthM:.013,doublerRadiusM:.04,doublerDepthM:.003,ringSegments:16,bendSegments:16});
const G=PILOT_HATCH_GRIPS,V=(x,y,z)=>new Vector3(x,y,z);

function railPath(side){
  const foot=H.thicknessM/2+G.padDepthM,bendZ=G.gripOffsetM-G.bendRadiusM,points=[],tangents=[];
  const add=(x,z,tx,tz)=>{points.push(V(x,0,side*z));tangents.push(V(tx,0,side*tz));};
  add(-G.halfSpanM,foot,0,1);add(-G.halfSpanM,bendZ,0,1);
  for(let i=1;i<=G.bendSegments;i++){const a=Math.PI-i*Math.PI/(2*G.bendSegments);add(-G.halfSpanM+G.bendRadiusM+G.bendRadiusM*Math.cos(a),bendZ+G.bendRadiusM*Math.sin(a),Math.sin(a),-Math.cos(a));}
  add(G.halfSpanM-G.bendRadiusM,G.gripOffsetM,1,0);
  for(let i=1;i<=G.bendSegments;i++){const a=Math.PI/2-i*Math.PI/(2*G.bendSegments);add(G.halfSpanM-G.bendRadiusM+G.bendRadiusM*Math.cos(a),bendZ+G.bendRadiusM*Math.sin(a),Math.sin(a),-Math.cos(a));}
  add(G.halfSpanM,foot,0,-1);return {points,tangents};
}

/** Closed air pocket inside a welded rail, for cold volume accounting only.
 * The actual annular tube ends meet solid pads: this bore does not communicate
 * with the passage. It shares the exact inner rings, including faceted bends.
 * The caller owns/disposes this temporary geometry; it is never rendered. */
export function createPilotGripTrappedBore(side){
  if(side!==-1&&side!==1)throw new RangeError('A real hatch side is required');
  const path=railPath(side),positions=[],indices=[],normal=V(0,1,0),plane=new Vector3(),n=G.ringSegments;
  for(let k=0;k<path.points.length;k++){plane.crossVectors(path.tangents[k],normal);for(let j=0;j<n;j++){const a=j*2*Math.PI/n,p=path.points[k].clone().addScaledVector(normal,G.innerRadiusM*Math.cos(a)).addScaledVector(plane,G.innerRadiusM*Math.sin(a));positions.push(p.x,p.y,p.z);}}
  for(let k=1;k<path.points.length;k++)for(let j=0;j<n;j++){const next=(j+1)%n,a=(k-1)*n+j,b=(k-1)*n+next,c=k*n+next,d=k*n+j;indices.push(a,b,d,b,c,d);}
  for(const k of[0,path.points.length-1]){const centre=positions.length/3;positions.push(...path.points[k].toArray());for(let j=0;j<n;j++){const a=k*n+j,b=k*n+(j+1)%n;if(k===0)indices.push(centre,b,a);else indices.push(centre,a,b);}}
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function tubeGeometry(path){
  const positions=[],indices=[],rings=[],normal=V(0,1,0),inPlane=new Vector3(),outward=new Vector3();
  for(let k=0;k<path.points.length;k++){
    const row=[];inPlane.crossVectors(path.tangents[k],normal);
    for(const radius of [G.outerRadiusM,G.innerRadiusM])for(let j=0;j<G.ringSegments;j++){
      const a=j*2*Math.PI/G.ringSegments,p=path.points[k].clone().addScaledVector(normal,radius*Math.cos(a)).addScaledVector(inPlane,radius*Math.sin(a));row.push(positions.length/3);positions.push(p.x,p.y,p.z);
    }rings.push(row);
  }
  const at=i=>new Vector3().fromArray(positions,i*3);
  function tri(a,b,c,hint){const pa=at(a),pb=at(b),pc=at(c);if(pb.sub(pa).cross(pc.sub(pa)).dot(hint)<0)[b,c]=[c,b];indices.push(a,b,c);}
  function quad(a,b,c,d,hint){tri(a,b,c,hint);tri(a,c,d,hint);}
  for(let k=1;k<rings.length;k++)for(let j=0;j<G.ringSegments;j++){
    const n=(j+1)%G.ringSegments;
    for(const inner of [false,true]){
      const offset=inner?G.ringSegments:0,a=rings[k-1][offset+j],b=rings[k-1][offset+n],c=rings[k][offset+n],d=rings[k][offset+j];
      outward.copy(at(a)).add(at(b)).add(at(c)).add(at(d)).multiplyScalar(.25).sub(path.points[k-1].clone().add(path.points[k]).multiplyScalar(.5));if(inner)outward.negate();quad(a,b,c,d,outward);
    }
  }
  for(const k of [0,rings.length-1])for(let j=0;j<G.ringSegments;j++){const n=(j+1)%G.ringSegments,hint=path.tangents[k].clone().multiplyScalar(k===0?-1:1);quad(rings[k][j],rings[k][n],rings[k][G.ringSegments+n],rings[k][G.ringSegments+j],hint);}
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

/** Geometry and hinge-local crew-envelope descriptors. The owner combines these
 * with hinge.localMovingParts in one closed-state registration. Presentation
 * updates/disposal never advance the mechanism or register duplicate physics.
 * Targets are body-frame surface points; no global Input context is bound. */
export function createPilotHatchGrips(model){
  if(!model?.rotation?.isQuaternion||!model?.pivot?.isVector3)throw new TypeError('A pilot hatch mechanism is required');
  const group=new Group();group.name='PilotHatchGrabRails';group.position.copy(model.pivot);
  const material=new MeshStandardMaterial({color:0xa6b2b4,metalness:.45,roughness:.46}),geometries=[],localMovingParts=[],contacts=[],targets=[];
  const add=(name,g,position)=>{const mesh=new Mesh(g,material);mesh.name=name;mesh.position.copy(position);group.add(mesh);geometries.push(g);return mesh;};
  for(const side of [-1,1]){
    const path=railPath(side);add(`hollow-grab-rail:${side}`,tubeGeometry(path),V(-H.hingeXM,0,0));
    for(let i=1;i<path.points.length;i++)localMovingParts.push({type:'capsule',name:`hatch-grip:${side}:${i}`,a:path.points[i-1].clone().add(V(-H.hingeXM,0,0)),b:path.points[i].clone().add(V(-H.hingeXM,0,0)),radius:G.outerRadiusM});
    for(const x of [-G.halfSpanM,G.halfSpanM]){
      const pad=new CylinderGeometry(G.padRadiusM,G.padRadiusM,G.padDepthM,64);pad.rotateX(Math.PI/2);const padZ=side*(H.thicknessM/2+G.padDepthM/2);add(`weld-pad:${side}:${x}`,pad,V(x-H.hingeXM,0,padZ));
      const doubler=new CylinderGeometry(G.doublerRadiusM,G.doublerRadiusM,G.doublerDepthM,64);doubler.rotateX(Math.PI/2);const doublerZ=side*(H.thicknessM/2-LEAF.skinM-G.doublerDepthM/2);add(`internal-doubler:${side}:${x}`,doubler,V(x-H.hingeXM,0,doublerZ));
      localMovingParts.push({type:'cyl',name:`hatch-grip-pad:${side}:${x}`,a:V(x-H.hingeXM,0,side*H.thicknessM/2),b:V(x-H.hingeXM,0,side*(H.thicknessM/2+G.padDepthM)),r:G.padRadiusM});
      contacts.push({side,x,padPlaneZ:side*H.thicknessM/2,tubePlaneZ:side*(H.thicknessM/2+G.padDepthM),doublerPlaneZ:side*(H.thicknessM/2-LEAF.skinM)});
    }
    targets.push({side,position:new Vector3(),normal:new Vector3(),local:V(-H.hingeXM,0,side*(G.gripOffsetM+G.outerRadiusM))});
  }
  const update=()=>{group.quaternion.copy(model.rotation);group.updateMatrix();for(const t of targets){t.position.copy(t.local).applyQuaternion(model.rotation).add(model.pivot);t.normal.set(0,0,t.side).applyQuaternion(model.rotation);}};update();let disposed=false;
  return {group,localMovingParts,contacts,targets,update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();geometries.forEach(g=>g.dispose());material.dispose();}};
}
