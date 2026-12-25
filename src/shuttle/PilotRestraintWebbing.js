import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';
import {PilotRestraintBuckle,createPilotRestraintBuckle,PILOT_BUCKLE as B} from './PilotRestraintBuckle.js';
import {PILOT_RESTRAINT_MOUNT as M} from './PilotRestraintMounts.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=x=>Math.max(-1,Math.min(1,x));
export const PILOT_RETURN_SECTION=Object.freeze({outerHalfDepthM:.0024,tapeM:M.tapeM,centreM:.0024+M.tapeM/2});
// Reuse the qualified finite-width construction in separately scoped fittings.
export {aroundSphere as routeWebbingAroundSphere,ribbon as createWebbingRibbon,returnLoop as createTongueReturnLoop};
function aroundSphere(start,end,centre,radius,startTangent,endTangent){
 const a=start.clone().sub(centre),b=end.clone().sub(centre),ra=a.length(),rb=b.length();if(ra<=radius||rb<=radius)throw new RangeError('Webbing endpoint lies inside the clearance sphere');
 a.divideScalar(ra);b.divideScalar(rb);const angle=Math.acos(clamp(a.dot(b))),alpha=Math.acos(radius/ra),beta=Math.acos(radius/rb),points=[];
 const curve=(p0,p1,t0,t1)=>{const handle=Math.min(.060,p0.distanceTo(p1)*.4),a=p0.clone().addScaledVector(t0,handle),b=p1.clone().addScaledVector(t1,-handle);for(let i=1;i<=40;i++){const u=i/40,v=1-u;points.push(p0.clone().multiplyScalar(v**3).addScaledVector(a,3*v*v*u).addScaledVector(b,3*v*u*u).addScaledVector(p1,u**3));}};
 if(angle<=alpha+beta){curve(start,end,startTangent,endTangent);return points;}
 const axis=new T.Vector3().crossVectors(a,b);if(axis.lengthSq()<1e-12)throw new RangeError('Ambiguous antipodal webbing route');axis.normalize();const rotation=new T.Quaternion(),entry=a.clone().applyQuaternion(rotation.setFromAxisAngle(axis,alpha)).multiplyScalar(radius).add(centre),exit=b.clone().applyQuaternion(rotation.setFromAxisAngle(axis,-beta)).multiplyScalar(radius).add(centre);
 curve(start,entry,startTangent,entry.clone().sub(start).normalize());const sweep=angle-alpha-beta,count=Math.max(2,Math.ceil(sweep/.025));for(let i=1;i<=count;i++)points.push(a.clone().applyQuaternion(rotation.setFromAxisAngle(axis,alpha+sweep*i/count)).multiplyScalar(radius).add(centre));curve(exit,end,end.clone().sub(exit).normalize(),endTangent);return points;
}

/** Closed finite-width ribbon on an authored centreline. Parallel transport plus
 * distributed endpoint twist preserves actual clamp/slot orientations. This is
 * a STATIC rest-shape builder; it does not stretch or animate a cloth inventory. */
function ribbon(points,startWidth,endWidth,prefixCount,bodyCentre,bodyRadius){
 const count=points.length,tangents=[],widths=[],lengths=[0],turn=new T.Quaternion();let length=0;
 for(let i=0;i<count;i++){if(i){length+=points[i].distanceTo(points[i-1]);lengths.push(length);}const tangent=i===0?points[1].clone().sub(points[0]):i>=count-2?points.at(-1).clone().sub(points.at(-2)):points[i+1].clone().sub(points[i-1]);if(tangent.lengthSq()<1e-14)throw new RangeError('Degenerate webbing segment');tangents.push(tangent.normalize());}
 widths.push(startWidth.clone().addScaledVector(tangents[0],-startWidth.dot(tangents[0])).normalize());for(let i=1;i<count;i++)widths.push(widths[i-1].clone().applyQuaternion(turn.setFromUnitVectors(tangents[i-1],tangents[i])).normalize());
 const target=endWidth.clone().addScaledVector(tangents.at(-1),-endWidth.dot(tangents.at(-1))).normalize(),cross=new T.Vector3().crossVectors(widths.at(-1),target),twist=Math.atan2(tangents.at(-1).dot(cross),clamp(widths.at(-1).dot(target))),begin=lengths[prefixCount-1],finish=lengths[count-2],positions=[],uv=[],index=[],normal=V();
 for(let i=0;i<count;i++){let u=Math.max(0,Math.min(1,(lengths[i]-begin)/Math.max(1e-9,finish-begin)));u=u*u*u*(10+u*(-15+6*u));widths[i].applyQuaternion(turn.setFromAxisAngle(tangents[i],twist*u));
  // A clear centreline alone cannot qualify a40mm band. Near the convex proxy
  // its transverse direction follows the body's tangent plane; the remote fixed
  // clamp and final tongue land retain their authored width orientation.
  const radial=points[i].clone().sub(bodyCentre),gap=radial.length()-bodyRadius,side=new T.Vector3().crossVectors(tangents[i],radial);
  if(i>=prefixCount&&i<count-2&&gap<.045&&side.lengthSq()>1e-12){side.normalize();if(side.dot(widths[i-1])<0)side.negate();let weight=Math.max(0,Math.min(1,(.045-gap)/.020));weight=weight*weight*(3-2*weight);widths[i].applyQuaternion(new T.Quaternion().identity().slerp(turn.setFromUnitVectors(widths[i],side),weight));}
  if(i&&widths[i].dot(widths[i-1])<0)widths[i].negate();normal.crossVectors(tangents[i],widths[i]).normalize();for(const [w,h]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const p=points[i].clone().addScaledVector(widths[i],w*M.tapeWidth/2).addScaledVector(normal,h*M.tapeM/2);positions.push(p.x,p.y,p.z);uv.push((w+1)/2,lengths[i]/.0768);}}
 // Opposite skins need matching geometric diagonals. Opposite diagonal choices
 // can make twisted, very thin triangulated skins cut through one another even
 // when every section and the centreline are individually clear.
 for(let i=0;i<count-1;i++)for(let j=0;j<4;j++){const k=(j+1)%4,a=i*4+j,b=(i+1)*4+j,c=(i+1)*4+k,d=i*4+k;if(j<2)index.push(a,c,b,a,d,c);else index.push(a,d,b,d,c,b);}index.push(0,2,1,0,3,2);const last=(count-1)*4;index.push(last,last+1,last+2,last,last+2,last+3);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(index);geometry.computeVertexNormals();geometry.userData.webbing={widthM:M.tapeWidth,thicknessM:M.tapeM,centrelineM:length,points:points.map(p=>p.toArray()),staticRestShape:true};return geometry;
}
function rounded(w,h,r){const p=[];for(let corner=0;corner<4;corner++){const angle=corner*Math.PI/2,cx=(corner===0||corner===3?1:-1)*(w/2-r),cy=(corner<2?1:-1)*(h/2-r);for(let j=0;j<=16;j++){const a=angle+j*Math.PI/32;p.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}}return p;}
function returnLoop(){
 // A closed sewn-return rest shape around the ACTUAL8x2mm tongue crossbar.
 // Inner clearance0.2mm, thickness1.2mm,40mm wide; stitching forces are open.
 const shape=new T.Shape(rounded(.0108,2*PILOT_RETURN_SECTION.outerHalfDepthM,.0014).map(p=>new T.Vector2(...p))),hole=new T.Path(rounded(.0084,.0024,.0002).map(p=>new T.Vector2(...p)));shape.holes.push(hole);const g=new T.ExtrudeGeometry(shape,{depth:M.tapeWidth,steps:1,bevelEnabled:false});g.translate(.083,0,-M.tapeWidth/2);
 // Input plane is radial-X/front-Z; extrusion spans tangential Y.
 g.applyMatrix4(new T.Matrix4().makeBasis(V(1,0,0),V(0,0,1),V(0,-1,0)));return g;
}

/** Closed-fit snapshot of five straps, clamped tails and captured tongue returns
 * around the existing head/torso proxy. Suited/unsuited are separate fitted rest
 * shapes, NOT a runtime size change or conserved stock/stowage/donning solution.
 * The frozen buckle refuses accidental release without a real cloth procedure. */
export function createClosedPilotRestraint({mounts,seat,suited=false,ctx={},batch=true}={}){
 const anchors=mounts?.anchors?.filter(a=>a.seat===seat?.id).sort((a,b)=>a.index-b.index);if(anchors?.length!==5||!seat.eye?.isVector3||!seat.bodyBack?.isVector3)throw new TypeError('Five installed seat mounts and their actual seat are required');
 if(![seat.eye.x,seat.eye.y,seat.eye.z,seat.bodyBack.x,seat.bodyBack.y,seat.bodyBack.z].every(Number.isFinite)||seat.bodyBack.distanceTo(V(0,-1,0))>1e-9||!seat.look?.isQuaternion||!Number.isFinite(seat.look.lengthSq())||Math.abs(seat.look.lengthSq()-1)>1e-9||seat.look.angleTo(new T.Quaternion())>1e-9)throw new RangeError('Closed-fit webbing requires the qualified prototype seat pose');
 const centre=seat.eye.clone().addScaledVector(seat.bodyBack,.62),radius=suited?.42:.30,headCentre=seat.eye.clone().add(new T.Vector3(0,0,suited?.16:.10)),headRadius=suited?.20:.13,buckleModel=new PilotRestraintBuckle(),buckle=createPilotRestraintBuckle(buckleModel,{metal:mounts.material}),position=V(seat.eye.x,centre.y-.13,centre.z-radius-.018),quaternion=new T.Quaternion().setFromAxisAngle(V(0,1,0),Math.PI),matrix=new T.Matrix4().compose(position,quaternion,V(1,1,1)),partRoot=new T.Group(),group=new T.Group(),parts=[],geometries=[],material=manufacturedSurface(ctx,'Authored40mm restraint webbing',{family:'webbing',color:0x384c58,roughness:.95});
 group.name=`ClosedRestraint:${seat.id}:${suited?'suited':'unsuited'}`;buckle.group.position.copy(position);buckle.group.quaternion.copy(quaternion);buckle.partRoot.position.copy(position);buckle.partRoot.quaternion.copy(quaternion);group.add(buckle.group);const loop=returnLoop();geometries.push(loop);
 for(const anchor of anchors){
  const angle=B.angle0+anchor.index*Math.PI*2/5,radial=V(Math.cos(angle),Math.sin(angle),0),endWidth=V(-Math.sin(angle),Math.cos(angle),0).applyQuaternion(quaternion),guide=radial.clone().multiplyScalar(.110).add(V(0,0,.003)).applyMatrix4(matrix),end=radial.clone().multiplyScalar(B.webbingAtM+.007).add(V(0,0,.003)).applyMatrix4(matrix),points=anchor.prefix.map(p=>p.clone()),startTangent=points.at(-1).clone().sub(points.at(-2)).normalize(),endTangent=end.clone().sub(guide).normalize();points.push(...aroundSphere(points.at(-1),guide,centre,radius+.0066,startTangent,endTangent),end);
  const main=ribbon(points,anchor.widthDirection,endWidth,anchor.prefix.length,centre,radius),loopGeometry=loop.clone().applyMatrix4(new T.Matrix4().makeRotationZ(angle)).applyMatrix4(matrix);geometries.push(main,loopGeometry);
  for(const [kind,geometry]of[['main',main],['return',loopGeometry]]){const mesh=new T.Mesh(geometry,material);mesh.name=anchor.id+':'+kind;mesh.renderOrder=1;partRoot.add(mesh);parts.push({name:mesh.name,mesh,anchor:anchor.id,index:anchor.index,kind,fitLengthM:kind==='main'?main.userData.webbing.centrelineM:null});}
 }
 if(batch){const clones=parts.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),g=mergeGeometries(clones,false);let start=0;g.userData.sourceParts=parts.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.push(g);const mesh=new T.Mesh(g,material);mesh.name='closed-webbing-batch';mesh.renderOrder=1;group.add(mesh);}else group.add(partRoot);
 Object.freeze(buckleModel.pin);Object.freeze(buckleModel.tongue);Object.freeze(buckleModel);let disposed=false;
 return{group,partRoot,parts,buckle,centre,radius,headCentre,headRadius,position,quaternion,matrix,closedFitOnly:true,stockConservationAccepted:false,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();buckle.dispose();geometries.forEach(g=>g.dispose());material.dispose();}};
}
