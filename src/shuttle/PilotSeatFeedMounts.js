import * as T from 'three';import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';import {PilotWebbingClamp,createPilotWebbingClamp} from './PilotWebbingClamp.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
// The earlier30mm pan offset cleared only the closed lever.55mm clears its
// commanded stroke beside the current suited sphere proxy; not a hand/rig fit.
export const PILOT_SEAT_CAM_OFFSET_M=Object.freeze({shoulder:-.050,pan:.055});

/** Alternate CLOSED seat fixture, not installed in App. The cam anvil replaces
 * the old pressure bar/front plate/bolts, rather than intersecting them. Two
 * actual front lips, a rear return and edge web retain the supported seat clip.
 * Lap/sub cams sit55mm ahead of the pan edge to clear the moving suited fixture. These
 * cantilevers/contacts are geometric, not a preload/strength qualification. */
export function createPilotSeatFeedMounts(layout,{ctx={},batch=true}={}){
 if(!layout?.seats||layout.seats.length!==2||!Array.isArray(layout.solids))throw new TypeError('The actual two-seat prototype layout is required');
 if(new Set(layout.seats.map(s=>s?.id)).size!==2)throw new RangeError('Seat anchors require two distinct stable seat IDs');
 const finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite),identity=q=>q?.isQuaternion&&Number.isFinite(q.lengthSq())&&Math.abs(q.lengthSq()-1)<1e-9&&Math.abs(q.w)>1-1e-9;
 const supports=layout.seats.map(seat=>{const pan=layout.solids.find(p=>p.name===seat.id+':pan'),back=layout.solids.find(p=>p.name===seat.id+':back');if(!finite(seat.eye)||![pan,back].every(p=>p?.type==='box'&&finite(p.center)&&finite(p.halfSize)&&identity(p.quaternion))||pan.halfSize.x<.42||back.halfSize.x<.27||pan.halfSize.z<.20||back.halfSize.y<.30||!(pan.halfSize.y>0&&back.halfSize.z>0)||Math.abs(pan.center.x-seat.eye.x)>1e-9||Math.abs(back.center.x-seat.eye.x)>1e-9)throw new RangeError('Seat feed clips require the qualified supported unrotated slabs');return{seat,pan,back};});
 const group=new T.Group(),partRoot=new T.Group(),parts=[],anchors=[],colliders=[],geometries=[],material=manufacturedSurface(ctx,'Seat edge cam feed fixture',{family:'metal',color:0x8d999b,roughness:.48});group.name=partRoot.name='ClosedSeatFeedMounts';
 const add=(anchor,role,geometry,order=0)=>{geometries.push(geometry);const mesh=new T.Mesh(geometry,material);mesh.name=anchor.id+':'+role;mesh.renderOrder=order;partRoot.add(mesh);parts.push({name:mesh.name,role,mesh,anchor:anchor.id});};
 for(const {seat,pan,back}of supports)for(let index=0;index<5;index++){
  const shoulder=index<2,side=index===0||index===4?-1:1,x=seat.eye.x+(shoulder?side*.20:index===3?0:side*.36),origin=shoulder?V(x,back.center.y+back.halfSize.y,back.center.z-back.halfSize.z):V(x,pan.center.y+pan.halfSize.y,pan.center.z-pan.halfSize.z),quaternion=shoulder?new T.Quaternion():new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2).multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),Math.PI)),matrix=new T.Matrix4().compose(origin,quaternion,V(1,1,1)),thickness=2*(shoulder?back.halfSize.z:pan.halfSize.y),clampY=shoulder?PILOT_SEAT_CAM_OFFSET_M.shoulder:PILOT_SEAT_CAM_OFFSET_M.pan,anchor={id:`${seat.id}:feed:${index}`,seat:seat.id,index,kind:shoulder?'shoulder':index===3?'sub':'lap',origin,quaternion,matrix,clampY,thickness,seatPart:(shoulder?back:pan).name,widthDirection:V(1,0,0).applyQuaternion(quaternion),tailDirection:V(0,-1,0).applyQuaternion(quaternion),prefix:[]};anchors.push(anchor);
  const box=(role,w,h,d,c,order=0)=>add(anchor,role,new T.BoxGeometry(w,h,d).translate(...c).applyMatrix4(matrix),order);
  box('rear-return',.070,.124,.004,[0,-.058,thickness+.002],1);box('edge-web',.070,.004,thickness,[0,.002,thickness/2]);
  const split0=clampY-.012,split1=clampY+.012,end=shoulder?.004:clampY+.018;
  box('front-lower-lip',.070,split0+.120,.004,[0,(-.120+split0)/2,-.002]);box('front-upper-lip',.070,end-split1,.004,[0,(end+split1)/2,-.002]);
  const camToAnchor=new T.Matrix4().makeBasis(V(0,1,0),V(0,0,-1),V(-1,0,0)).setPosition(0,clampY,-.0046),camToBody=matrix.clone().multiply(camToAnchor),cam=createPilotWebbingClamp(new PilotWebbingClamp(),{metal:material,batch:false});cam.group.applyMatrix4(camToBody);cam.group.updateMatrixWorld(true);
  for(const p of cam.parts)add(anchor,'cam:'+p.name,p.mesh.geometry.clone().applyMatrix4(p.mesh.matrixWorld),p.mesh.renderOrder);cam.dispose();anchor.camMatrix=camToBody;
  // Stay in the cloth plane until clear of the positive-return column. The
  // prior bolted-bar prefix turned too soon for the larger captured cam carrier.
  for(const y of [clampY-.010,clampY,clampY+.010,clampY+.020,clampY+.025])anchor.prefix.push(V(0,y,-.0046).applyMatrix4(matrix));
  for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,clampY+.025+.004*Math.sin(a),-.0086+.004*Math.cos(a)).applyMatrix4(matrix));}
  if(!shoulder){for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,clampY+.029+.004*(1-Math.cos(a)),-.0086-.004*Math.sin(a)).applyMatrix4(matrix));}for(let i=1;i<=16;i++)anchor.prefix.push(V(0,clampY+.033+(.116-clampY-.033)*i/16,-.0126).applyMatrix4(matrix));for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,.116+.004*Math.sin(a),-.0166+.004*Math.cos(a)).applyMatrix4(matrix));}}
  const y=shoulder?clampY+.029:.120,z=shoulder?-.0086:-.0166;for(let i=1;i<=8;i++)anchor.prefix.push(V(0,y,z+(-.040-z)*i/8).applyMatrix4(matrix));
  const bounds=new T.Box3(),point=V(),inverse=matrix.clone().invert();for(const p of parts.filter(p=>p.anchor===anchor.id)){const pos=p.mesh.geometry.attributes.position;for(let i=0;i<pos.count;i++)bounds.expandByPoint(point.fromBufferAttribute(pos,i).applyMatrix4(inverse));}colliders.push({type:'box',name:anchor.id+':static-envelope',center:bounds.getCenter(V()).applyMatrix4(matrix),halfSize:bounds.getSize(V()).multiplyScalar(.5),quaternion:quaternion.clone()});
 }
 if(batch){for(let order=0;order<=6;order++){const selected=parts.filter(p=>p.mesh.renderOrder===order);if(!selected.length)continue;const clones=selected.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),g=mergeGeometries(clones,false);let start=0;g.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.push(g);const mesh=new T.Mesh(g,material);mesh.name='closed-feed-mounts:'+order;mesh.renderOrder=order;group.add(mesh);}}else group.add(partRoot);
 let disposed=false;return{group,partRoot,parts,anchors,colliders,material,layout,closedSnapshotOnly:true,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();geometries.forEach(g=>g.dispose());material.dispose();}};
}
