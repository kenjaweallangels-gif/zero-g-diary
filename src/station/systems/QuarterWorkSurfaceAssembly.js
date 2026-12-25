import * as T from 'three';
import {PRIVATE_WORK_SURFACE as D} from '../QuarterWorkSurfaceLayout.js';
import {portedPlate} from './PortedPlate.js';
import {batchStatic} from '../../core/StaticBatcher.js';
import {socketHead} from './SocketHead.js';

let sector;
function limitSector(){
 if(sector)return sector;const s=new T.Shape(),a=-.15,b=Math.PI/2+.15,r=.038,t=.0032;
 s.moveTo(.050*Math.cos(a),.050*Math.sin(a));s.absarc(0,0,.050,a,b,false);s.lineTo(.027*Math.cos(b),.027*Math.sin(b));s.absarc(0,0,.027,b,a,true);s.closePath();
 const hole=new T.Path();hole.moveTo(r+t,0);hole.absarc(0,0,r+t,0,Math.PI/2,false);hole.absarc(0,r,t,Math.PI/2,Math.PI*1.5,false);hole.absarc(0,0,r-t,Math.PI/2,0,true);hole.absarc(r,0,t,Math.PI,Math.PI*2,false);hole.closePath();s.holes.push(hole);
 sector=new T.ExtrudeGeometry(s,{depth:.002,bevelEnabled:false,curveSegments:24});sector.translate(0,0,-.001);return sector;
}

/** Foldable coated work surface with interleaved bored hinge and visible ninety-degree travel sector. */
export class QuarterWorkSurfaceAssembly{
 constructor(B,model,index,{batch=true}={}){
  this.model=model;this.group=new T.Group();this.group.name='Private folding work surface';const M=B.mats;
  const root=B.assembly(`CQ${index+1}-WORK`,'Личная рабочая поверхность','Ручной шарнир; без питания',null,{mounting:'Cabin acoustic side panel, four threaded fixings',serviceAccess:'Visible outer pull, no automatic deployment',role:'Retained foldable workspace; one finite personal carrier at a time'});this.group.add(root);root.position.set(D.x,D.y,D.z);
  const ports=[];for(const x of [-.15,.15])for(const y of [-.04,.04])ports.push({x,y,r:.0028});
  this.wallPlate=B.mesh(root,portedPlate(.38,.14,.007,ports,{radius:.004,curveSegments:6}),M.paint,'Bored side-panel mounting plate');this.wallPlate.rotation.y=Math.PI/2;this.wallPlate.position.x=-.0315;
  for(const z of [-.15,.15])for(const y of [-.04,.04]){
   B.cylinder(root,[-.0345,y,z],.0025,.013,M.steel,'Wall fixing threaded into acoustic panel','x');const head=B.mesh(root,socketHead(),M.steel,'Captive wall head with blind hex drive');head.rotation.y=Math.PI/2;head.position.set(-.0265,y,z);
  }
  for(const z of [-.144,-.048,.048,.144]){
   B.box(root,[-.0185,0,z],[.019,.026,.036],M.metal,'Fixed hinge shoe against mounting plate');const bearing=B.band(root,[0,0,z],.0048,.011,.040,M.metal,'Bored fixed hinge knuckle');bearing.rotation.x=Math.PI/2;
  }
  B.cylinder(root,[0,0,0],.004,.34,M.steel,'Continuous hinge pivot through real bores','z');B.cylinder(root,[0,0,-.174],.007,.008,M.steel,'Captive pivot head','z');
  const nut=B.band(root,[0,0,.171],.0038,.006,.005,M.steel,'Retained threaded pivot end');nut.rotation.x=Math.PI/2;
  this.limit=B.mesh(root,limitSector(),M.metal,'Closed sector plate with actual curved travel slot');this.limit.position.z=-.195;
  B.box(root,[-.013,.048,-.195],[.030,.004,.018],M.metal,'Sector bracket joined to wall mounting plate');
  this.leaf=new T.Group();this.leaf.userData.animated=true;root.add(this.leaf);const leaf=this.leaf;
  for(const z of [-.096,0,.096]){
   const bearing=B.band(leaf,[0,0,z],.0048,.011,.052,M.metal,'Bored moving hinge knuckle');bearing.rotation.x=Math.PI/2;
   B.box(leaf,[.017,0,z],[.020,.010,.044],M.metal,'Moving hinge tongue joined to ledge');
  }
  B.box(leaf,[.198,0,0],[.364,D.thickness,D.depth],M.paint,'Closed coated composite working panel',.003);
  for(const x of [-.06,.06])for(const z of [-.07,.07])B.box(leaf,[.198+x,D.thickness/2+.00025,z],[.016,.0005,.016],M.rubber,'Work-ledge touch-fastener patch');
  for(const z of [-.165,.165])B.box(leaf,[.199,-.009,z],[.358,.006,.012],M.metal,'Underside stiffener against working panel');
  for(const z of [-.12,.12]){
   const tab=B.mesh(leaf,portedPlate(.024,.026,.002,[{x:.004,y:0,r:.003}],{radius:.002,curveSegments:6}),M.metal,'Equipment tether eye with real bore');tab.rotation.x=Math.PI/2;tab.position.set(.368,-.007,z);
  }
  this.handle=B.box(leaf,[.380,.002,0],[.012,.026,.080],M.yellow,'Manual work-surface pull and release',.003);this.handle.userData.noBatch=true;
  this.stopPin=B.cylinder(leaf,[.038,0,-.1895],.0025,.024,M.steel,'Travel-stop stud in actual sector slot','z');
  this.update();if(batch)batchStatic(this.group,()=>{},{cell:0,mergeMaterials:false});B.adopt(this.group);
 }
 update(){this.leaf.rotation.z=(1-this.model.hinge.position)*Math.PI/2;}
}
