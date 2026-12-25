import * as T from 'three';
import {PERSONAL_STOWAGE as S} from '../QuarterStowageLayout.js';
import {personalPouch} from './PersonalPouchAssembly.js';
import {portedPlate} from './PortedPlate.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {batchStatic,atlasDecals} from '../../core/StaticBatcher.js';

let stopGeometry;
function slottedStop(){
 if(stopGeometry)return stopGeometry;
 const shape=new T.Shape();shape.moveTo(-.13,-.014);shape.lineTo(.13,-.014);shape.lineTo(.13,.014);shape.lineTo(-.13,.014);shape.closePath();
 const hole=new T.Path();hole.moveTo(-.09,-.0035);hole.lineTo(.09,-.0035);hole.absarc(.09,0,.0035,-Math.PI/2,Math.PI/2,false);hole.lineTo(-.09,.0035);hole.absarc(-.09,0,.0035,Math.PI/2,Math.PI*1.5,false);hole.closePath();shape.holes.push(hole);
 stopGeometry=new T.ExtrudeGeometry(shape,{depth:.002,bevelEnabled:false,curveSegments:10});stopGeometry.translate(0,0,-.001);return stopGeometry;
}

/** Sheet-built retained drawer below the sleeping restraint; reuses the room's existing finishes. */
export class QuarterStowageAssembly{
 constructor(parts,model,index,{batch=true}={}){
  this.model=model;this.group=new T.Group();this.group.name='Private retained stowage';
  const B=parts,M=B.mats,root=B.assembly(`CQ${index+1}-STOW`,'Личное хранение','Конечный личный комплект, без питания',null,
   {mounting:'Four feet on cabin lower panel',serviceAccess:'Drawer mouth; retained guide runners',role:'Private clothing and personal items; no hygiene use inside sleeping area'});
  this.group.add(root);root.position.set(S.x,S.y,S.z);const t=S.sheet,w=S.drawerWidth/2,cz=S.drawerCenterZ,floor=S.drawerFloorY,rail=floor-.008,front=cz+S.drawerDepth/2+.003,stopY=-.040;
  for(const sy of [-1,1])B.box(root,[0,sy*(S.height-t)/2,0],[S.width,t,S.depth],M.paint,'Closed-edge cassette lower/upper sheet');
  for(const sx of [-1,1])B.box(root,[sx*(S.width-t)/2,0,0],[t,S.height-2*t,S.depth],M.paint,'Closed-edge cassette side return');
  B.box(root,[0,0,-(S.depth-t)/2],[S.width-2*t,S.height-2*t,t],M.paint,'Cassette rear closure');
  const face=new T.Shape();face.moveTo(-S.width/2,-S.height/2);face.lineTo(S.width/2,-S.height/2);face.lineTo(S.width/2,S.height/2);face.lineTo(-S.width/2,S.height/2);face.closePath();
  const opening=new T.Path(),ow=S.drawerWidth+.016,oh=S.height-.014;opening.moveTo(-ow/2,-oh/2);opening.lineTo(ow/2,-oh/2);opening.lineTo(ow/2,oh/2);opening.lineTo(-ow/2,oh/2);opening.closePath();face.holes.push(opening);
  const frame=B.mesh(root,new T.ExtrudeGeometry(face,{depth:t,bevelEnabled:false}),M.metal,'Closed returned face with actual drawer opening');frame.position.z=S.depth/2-t;
  // Four feet meet the real cabin lower panel; explicit shanks continue into it.
  const foot=-.815-S.y,postTop=-S.height/2,postBottom=foot+.004;
  for(const x of [-S.width/2+.09,S.width/2-.09])for(const z of [-S.depth/2+.05,S.depth/2-.05]){
   B.box(root,[x,foot+.002,z],[.060,.004,.055],M.metal,'Cabin-panel mounting foot');
   B.box(root,[x,(postTop+postBottom)/2,z],[.016,postTop-postBottom,.016],M.metal,'Cassette support post');
   B.cylinder(root,[x,foot+.007,z],.004,.008,M.steel,'Retained mounting fastener');
   B.cylinder(root,[x,foot-.006,z],.0025,.020,M.steel,'Mounting shank into actual cabin panel');
  }
  this.drawer=new T.Group();this.drawer.userData.animated=true;root.add(this.drawer);
  const d=this.drawer;
  // Clamp shanks have real clearance bores in the returned metal tray.
  const ports=[];for(const item of model.items)for(const x of [-item.width*.26,item.width*.26])for(const z of [-item.depth/2-.010,item.depth/2+.010])for(const dx of [-.014,.014])ports.push({x:item.x+x+dx,y:z,r:.0015});
  this.floor=B.mesh(d,portedPlate(S.drawerWidth-.002,S.drawerDepth,t,ports,{radius:.0015,curveSegments:6}),M.metal,'Closed-edge drawer tray with restraint clamp bores');this.floor.rotation.x=Math.PI/2;this.floor.position.set(0,floor,cz);
  for(const sx of [-1,1]){
   B.box(d,[sx*(w-.001),0,cz],[t,.155,S.drawerDepth],M.metal,'Drawer side sheet');
   B.box(d,[sx*(w+.004),rail,cz],[.006,.008,S.drawerDepth-.008],M.rubber,'Captive low-friction runner strip');
   B.box(d,[sx*(w-.0025),floor-.002,cz],[.007,.004,S.drawerDepth-.008],M.metal,'Runner attachment flange');
   B.box(root,[sx*(w+.012),rail,0],[.004,.018,.28],M.metal,'Fixed guide outer return');
   for(const sy of [-1,1])B.box(root,[sx*(w+.006),rail+sy*.007,0],[.008,.004,.28],M.metal,'Fixed guide retaining lip');
   for(const z of [-.11,.11])B.box(root,[sx*(S.width/2-.006),rail,z],[.012,.018,.025],M.metal,'Guide-to-cassette mounting shoe');
   const stop=B.mesh(d,slottedStop(),M.metal,'Closed slotted travel-stop plate');stop.position.set(sx*(w+.005),stopY,0);stop.rotation.y=Math.PI/2;
   for(const z of [-.122,.122])B.box(d,[sx*(w+.003),stopY,z],[.006,.022,.016],M.metal,'Stop-plate attachment to drawer side');
   const pinInner=w+.0035,pinOuter=S.width/2-t;
   B.cylinder(root,[sx*(pinInner+pinOuter)/2,stopY,.09],.003,pinOuter-pinInner,M.steel,'Fixed retaining pin through real 180mm travel slot','x');
  }
  B.box(d,[0,0,cz-S.drawerDepth/2-t/2],[S.drawerWidth-.002,.155,t],M.metal,'Drawer rear retaining sheet');
  B.box(d,[0,0,front],[S.drawerWidth,S.drawerHeight,.006],M.paint,'Retained drawer front panel');
  for(const x of [-.063,.063])B.box(d,[x,-.006,front+.020],[.016,.024,.034],M.dark,'Pull support against front panel');
  this.handle=B.box(d,[0,-.006,front+.035],[.142,.024,.012],M.yellow,'Personal drawer pull and squeeze latch',.004);this.handle.userData.noBatch=true;
  B.box(d,[.083,-.006,front+.006],[.016,.030,.010],M.rubber,'Manual latch buffer');
  B.label(d,[-.25,.012,front+.0032],[.27,.065],`КОМПЛЕКТ ${index+1}\n${model.items.length} предмета · ${(model.contentsMassKg+model.carrierHardwareMassKg).toFixed(2)} кг`);
  const pouchMaterials={fabric:manufacturedSurface(B.ctx,'Personal pouch tight plain weave',{family:'finecloth',color:0xc8c8bb,roughness:.91}),webbing:manufacturedSurface(B.ctx,'Personal restraint woven tape',{family:'webbing',color:0x526761,roughness:.85})};
  for(const material of Object.values(pouchMaterials))B.materials.add(material);
  this.pouches=model.items.map(item=>personalPouch(B,d,item,pouchMaterials,{baseY:floor+t/2,centerZ:cz,carrier:true}));
  this.update();
  if(batch){atlasDecals(this.group,{cellWidth:512,atlasWidth:2048,native:true,pad:4});batchStatic(this.group,()=>{}, {cell:0,mergeMaterials:false});}B.adopt(this.group);
 }
 update(){this.drawer.position.z=this.model.drawer.position*S.travel;}
}
