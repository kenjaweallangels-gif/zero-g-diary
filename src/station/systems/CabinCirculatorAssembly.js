import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {formedCover} from './FormedCover.js';
import {portedPlate} from './PortedPlate.js';
import {socketHead} from './SocketHead.js';
import {pleatedFilter} from './PleatedFilter.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {batchStatic} from '../../core/StaticBatcher.js';
import {MERIDIAN_CIRCULATOR as D} from '../MeridianLayout.js';
import {MOUNTING_RAIL as R} from '../interior/MountingRailProfile.js';

/** Closed local plenum, pleated retained filter and guarded axial outlet. All
 * dimensions/finishes are authored hardware, not flight measurements or qualification. */
export class CabinCirculatorAssembly {
 constructor(ctx,model,{batch=true}={}){
  this.model=model;this.parts=new ServiceParts(ctx,{name:'MERIDIAN AIR'});const B=this.parts,M=B.mats;
  this.group=B.root;this.targets=new Map();
  const g=B.assembly('meridian-circulator','Циркуляция воздуха МЕРИДИАНА','Shared VECTOR electrical bus; local air return',null,{role:'Filtered local cabin-air recirculation, no gas source',serviceAccess:'Retained filter withdrawal after motor isolation and coast'});
  g.position.set(D.x,D.y,D.z);g.rotation.x=Math.PI/2;this.frame=g;
  // Preserve at least sixteen bore facets through production geometry LOD. A
  // six-sided duct/bearing cuts the real rotating and sliding parts on Low.
  const band=(parent,p,inner,outer,length,mat,name)=>{const h=length/2,profile=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(v=>new T.Vector2(...v)),geometry=new T.LatheGeometry(profile,Math.max(32,16/(globalThis.__THREE_DETAIL??1)));geometry.normalizeNormals();const m=B.mesh(parent,geometry,mat,name);m.position.set(...p);m.rotation.x=Math.PI/2;return m;};
  const outer=D.trackAcross-R.width/2-.0045,mounts=[-.43,.43].flatMap(x=>[-.23,.23].map(y=>({x,y,r:.0028}))),fixings=[...[-.47,.47].flatMap(x=>[-.75,.75].map(y=>({x,y,r:.0017}))),...mounts];
  B.mesh(g,formedCover(1,2*outer,.018,{sheet:.0015,radius:.006,ports:fixings}),M.paint,'Returned bay guard with real fixing bores').position.z=.002;
  for(const x of [-.47,.47]){
   B.mesh(g,formedCover(.028,2*outer,.022,{sheet:.0015,radius:.003,ports:[-.75,.75].map(y=>({x:0,y,r:.0017}))}),M.metal,'Bored load upright joined to bay guard').position.set(x,0,-.0015);
   for(const y of [-.75,.75]){
    B.cylinder(g,[x,y,-.001],.0015,.030,M.steel,'Captive guard fixing through actual bore','z');B.mesh(g,socketHead(.0035,.003,{driveRadius:.0013,driveDepth:.0018}),M.steel,'Accessible guard hex head').position.set(x,y,.0125);
   }
   for(const side of [-1,1]){
    const railOuter=D.trackAcross+R.width/2,jawY=side*(railOuter+outer)/2,jawHeight=railOuter-outer;
    B.box(g,[x,jawY,-.004],[.055,jawHeight,.008],M.metal,'Rear rail clamp jaw');B.box(g,[x,jawY,R.depth+.004],[.055,jawHeight,.008],M.metal,'Front rail clamp jaw');
    B.mesh(g,portedPlate(.055,.008,R.depth+.016,[{x:0,y:0,r:.0028}],{radius:.0005,curveSegments:8}),M.metal,'Bored clamp bridge around actual track').position.set(x,side*(railOuter+.004),R.standOff);
    B.box(g,[x,side*(outer+.00225),R.standOff],[.055,.0045,R.depth],M.rubber,'Compressed clamp isolator');B.box(g,[x,side*(outer-.012),-.001],[.055,.024,.006],M.metal,'Clamp load return to upright');
    B.cylinder(g,[x,side*(railOuter+.004),.006],.0025,.036,M.steel,'Clamp preload bolt through bridge bore','z');B.mesh(g,socketHead(),M.steel,'Captive clamp preload head').position.set(x,side*(railOuter+.004),.0255);
   }
  }
  // Four formed standoffs connect the plenum to the retained bay's structural uprights.
  for(const p of mounts){
   B.mesh(g,portedPlate(.060,.080,.013,[{x:0,y:0,r:.0028}]),M.metal,'Bored plenum mounting shoe against bay guard').position.set(p.x,p.y,.0175);
   B.cylinder(g,[p.x,p.y,.014],.0025,.032,M.steel,'Plenum fixing through matching rear plate, shoe and guard bores','z');B.mesh(g,socketHead(.004,.004,{driveRadius:.0015,driveDepth:.002}),M.steel,'Retained plenum fixing head against rear plate').position.set(p.x,p.y,.028);
   band(g,[p.x,p.y,.008],.0026,.004,.003,M.steel,'Captive plenum receiving seat against guard');
  }
  B.mesh(g,portedPlate(.92,.58,.002,mounts,{radius:.008}),M.metal,'Closed plenum rear plate with actual fixing bores').position.z=.025;
  const guidePoints=Array.from({length:3},(_,i)=>{const a=(30+i*120)*Math.PI/180;return{x:D.filterX+.160*Math.cos(a),y:.160*Math.sin(a),r:.0031};});
  const coverFixings=[-.42,.42].flatMap(x=>[-.25,.25].map(y=>({x,y,r:.0028})));
  const ports=[{x:D.filterX,y:0,r:.140},{x:D.fanX,y:0,r:.140},...guidePoints,{x:0,y:-.215,r:.0045},...coverFixings];
  B.mesh(g,formedCover(.92,.58,.296,{sheet:.002,radius:.008,ports}),M.paint,'Closed returned plenum cover with real air and shaft openings').position.z=.174;
  for(const p of coverFixings){
   band(g,[p.x,p.y,.173],.003,.005,.294,M.steel,'Bored cover receiving column seated on actual rear plate');
   B.cylinder(g,[p.x,p.y,.315],.0025,.018,M.steel,'Captive front-cover screw through actual bore into receiver','z');B.mesh(g,socketHead(.004,.005,{driveRadius:.0015,driveDepth:.002}),M.steel,'Accessible front-cover hex head against sheet').position.set(p.x,p.y,.3245);
  }
  const filterMat=manufacturedSurface(ctx,'Dry pleated particulate medium',{family:'finecloth',color:0xd4cdb5,roughness:.96});B.materials.add(filterMat);
  this.filter=new T.Group();this.filter.name='Retained service filter cartridge';this.filter.userData.animated=true;this.filter.position.set(D.filterX,0,D.faceZ);g.add(this.filter);
  band(g,[D.filterX,0,.323],.140,.151,.002,M.rubber,'Compressed cartridge seal seated on actual front sheet');
  band(this.filter,[0,0,0],.137,D.filterRadius,.012,M.dark,'Closed anodized cartridge edge capturing pleated medium');
  B.mesh(this.filter,pleatedFilter(),filterMat,'Closed pleated filter sheet with physical section').position.z=-.018;
  for(const p of guidePoints){
   band(g,[p.x,p.y,.272],.0031,.009,.096,M.steel,'Fixed open-bore captive-filter guide');
   B.mesh(g,portedPlate(.024,.024,.010,[{x:0,y:0,r:.0031}],{radius:.001}),M.metal,'Bored filter-guide receiving support').position.set(p.x,p.y,.222);
   const sign=Math.sign(p.y),start=p.y+sign*.012,end=sign*.289;
   B.box(g,[p.x,(start+end)/2,.222],[.020,Math.abs(end-start),.010],M.metal,'Guide support rib joined to actual plenum sidewall');
   B.cylinder(this.filter,[p.x-D.filterX,p.y,-.120],.0028,.24,M.steel,'Retained filter guide shaft through actual cover bore','z');
  }
  for(const x of [-.15,.15])B.box(this.filter,[x,0,.013],[.020,.025,.020],M.metal,'Pull end joined to cartridge ring');
  const pull=B.box(this.filter,[0,0,.027],[.32,.020,.018],M.yellow,'Manual retained-filter pull');pull.userData.noBatch=true;this.targets.set(pull,{action:'filter'});this.pull=pull;
  // The outlet duct, guard and motor remain fixed while the filter is serviced.
  band(g,[D.fanX,0,.264],.138,.140,.112,M.metal,'Outlet duct wall joined to actual front bore');
  band(g,[D.fanX,0,.324],.137,.153,.008,M.metal,'Supported outlet safety-guard rim');
  for(const y of [-.12,-.09,-.06,-.03,0,.03,.06,.09,.12]){
   const half=Math.sqrt(.139*.139-y*y);B.cylinder(g,[D.fanX,y,.325],.0015,half*2,M.steel,'Safety-guard wire joined to both rim edges','x');
  }
  for(let i=0;i<3;i++){
   const a=i*Math.PI*2/3,c=Math.cos(a),s=Math.sin(a),arm=B.box(g,[D.fanX+.081*c,.081*s,.216],[.115,.010,.006],M.metal,'Motor spider from duct wall to stationary motor');arm.rotation.z=a;
  }
  band(g,[D.fanX,0,.218],.0032,.029,.040,M.dark,'Stationary motor shell with actual shaft bore on three attached arms');
  band(g,[D.fanX,0,.241],.0032,.012,.006,M.steel,'Open motor shaft-bearing sleeve');
  this.rotor=new T.Group();this.rotor.name='Powered axial impeller';this.rotor.userData.animated=true;this.rotor.position.set(D.fanX,0,.263);g.add(this.rotor);
  B.cylinder(this.rotor,[0,0,-.010],.003,.038,M.steel,'Rotating shaft through motor bearing','z');band(this.rotor,[0,0,0],.003,.026,.022,M.dark,'Bored impeller hub on rotating shaft');
  const blade=new T.Shape();blade.moveTo(.022,-.007);blade.lineTo(.124,-.012);blade.quadraticCurveTo(.128,.016,.108,.036);blade.lineTo(.022,.012);blade.closePath();
  for(let i=0;i<6;i++){const geometry=new T.ExtrudeGeometry(blade,{depth:.0012,bevelEnabled:false,curveSegments:6});geometry.rotateX(22*Math.PI/180);const m=B.mesh(this.rotor,geometry,M.dark,'Closed pitched axial impeller blade joined to hub');m.rotation.z=i*Math.PI/3;}
  B.box(g,[0,.226,.326],[.55,.075,.008],M.dark,'Supported live circulation readout bezel');this.readout=B.label(g,[0,.226,.3301],[.535,.063],'',{live:true});
  B.cylinder(g,[0,-.215,.322],.012,.014,M.steel,'Selector bearing seated in real cover bore','z');
  this.selector=new T.Group();this.selector.name='Manual air-circulation selector';this.selector.userData.animated=true;this.selector.position.set(0,-.215,.339);g.add(this.selector);
  B.cylinder(this.selector,[0,0,-.010],.004,.032,M.steel,'Selector shaft through cover bore','z');
  const knob=B.box(this.selector,[0,.018,0],[.014,.065,.016],M.yellow,'Manual OFF QUIET BOOST selector');knob.userData.noBatch=true;this.targets.set(knob,{action:'mode'});
  B.label(g,[0,-.153,.3241],[.135,.022],'ЦИРКУЛЯЦИЯ');
  if(batch)this.batching=batchStatic(this.group,()=>{},{cell:0,mergeMaterials:false});B.adopt(this.group);this.update(true);
 }
 update(force=false){
  const m=this.model;this.filter.position.z=D.faceZ+m.filter.position;this.rotor.rotation.z=m.angle;this.selector.rotation.z=(1-m.mode)*Math.PI/3;
  const now=m.elapsedS*1000,state=(m.sealed?m.mode:m.rpm>=60?4:3)+(m.supplyPower?0:8);
  if(force||state!==this.readoutState||now-(this.drawAt??-Infinity)>400){this.drawAt=now;this.readoutState=state;this.readout?.draw([`${Math.round(m.rpm)} об/мин · ${(m.flowM3s*3600).toFixed(0)} м³/ч · ${m.powerWatts.toFixed(1)} Вт`,m.sealed?['ОТКЛЮЧЁН','ТИХИЙ','УСИЛЕННЫЙ'][m.mode]:m.rpm>=60?'ВЫБЕГ · ЖДИТЕ':'ФИЛЬТР · ПУСК ЗАПРЕЩЁН'],m.supplyPower);}
 }
 dispose(){this.parts.dispose();}
}
