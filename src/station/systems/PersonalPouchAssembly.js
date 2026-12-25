import * as T from 'three';
import {softPackGeometry,carryHandleGeometry,zipperPullGeometry} from '../interior/SoftStowage.js';
import {portedPlate} from './PortedPlate.js';
import {pouchRestraint} from './PouchRestraint.js';
import {fabricPatch} from './FabricPatch.js';
import {acceleratedRaycast} from 'three-mesh-bvh';
import {sewnTape} from './SewnTape.js';

/** Packed pouch with fixed closure/tension bands. Optional removable carrier keeps
 * its clamps/bolts with the package; endpoint transfer is separate from cloth/hand physics. */
export function personalPouch(B,parent,item,materials,{baseY,centerZ,sewnDetails=false,carrier=false}){
 if(carrier)baseY+=.0072;
 const group=new T.Group();group.name=item.id;group.userData.stowedItemId=item.id;group.position.set(item.x,baseY+item.height/2,centerZ);parent.add(group);
 const geometry=softPackGeometry(item.width,item.height,item.depth,item.shapePhase??0,item.shapeProfile??'personal'),body=B.mesh(group,geometry,materials.fabric,`Closed packed fabric body ${item.id}`);body.userData.stowedItemId=item.id;
 if(carrier){group.userData.animated=true;body.userData.noBatch=true;}
 const data=geometry.userData.softStowage,a=new T.Vector3(),b=new T.Vector3(),direction=new T.Vector3(),Y=new T.Vector3(0,1,0);
 if(sewnDetails)B.mesh(group,sewnTape(geometry),materials.sewnTape,'Closed double-stitched zipper tape on actual packed fabric');
 for(let i=1;i<data.closure.length;i++){
  a.fromArray(data.closure[i-1]);b.fromArray(data.closure[i]);if(sewnDetails){a.z+=.0001;b.z+=.0001;}direction.subVectors(b,a);const segment=B.mesh(group,new T.CylinderGeometry(.0003,.0003,direction.length(),6),materials.seam||materials.webbing,`Sewn closure edge ${item.id}`);segment.position.copy(a).add(b).multiplyScalar(.5);segment.quaternion.setFromUnitVectors(Y,direction.normalize());
 }
 const [sx,sy,sz]=data.slider;B.box(group,[sx,sy,sz],[.010,.013,.003],B.mats.dark,'Retained zipper slider');
 const pull=B.mesh(group,zipperPullGeometry(),B.mats.metal,'Closed zipper pull with finger bore');pull.position.set(sx,sy-.014,sz+.0019);
 const handle=B.mesh(group,carryHandleGeometry(item.width,item.height),materials.webbing,'Closed sewn carrying loop');
 if(carrier)handle.userData.noBatch=true;
 const probe=new T.Mesh(geometry,B.mats.dark),ray=new T.Raycaster();
 if(geometry.boundsTree){probe.raycast=acceleratedRaycast;ray.firstHitOnly=true;}
 for(const x of [-Math.min(item.width*.18,.09),Math.min(item.width*.18,.09)]){ray.set(new T.Vector3(x,item.height,0),new T.Vector3(0,-1,0));const y=ray.intersectObject(probe)[0].point.y;B.box(group,[x,y+.001,0],[.034,.002,.026],materials.webbing,'Handle anchor patch on real fabric');}
 const tagW=item.width*.40,tagH=Math.min(.030,item.height*.24);
 B.mesh(group,fabricPatch(geometry,tagW+.006,tagH+.003),materials.webbing,'Closed sewn backing conforming to actual packed fabric');
 const label=B.label(group,[0,0,0],[tagW,tagH],item.id);if(label){label.mesh.geometry=fabricPatch(geometry,tagW,tagH,{offset:.00065,closed:false});B.geometries.add(label.mesh.geometry);label.mesh.userData.stowedItemId=item.id;}
 for(const x of [-item.width*.26,item.width*.26]){
  B.mesh(group,pouchRestraint(geometry,x,item.height,item.depth),materials.webbing,'Closed tension webbing over actual packed envelope');
  for(const z of [-item.depth/2-.010,item.depth/2+.010]){
   const owner=carrier?group:parent,cx=carrier?x:item.x+x,cy=carrier?-item.height/2:baseY,cz=carrier?z:centerZ+z;
   const clamp=B.mesh(owner,portedPlate(.040,.016,.003,[{x:-.014,y:0,r:.0015},{x:.014,y:0,r:.0015}],{radius:.002,curveSegments:4}),B.mats.metal,'Bored tray clamp securing webbing end');clamp.rotation.x=Math.PI/2;clamp.position.set(cx,cy+.0015,cz);
   for(const dx of [-.014,.014]){B.cylinder(owner,[cx+dx,cy+.0045,cz],.002,.003,B.mats.steel,'Captive restraint clamp head');B.cylinder(owner,[cx+dx,cy,cz],.0013,.006,B.mats.steel,'Clamp shank through actual tray bore');}
  }
 }
 let plate;
 if(carrier){
  // The clamp hardware and its load path travel with a bored carrier, not torn
  // loose from stationary tray bolts. Four paired touch-fastener patches retain
  // it at either endpoint; peeling/hand motion and adhesion forces are not solved.
  const ports=[];for(const x of [-item.width*.26,item.width*.26])for(const z of [-item.depth/2-.010,item.depth/2+.010])for(const dx of [-.014,.014])ports.push({x:x+dx,y:z,r:.0015});
  plate=B.mesh(group,portedPlate(item.width+.016,item.depth+.038,.0012,ports,{radius:.002,curveSegments:6}),B.mats.metal,'Bored removable personal carrier');plate.rotation.x=Math.PI/2;plate.position.y=-item.height/2-.0006;
  for(const x of [-.06,.06])for(const z of [-.07,.07]){
   B.box(group,[x,-item.height/2-.0037,z],[.016,.005,.016],B.mats.dark,'Carrier support foot');
   B.box(group,[x,-item.height/2-.00645,z],[.016,.0005,.016],materials.webbing,'Carrier touch-fastener patch');
   B.box(parent,[item.x+x,baseY-.00695,centerZ+z],[.016,.0005,.016],materials.webbing,'Drawer touch-fastener patch');
  }
 }
 return{group,handle,body,geometry,plate};
}
