import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {MERIDIAN_WARDROOM as D,WARDROOM_INDEX as P} from '../MeridianLayout.js';
import {MOUNTING_RAIL as R} from '../interior/MountingRailProfile.js';
import {formedCover} from './FormedCover.js';
import {portedPlate} from './PortedPlate.js';
import {socketHead} from './SocketHead.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {batchStatic} from '../../core/StaticBatcher.js';

// These particular hinge/index clearances need sixteen bore facets even in the lowest preset.
// Geometry LOD may simplify other parts, but must not close a moving shaft's clearance.
function seatBand(B,parent,p,inner,outer,length,material,name){
 const h=length/2,profile=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(v=>new T.Vector2(...v)),factor=globalThis.__THREE_DETAIL??1;
 const mesh=B.mesh(parent,new T.LatheGeometry(profile,Math.max(32,16/factor)),material,name);mesh.position.set(...p);return mesh;
}

/** Authored rail-mounted zero-g meal leaf, not a Zvezda replica or qualified structure.
 * A real hinge/load frame replaces the aisle pedestal. Fixed seam channels retain finite
 * packages even when folded; no decorative meals, clocks or invented electrical controls. */
export class WardroomAssembly {
 constructor(ctx,model,{batch=true}={}){
  this.model=model;this.parts=new ServiceParts(ctx,{name:'MERIDIAN WARDROOM'});const B=this.parts,M=B.mats;this.group=B.root;
  const g=B.assembly('meridian-wardroom','Откидная зона питания','Passive retention; finite galley packages',null,{mounting:'Four clamp shoes on the existing port bay3 seat tracks',serviceAccess:'Visible manual pull and open seam channels',role:'Foldable cleanable meal/work surface; no aisle pedestal'});
  this.targets=new Map();this.packets=[];const outer=D.trackAcross-R.width/2-.0045;
  const coverPorts=[-.47,.47].flatMap(x=>[-.75,.75].map(y=>({x,y,r:.0017})));
  B.mesh(g,formedCover(D.width,2*outer,.018,{sheet:.002,radius:.006,ports:coverPorts}),M.paint,'Returned cleanable back panel with four actual fixing bores').position.z=.002;
  for(const x of [-.47,.47]){
   const upright=B.mesh(g,formedCover(.028,2*outer,.025,{sheet:.002,radius:.003,ports:[-.75,.75].map(y=>({x:0,y,r:.0017}))}),M.metal,'Bored returned thin-sheet load upright');upright.position.set(x,0,.0235);
   for(const y of [-.75,.75]){
    B.cylinder(g,[x,y,.020],.0015,.032,M.steel,'Back-panel screw through matching frame and cover bores','z');
    B.mesh(g,socketHead(.0035,.003,{driveRadius:.0013,driveDepth:.0018}),M.steel,'Accessible retained back-panel hex head').position.set(x,y,.0375);
    const seat=B.band(g,[x,y,.0075],.0016,.0035,.003,M.steel,'Captive back-panel receiving seat against inner skin');seat.rotation.x=Math.PI/2;
   }
   for(const side of [-1,1]){
    const railOuter=D.trackAcross+R.width/2,jawHeight=railOuter-outer,jawY=side*(railOuter+outer)/2;
    B.box(g,[x,jawY,-.004],[.055,jawHeight,.008],M.metal,'Rear clamp jaw against actual track rear');
    B.box(g,[x,jawY,R.depth+.004],[.055,jawHeight,.008],M.metal,'Front clamp jaw against actual track face');
    const bridge=B.mesh(g,portedPlate(.055,.008,R.depth+.016,[{x:0,y:0,r:.0028}],{radius:.0005,curveSegments:8}),M.metal,'Bored outer clamp bridge clear of track section');bridge.position.set(x,side*(railOuter+.004),R.standOff);
    B.box(g,[x,side*(outer+.00225),R.standOff],[.055,.0045,R.depth],M.rubber,'Compressed frame-to-track isolator');
    B.box(g,[x,side*(outer-.012),.028],[.055,.024,.008],M.metal,'Clamp load return to upright');
    B.cylinder(g,[x,side*(railOuter+.004),.006],.0025,.036,M.steel,'Clamp preload bolt through outer bridge bore','z');
    const head=B.mesh(g,socketHead(),M.steel,'Captive clamp preload hex head');head.position.set(x,side*(railOuter+.004),.0255);
    const nut=B.band(g,[x,side*(railOuter+.004),-.0105],.0026,.004,.005,M.steel,'Captive rear preload seat');nut.rotation.x=Math.PI/2;
   }
  }
  for(const y of [-outer+.015,D.hingeY,outer-.015])B.mesh(g,formedCover(.94,.030,.026,{sheet:.002,radius:.003}),M.metal,'Returned thin-gauge cross-frame joining uprights').position.set(0,y,.025);
  const plate=B.mesh(g,portedPlate(.92,.12,.006,[-.40,.40].flatMap(x=>[-.04,.04].map(y=>({x,y,r:.0028})))),M.metal,'Bored hinge mounting plate');plate.position.set(0,D.hingeY,.044);
  for(const x of [-.40,.40])B.mesh(g,portedPlate(.030,.10,.026,[-.04,.04].map(y=>({x:0,y,r:.0028})),{radius:.002}),M.metal,'Bored hinge-plate receiving shoe joined to cross-frame').position.set(x,D.hingeY,.025);
  for(const x of [-.40,.40])for(const y of [-.04,.04]){
   B.cylinder(g,[x,D.hingeY+y,.028],.0025,.040,M.steel,'Captive hinge-plate fixing through actual bore','z');
   B.mesh(g,socketHead(),M.steel,'Hinge-plate hex head').position.set(x,D.hingeY+y,.0485);
   const seat=B.band(g,[x,D.hingeY+y,.010],.0026,.004,.004,M.steel,'Retained rear hinge-fixing seat');seat.rotation.x=Math.PI/2;
  }
  for(const x of [-.39,-.13,.13,.39]){
   B.box(g,[x,D.hingeY,.0455],[.060,.016,.009],M.metal,'Fixed hinge shoe joined to mounting plate');
   const bore=seatBand(B,g,[x,D.hingeY,D.hingeZ],.0033,.011,.060,M.metal,'Fixed bored hinge knuckle');bore.rotation.z=Math.PI/2;
  }
  B.cylinder(g,[0,D.hingeY,D.hingeZ],.003,.88,M.steel,'Continuous pivot through real hinge bores','x');
  for(const side of [-1,1])B.cylinder(g,[side*.445,D.hingeY,D.hingeZ],.006,.010,M.steel,'Captive pivot end head','x');
  // The index plate contacts the existing upright side face. Holes match the pin's two end poses.
  const lockPorts=[{x:-(D.hingeZ+P.z-P.plateZ),y:D.hingeY+P.y-P.plateY,r:.0027},{x:-(D.hingeZ+P.y-P.plateZ),y:D.hingeY-P.z-P.plateY,r:.0027}];
  this.indexPlate=B.mesh(g,portedPlate(P.plateWidth,P.plateHeight,P.plateThickness,lockPorts,{radius:.005}),M.metal,'Welded index plate with two actual locking bores');this.indexPlate.rotation.y=Math.PI/2;this.indexPlate.position.set(P.plateX,P.plateY,P.plateZ);
  this.leaf=new T.Group();this.leaf.name='Manual wardroom leaf';this.leaf.userData.animated=true;this.leaf.position.set(0,D.hingeY,D.hingeZ);g.add(this.leaf);
  const leaf=this.leaf;
  for(const x of [-.26,0,.26]){
   const bore=seatBand(B,leaf,[x,0,0],.0033,.011,.070,M.metal,'Moving bored hinge knuckle');bore.rotation.z=Math.PI/2;
   B.box(leaf,[x,0,.021],[.070,.012,.022],M.metal,'Hinge tongue bonded to composite leaf');
  }
  const guide=seatBand(B,leaf,[-.460,P.y,P.z],.0025,.006,.014,M.steel,'Open-bore manual index-bolt guide');guide.rotation.z=Math.PI/2;
  B.box(leaf,[-.460,P.y+.007,P.z],[.014,.004,.016],M.metal,'Bolt-guide saddle joined to leaf underside');
  for(const side of [-1,1])B.box(leaf,[-.451,P.y,P.z+side*.0055],[.034,.0015,.0015],M.steel,'Open captive-bolt carrier rail');
  const stop=seatBand(B,leaf,[-.435,P.y,P.z],.0025,.0065,.004,M.steel,'Bored outer withdrawal stop for captive bolt head');stop.rotation.z=Math.PI/2;
  this.indexPin=new T.Group();this.indexPin.name='Manual captive indexing bolt';this.indexPin.userData.animated=true;leaf.add(this.indexPin);
  B.cylinder(this.indexPin,[-.4715,P.y,P.z],.0023,.037,M.steel,'Actual indexing bolt through guide and end-position bore','x');
  this.lockHandle=B.cylinder(this.indexPin,[-.450,P.y,P.z],.004,.006,M.yellow,'Manual indexing-bolt head between real axial stops','x');this.lockHandle.userData.noBatch=true;
  B.box(leaf,[0,0,.313],[D.leafWidth,D.leafThickness,D.leafDepth],M.paint,'Closed coated composite meal/work panel',.003);
  for(const x of [-.43,.43])B.box(leaf,[x,-.010,.313],[.012,.006,.57],M.metal,'Underside stiffener in contact with panel');
  for(const x of [-.43,.43]){
   B.box(g,[x,D.hingeY+.028,.08125],[.025,.014,.0685],M.metal,'Fixed opening-limit bracket joined to hinge plate');
   B.box(g,[x,D.hingeY+.014,.10],[.025,.014,.035],M.rubber,'Compliant ninety-degree opening stop');
  }
  B.mesh(g,formedCover(.72,.040,.044,{sheet:.002,radius:.003}),M.metal,'Returned folded-leaf receiving bracket').position.set(0,-.15,.021);
  for(const x of [-.25,.25])B.box(g,[x,-.15,.048],[.060,.040,.010],M.rubber,'Compliant folded-leaf back-face stop');
  for(const x of [-.065,.065])B.box(leaf,[x,.022,.565],[.025,.030,.040],M.dark,'Pull bridge end joined to panel');
  const pull=B.box(leaf,[0,.045,.593],[.156,.026,.022],M.yellow,'Manual fold/unfold pull');pull.userData.noBatch=true;this.targets.set(pull,{action:'fold'});
  this.targets.set(this.lockHandle,{action:'fold'});
  const foil=manufacturedSurface(ctx,'MERIDIAN held meal laminate',{family:'foil',color:0xc8c4ae,roughness:.65,metalness:1});B.materials.add(foil);
  for(let index=0;index<4;index++){
   const x=index%2?.23:-.23,z=index<2?.18:.455,holder=new T.Group();holder.position.set(x,0,z);leaf.add(holder);
   B.box(holder,[0,.009,0],[.20,.004,.25],M.paint,'Closed package channel base in contact with leaf');
   for(const side of [-1,1])B.box(holder,[side*.0965,.0193,0],[.003,.0166,.060],M.metal,'Hand-pull receiver joining the seam-channel webs');
   for(const side of [-1,1])for(const depth of [-.06,.06]){
    B.box(holder,[side*.0965,.0203,depth],[.003,.0186,.060],M.metal,'Seam-channel outer web joined to base');
    for(const y of [.0254,.0286])B.box(holder,[side*.08625,y,depth],[.0195,.002,.060],M.metal,'Opposed spring-channel jaw against sealed seam');
   }
   const tab=B.box(holder,[Math.sign(x)*.112,.020,0],[.030,.020,.050],M.yellow,'Meal-channel hand pull');tab.userData.noBatch=true;this.targets.set(tab,{action:'package',index});
   const packet=new T.Group();packet.name=`Finite held meal ${index+1}`;packet.userData.animated=true;packet.position.y=.027;packet.rotation.x=-Math.PI/2;holder.add(packet);
   const body=B.box(packet,[0,0,0],[.15,.22,.024],foil,'Closed flexible held food package',.009);body.userData.noBatch=true;
   this.targets.set(body,{action:'drink',index});
   for(const side of [-1,1]){
    B.box(packet,[side*.079,0,0],[.008,.235,.0012],M.paint,'Sealed seam captured in opposed side channels');
    B.box(packet,[0,side*.114,0],[.165,.008,.0012],M.paint,'Thermally welded package end seam');
   }
   const septum=B.cylinder(packet,[0,.13,0],.012,.025,M.rubber,'Self-sealing food package septum');septum.userData.noBatch=true;this.targets.set(septum,{action:'drink',index});
   this.packets.push({group:packet,body});
  }
  if(batch)this.batching=batchStatic(this.group,()=>{},{cell:0,mergeMaterials:false});B.adopt(this.group);this.update();
 }
 update(){
  this.leaf.rotation.x=(1-this.model.hinge.position)*Math.PI/2;
  this.indexPin.position.x=this.model.pin.position;
  for(let i=0;i<4;i++){const p=this.model.slots[i],v=this.packets[i];v.group.visible=!!p;if(p)v.body.scale.z=.45+.55*Math.min(1,p.waterKg/.25);}
 }
 dispose(){this.parts.dispose();}
}
