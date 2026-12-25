import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';

const Cylinder=T.ExactCylinderGeometry||T.CylinderGeometry,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const PILOT_RESTRAINT_MOUNT=Object.freeze({width:.070,depth:.120,sheet:.004,clampWidth:.064,clampHeight:.024,clampY:-.050,tapeWidth:.040,tapeM:.0012,boltX:.026,boltRadius:.0019,boreRadius:.0022,tailZ:-.0046,exitRadius:.004});
const rectangle=(w,h,x=0,y=0)=>[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];
function sheet(points,holes,depth){const shape=new T.Shape(points.map(p=>new T.Vector2(...p)));for(const hole of holes){const path=new T.Path();if(hole.radius)path.absarc(hole.x,hole.y,hole.radius,0,Math.PI*2,true);else{path.moveTo(...hole.points[0]);for(const p of hole.points.slice(1))path.lineTo(...p);path.closePath();}shape.holes.push(path);}const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:32,steps:1});g.translate(0,0,-depth/2);return g;}

/** Authored clamp-on seat-edge fixtures. They contact the actual existing slab
 * faces, with bored clamp bars and blind backing holes: no fictitious bolts
 * through an uncut cushion. Geometry/contact only; clamp preload, friction,
 * threads, chair structure/strength and the vehicle mass ledger are unqualified. */
export function createPilotRestraintMounts(layout,{ctx={},material=null,batch=true}={}){
 if(!layout?.seats||layout.seats.length!==2||!Array.isArray(layout.solids))throw new TypeError('Actual two-seat layout is required');
 const finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite),identity=q=>q?.isQuaternion&&Number.isFinite(q.lengthSq())&&Math.abs(q.lengthSq()-1)<1e-9&&Math.abs(q.w)>1-1e-9;
 // Reject unsupported slab/seat poses before allocating owned view resources.
 const supports=layout.seats.map(seat=>{const pan=layout.solids.find(p=>p.name===seat.id+':pan'),back=layout.solids.find(p=>p.name===seat.id+':back');if(!finite(seat.eye)||![pan,back].every(p=>p?.type==='box'&&finite(p.center)&&finite(p.halfSize)&&identity(p.quaternion))||pan.halfSize.x<.40||back.halfSize.x<.25||pan.halfSize.z<.06||back.halfSize.y<.06||!(pan.halfSize.y>0&&back.halfSize.z>0)||Math.abs(pan.center.x-seat.eye.x)>1e-9||Math.abs(back.center.x-seat.eye.x)>1e-9)throw new RangeError('Mount fixture needs the actual supported unrotated seat slabs');return{seat,pan,back};});
 const d=PILOT_RESTRAINT_MOUNT,partRoot=new T.Group();partRoot.name='PilotRestraintSeatMounts';const geometries=new Set(),parts=[],anchors=[],contacts=[],colliders=[],owned=material===null;
 if(!material)material=manufacturedSurface(ctx,'Seat restraint machined clamps',{family:'metal',color:0x8d999b,roughness:.48});
 const holes=[-1,1].map(sign=>({x:sign*d.boltX,y:d.clampY,radius:d.boreRadius})),front=sheet(rectangle(d.width,.124,0,-.058),holes,.003),floor=new T.BoxGeometry(d.width,.124,.001),rear=new T.BoxGeometry(d.width,.124,d.sheet),bar=sheet(rectangle(d.clampWidth,d.clampHeight,0,d.clampY),holes,d.sheet);
 const shaft=new Cylinder(d.boltRadius,d.boltRadius,.0077,64);shaft.rotateX(Math.PI/2);
 const outline=Array.from({length:64},(_,i)=>[.0035*Math.cos(i*Math.PI/32),.0035*Math.sin(i*Math.PI/32)]),hex=Array.from({length:6},(_,i)=>[.0016*Math.cos(i*Math.PI/3),.0016*Math.sin(i*Math.PI/3)]),head=sheet(outline,[{points:hex}],.0016),headFloor=new Cylinder(.0035,.0035,.0008,64);headFloor.rotateX(Math.PI/2);
 const add=(anchor,name,g,position,order=0)=>{geometries.add(g);const baked=g.clone().translate(position.x,position.y,position.z).applyMatrix4(anchor.matrix);geometries.add(baked);const mesh=new T.Mesh(baked,material);mesh.name=anchor.id+':'+name;mesh.renderOrder=order;partRoot.add(mesh);parts.push({mesh,name:mesh.name,anchor:anchor.id,role:name});return mesh;};
 for(const {seat,pan,back}of supports){
  for(let index=0;index<5;index++){
   const shoulder=index<2,side=index===0||index===4?-1:1,x=seat.eye.x+(shoulder?side*.20:index===3?0:side*.36),origin=shoulder?V(x,back.center.y+back.halfSize.y,back.center.z-back.halfSize.z):V(x,pan.center.y+pan.halfSize.y,pan.center.z-pan.halfSize.z),quaternion=shoulder?new T.Quaternion():new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2).multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),Math.PI)),thickness=2*(shoulder?back.halfSize.z:pan.halfSize.y),matrix=new T.Matrix4().compose(origin,quaternion,V(1,1,1));
   const anchor={id:`${seat.id}:restraint:${index}`,seat:seat.id,index,kind:shoulder?'shoulder':index===3?'sub':'lap',origin,quaternion,matrix,thickness,seatPart:(shoulder?back:pan).name,widthDirection:V(1,0,0).applyQuaternion(quaternion),prefix:[]};anchors.push(anchor);
   add(anchor,'bored-front',front,V(0,0,-.0025));add(anchor,'blind-floor',floor,V(0,-.058,-.0005));add(anchor,'rear-return',rear,V(0,-.058,thickness+.002),1);add(anchor,'edge-web',new T.BoxGeometry(d.width,d.sheet,thickness),V(0,.002,thickness/2));add(anchor,'bored-pressure-bar',bar,V(0,0,-.0072),1);
   for(const sign of [-1,1]){add(anchor,`bolt-shank:${sign}`,shaft,V(sign*d.boltX,d.clampY,-.00535),2);add(anchor,`blind-hex-head:${sign}`,head,V(sign*d.boltX,d.clampY,-.0108),3);add(anchor,`head-floor:${sign}`,headFloor,V(sign*d.boltX,d.clampY,-.0096),3);}
   for(const x of [-.02,0,.02]){
    for(const z of [0,thickness])contacts.push({anchor:anchor.id,part:anchor.id+(z===0?':blind-floor':':rear-return'),seatPart:anchor.seatPart,point:V(x,-.08,z).applyMatrix4(matrix)});
    for(const z of [thickness*.25,thickness*.75])contacts.push({anchor:anchor.id,part:anchor.id+':edge-web',seatPart:anchor.seatPart,point:V(x,0,z).applyMatrix4(matrix)});
   }
   // A captured tail exits around the pressure bar's upper edge, with a4mm
   // authored bend radius. The prefix is fixed, not a simulated cloth fold.
   for(const y of [-.060,-.050,-.040,-.035])anchor.prefix.push(V(0,y,d.tailZ).applyMatrix4(matrix));
   const foldSteps=shoulder?32:16;for(let i=1;i<=foldSteps;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,-.035+d.exitRadius*Math.sin(a),d.tailZ-d.exitRadius+d.exitRadius*Math.cos(a)).applyMatrix4(matrix));}
   const r=d.exitRadius;
   if(shoulder){for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,-.035-r*Math.sin(a),-.0126-r+r*Math.cos(a)).applyMatrix4(matrix));}}
   else{
    for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,-.031+r-r*Math.cos(a),-.0086-r*Math.sin(a)).applyMatrix4(matrix));}
    for(let i=1;i<=16;i++)anchor.prefix.push(V(0,-.027+(.116+.027)*i/16,-.0126).applyMatrix4(matrix));
    for(let i=1;i<=16;i++){const a=i*Math.PI/32;anchor.prefix.push(V(0,.116+r*Math.sin(a),-.0126-r+r*Math.cos(a)).applyMatrix4(matrix));}
   }
   for(let i=1;i<=8;i++)anchor.prefix.push(V(0,shoulder?-.039:.120,-.0166+(-.040+.0166)*i/8).applyMatrix4(matrix));

   const zmin=-.0116,zmax=thickness+.004;colliders.push({type:'box',name:anchor.id+':crew-envelope',center:V(0,-.058,(zmin+zmax)/2).applyMatrix4(matrix),halfSize:V(d.width/2,.062,(zmax-zmin)/2),quaternion:quaternion.clone()});
  }
 }
 const group=batch?new T.Group():partRoot;if(batch){group.name=partRoot.name;for(let order=0;order<4;order++){const selected=parts.filter(p=>p.mesh.renderOrder===order),clones=selected.map(p=>{const g=p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone();return g;}),g=mergeGeometries(clones,false);let start=0;g.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.add(g);const mesh=new T.Mesh(g,material);mesh.name=`restraint-clamps:${order}`;mesh.renderOrder=order;group.add(mesh);}}
 let disposed=false;return{group,partRoot,parts,anchors,contacts,colliders,material,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();geometries.forEach(g=>g.dispose());if(owned)material.dispose();}};
}
