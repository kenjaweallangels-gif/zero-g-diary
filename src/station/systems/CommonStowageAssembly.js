import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {portedPlate} from './PortedPlate.js';
import {personalPouch} from './PersonalPouchAssembly.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {batchStatic,atlasDecals} from '../../core/StaticBatcher.js';
import {COMMON_STOWAGE as D} from '../CommonStowageLayout.js';
import {MOUNTING_RAIL as R} from '../interior/MountingRailProfile.js';
import {sewnTapeMaterial} from './SewnTape.js';

let stopGeometry;
let frontGeometry;
export function commonCassetteFront(){
 if(frontGeometry)return frontGeometry;
 const base=portedPlate(D.drawerWidth,D.drawerHeight,.003,[-.018,.018].map(y=>({x:.455,y,r:.0017})),{radius:.008,curveSegments:8}),shape=base.parameters.shapes;
 for(const y of [-.45,.04,.53]){
  const x=.42,h=.205,r=.008,hole=new T.Path();
  hole.moveTo(-x+r,y-h);hole.lineTo(x-r,y-h);hole.quadraticCurveTo(x,y-h,x,y-h+r);hole.lineTo(x,y+h-r);hole.quadraticCurveTo(x,y+h,x-r,y+h);hole.lineTo(-x+r,y+h);hole.quadraticCurveTo(-x,y+h,-x,y+h-r);hole.lineTo(-x,y-h+r);hole.quadraticCurveTo(-x,y-h,-x+r,y-h);hole.closePath();shape.holes.push(hole);
 }
 frontGeometry=new T.ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false,curveSegments:8});frontGeometry.translate(0,0,-.0015);base.dispose();return frontGeometry;
}
export function commonCassetteStop(){
 if(stopGeometry)return stopGeometry;
 const s=new T.Shape();s.moveTo(-.155,-.010);s.lineTo(.155,-.010);s.lineTo(.155,.010);s.lineTo(-.155,.010);s.closePath();
 const hole=new T.Path();hole.moveTo(-.14,-.0035);hole.lineTo(.14,-.0035);hole.absarc(.14,0,.0035,-Math.PI/2,Math.PI/2,false);hole.lineTo(-.14,.0035);hole.absarc(-.14,0,.0035,Math.PI/2,Math.PI*1.5,false);hole.closePath();s.holes.push(hole);
 stopGeometry=new T.ExtrudeGeometry(s,{depth:.002,bevelEnabled:false,curveSegments:12});stopGeometry.translate(0,0,-.001);return stopGeometry;
}

/** Four actual pull-out cargo cassettes on the existing right-wall seat tracks.
 * Frames, shelves, real travel slots and a withdrawing latch replace rack artwork. */
export class CommonStowageAssembly {
 constructor(ctx,model,{batch=true}={}){
  this.model=model;this.parts=new ServiceParts(ctx,{name:'MERIDIAN COMMON STOWAGE'});
  const B=this.parts,M=B.mats;this.group=B.root;this.bays=[];this.targets=new Map();
  const band=(parent,p,inner,outer,length,material,name)=>{
   const half=length/2,profile=[[inner,-half],[outer,-half],[outer,half],[inner,half],[inner,-half]].map(v=>new T.Vector2(...v));
   const mesh=B.mesh(parent,new T.LatheGeometry(profile,Math.max(32,16/(globalThis.__THREE_DETAIL??1))),material,name);mesh.position.set(...p);return mesh;
  };
  // Off-white cloth and its sewn piping follow the reference class; these are
  // authored optical choices, not a measured flight-fabric reflectance sample.
  const materials={fabric:manufacturedSurface(ctx,'Common cargo tight technical weave',{family:'finecloth',color:0xdfddd1,roughness:.88}),
   seam:manufacturedSurface(ctx,'Common cargo sewn closure piping',{family:'finecloth',color:0xd2cfc1,roughness:.90}),
   webbing:manufacturedSurface(ctx,'Common cargo retention tape',{family:'webbing',color:0x4e625b,roughness:.85}),sewnTape:sewnTapeMaterial(ctx)};
  for(const material of Object.values(materials))B.materials.add(material);
  for(const bay of model.bays){
   const spec=bay.spec,root=B.assembly(`meridian-${spec.code}`,spec.title,'Finite passive crew supplies',null,
    {mounting:'Four captured shoes on existing right-wall seat tracks',serviceAccess:'Manual retained pull-out cassette from the main aisle',role:'Packed task-specific load; no electrical instruments'});
   root.position.set(spec.x,D.wallY,D.wallZ);root.rotation.y=Math.PI;
   const t=D.sheet;
   // Closed returned cabinet skins meet at their edges; open only toward the aisle.
   for(const x of [-1,1])B.box(root,[x*(D.width-t)/2,0,-D.depth/2],[t,D.height,D.depth],M.paint,'Closed cabinet side sheet');
   for(const y of [-1,1])B.box(root,[0,y*(D.height-t)/2,-D.depth/2],[D.width-2*t,t,D.depth],M.paint,'Closed cabinet upper/lower return');
   B.box(root,[0,0,-D.depth+t/2],[D.width-2*t,D.height-2*t,t],M.paint,'Cabinet rear closure');
   for(const x of [-.48,.48])for(const side of [-1,1]){
    const inner=D.height/2,outer=D.trackAcross+R.width/2;
    B.box(root,[x,side*(inner+outer)/2,-.004],[.034,outer-inner,.008],M.metal,'Rear seat-track clamp jaw joined to cabinet rim');
    B.box(root,[x,side*(inner+outer)/2,R.depth+.004],[.034,outer-inner,.008],M.metal,'Front seat-track clamp jaw');
    B.box(root,[x,side*(inner-.010),R.depth/2],[.034,.020,R.depth],M.metal,'Clamp load return against cabinet upper/lower sheet');
    const bridge=B.mesh(root,portedPlate(.034,.006,R.depth+.016,[{x:0,y:0,r:.0017}],{radius:.0005,curveSegments:8}),M.metal,'Bored outer captured clamp bridge');bridge.position.set(x,side*(outer+.003),R.depth/2);
    B.cylinder(root,[x,side*(outer+.003),.008],.0015,.035,M.steel,'Rail clamp preload screw through bridge bore','z');
    B.cylinder(root,[x,side*(outer+.003),.026],.003,.004,M.steel,'Accessible rail clamp preload head','z');
    const nut=band(root,[x,side*(outer+.003),-.0105],.0017,.0035,.005,M.steel,'Retained rear clamp nut');nut.rotation.x=Math.PI/2;
   }
   // Fixed retaining guide channels. Moving strips retain 70 mm overlap at full extension.
   for(const x of [-1,1])for(const y of [-.57,.57]){
    B.box(root,[x*.4915,y,-.158],[.014,.034,.340],M.metal,'Fixed guide back against cabinet side');
    for(const side of [-1,1])B.box(root,[x*.480,y+side*.014,-.158],[.010,.006,.340],M.metal,'Guide retaining lip');
   }
   const drawer=new T.Group();drawer.name=spec.title+' retained cassette';drawer.userData.animated=true;root.add(drawer);
   const d=drawer;
   for(const x of [-.452,.452])for(const z of [-.294,-.004])B.box(d,[x,0,z],[.012,1.44,.012],M.metal,'Cassette vertical shelf support');
   for(const baseY of [-.65,-.16,.33]){
    const ports=bay.items.filter(p=>p.baseY===baseY).flatMap(item=>[-item.width*.26,item.width*.26].flatMap(x=>[-item.depth/2-.010,item.depth/2+.010].flatMap(z=>[-.014,.014].map(dx=>({x:item.x+x+dx,y:z,r:.0015})))));
    const floor=B.mesh(d,portedPlate(.916,.306,t,ports,{radius:.002,curveSegments:6}),M.metal,'Shelf with actual pouch-restraint fixing bores');floor.rotation.x=Math.PI/2;floor.position.set(0,baseY-t/2,D.drawerCenterZ);
    for(const x of [-.446,.446])B.box(d,[x,baseY-.009,D.drawerCenterZ],[.012,.018,.298],M.metal,'Shelf bearing ledge joined to vertical supports');
   }
   for(const x of [-1,1])for(const y of [-.57,.57]){
    B.box(d,[x*.470,y,-.158],[.006,.018,.330],M.rubber,'Captured low-friction sliding shoe');
    B.box(d,[x*.460,y,-.158],[.014,.014,.330],M.metal,'Sliding shoe attachment to cassette supports');
   }
   const stop=B.mesh(d,commonCassetteStop(),M.metal,'Closed slotted travel-stop plate');stop.position.set(.465,.64,-.15);stop.rotation.y=Math.PI/2;
   for(const [z,depth]of [[-.302,.006],[.001,.008]])B.box(d,[.457,.64,z],[.014,.026,depth],M.metal,'Travel-stop end attachment to cassette post');
   B.cylinder(root,[.481,.64,-.01],.003,.034,M.steel,'Fixed retaining pin through real 280 mm travel slot','x');
   const pinSeat=band(root,[.49325,.64,-.01],.0032,.012,.0105,M.steel,'Bored travel-pin receiver touching cabinet side');pinSeat.rotation.z=Math.PI/2;
   B.cylinder(root,[.486,.64,-.01],.006,.004,M.steel,'Retaining-pin head captured against receiver','x');
   const front=B.mesh(d,commonCassetteFront(),M.paint,'Closed returned cassette frame with three real cargo openings and latch bores');front.position.z=.003;
   // The side strike is actually bored along the bolt axis; it remains clear after withdrawal.
   const strike=B.mesh(root,portedPlate(.030,.030,.012,[{x:0,y:0,r:.0032}],{radius:.002,curveSegments:8}),M.steel,'Fixed bored latch strike');strike.rotation.y=Math.PI/2;strike.position.set(.486,0,.014);
   B.box(root,[.49525,0,.007],[.0065,.040,.014],M.metal,'Strike load return to cabinet side');
   const sleeve=band(d,[.455,0,.014],.0032,.008,.018,M.steel,'Open latch guide sleeve');sleeve.rotation.z=Math.PI/2;
   const support=B.mesh(d,portedPlate(.018,.050,.004,[-.018,.018].map(y=>({x:0,y,r:.0017})),{radius:.001,curveSegments:8}),M.metal,'Bored latch sleeve support against cassette front');support.position.set(.455,0,.0065);
   for(const y of [-.018,.018]){B.cylinder(d,[.455,y,.006],.0015,.011,M.steel,'Latch support fastener through actual clearance bores','z');B.cylinder(d,[.455,y,.010],.0025,.003,M.steel,'Latch support fastener head','z');}
   const latch=new T.Group();latch.name='Withdrawable manual cassette latch';latch.userData.animated=true;d.add(latch);
   B.cylinder(latch,[.470,0,.014],.003,.032,M.steel,'Manual latch bolt through real sleeve and strike','x');
   B.box(latch,[.438,0,.024],[.026,.030,.026],M.yellow,'Manual latch pull linkage');
   const handle=B.box(latch,[.432,0,.043],[.024,.142,.014],M.yellow,'Squeeze latch and cassette pull',.003);handle.userData.noBatch=true;this.targets.set(handle,spec.index);
   const mass=bay.items.reduce((sum,p)=>sum+p.massKg,0);B.label(d,[-.025,.285,.0046],[.66,.054],`${spec.title}\n6 пакетов · ${mass.toFixed(2)} кг`);
   const pouches=[];for(const item of bay.items)pouches.push(personalPouch(B,d,item,materials,{baseY:item.baseY,centerZ:D.drawerCenterZ,sewnDetails:true}));
   this.bays.push({root,drawer,latch,handle,pouches,front,strike,sleeve,stop});
  }
  this.update();if(batch){atlasDecals(this.group,{cellWidth:512,atlasWidth:2048,native:true,pad:4});batchStatic(this.group,()=>{},{cell:0,mergeMaterials:false});}B.adopt(this.group);
 }
 update(){for(let i=0;i<this.bays.length;i++){this.bays[i].drawer.position.z=this.model.bays[i].slide.position;this.bays[i].latch.position.x=-this.model.bays[i].latch.position;}}
 dispose(){this.parts.dispose();}
}
