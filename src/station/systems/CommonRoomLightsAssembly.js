import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {formedCover} from './FormedCover.js';
import {portedPlate} from './PortedPlate.js';
import {socketHead} from './SocketHead.js';
import {MERIDIAN_COMMON_LIGHTS as D} from '../MeridianLayout.js';
import {MOUNTING_RAIL as R} from '../interior/MountingRailProfile.js';
import {batchStatic} from '../../core/StaticBatcher.js';

/** Authored manually selected lamp circuit and passive bay guards. No cosmetic
 * instruments: the one readout shows this circuit's actual shared-bus state. */
export class CommonRoomLightsAssembly {
 constructor(ctx,model,{batch=true}={}){
  this.model=model;this.parts=new ServiceParts(ctx,{name:'MERIDIAN COMMON LIGHTS'});const B=this.parts,M=B.mats;this.group=B.root;this.guards=[];
  const outer=D.trackAcross-R.width/2-.0045;
  for(const [index,x,top]of [[0,D.x,true],[1,D.x,false],[2,D.secondX,false]]){
   const g=B.assembly(`meridian-common-bay-${index}`,top?'Общий свет: ручной селектор':'Защитная панель сервисного пространства',top?'Shared VECTOR 120 V lamp circuit':'Passive guarded service volume',null,{mounting:'Four clamps on the retained bay seat tracks',role:top?'Three-position common-room light selection and actual power readout':'Captive thin-sheet closeout, no duplicated galley controls'});
   g.position.set(x,D.y+(top?D.wall:-D.wall),0);g.rotation.x=top?Math.PI/2:-Math.PI/2;this.guards.push(g);
   const ports=[-.47,.47].flatMap(x=>[-.75,.75].map(y=>({x,y,r:.0017})));if(top)ports.push({x:0,y:.02,r:.008});
   B.mesh(g,formedCover(1,2*outer,.018,{sheet:.0015,radius:.006,ports}),M.paint,'Returned thin-sheet guard with actual fixing bores').position.z=.002;
   for(const x of [-.47,.47]){
    B.mesh(g,formedCover(.028,2*outer,.022,{sheet:.0015,radius:.003,ports:[-.75,.75].map(y=>({x:0,y,r:.0017}))}),M.metal,'Bored receiving upright touching guard inner face').position.set(x,0,-.0015);
    for(const y of [-.75,.75]){
     B.cylinder(g,[x,y,-.001],.0015,.030,M.steel,'Captive guard screw through real panel and upright bores','z');B.mesh(g,socketHead(.0035,.003,{driveRadius:.0013,driveDepth:.0018}),M.steel,'Accessible captive guard screw head').position.set(x,y,.0125);
     const nut=B.band(g,[x,y,-.0145],.0016,.0035,.004,M.steel,'Retained rear fixing seat touching upright return');nut.rotation.x=Math.PI/2;
    }
    for(const side of [-1,1]){
     const railOuter=D.trackAcross+R.width/2,jawY=side*(railOuter+outer)/2,jawHeight=railOuter-outer;
     B.box(g,[x,jawY,-.004],[.055,jawHeight,.008],M.metal,'Rear rail clamp jaw');B.box(g,[x,jawY,R.depth+.004],[.055,jawHeight,.008],M.metal,'Front rail clamp jaw');
     B.mesh(g,portedPlate(.055,.008,R.depth+.016,[{x:0,y:0,r:.0028}],{radius:.0005,curveSegments:8}),M.metal,'Bored outer clamp bridge clear of rail').position.set(x,side*(railOuter+.004),R.standOff);
     B.box(g,[x,side*(outer+.00225),R.standOff],[.055,.0045,R.depth],M.rubber,'Compressed rail isolator');B.box(g,[x,side*(outer-.012),-.001],[.055,.024,.006],M.metal,'Clamp load return joined to upright');
     B.cylinder(g,[x,side*(railOuter+.004),.006],.0025,.036,M.steel,'Clamp preload bolt through bridge bore','z');B.mesh(g,socketHead(),M.steel,'Captive rail preload head').position.set(x,side*(railOuter+.004),.0255);
    }
   }
  }
  const g=this.guards[0],front=.091;
  B.mesh(g,formedCover(.54,.38,.080,{sheet:.0015,radius:.008,ports:[{x:-.17,y:-.055,r:.009}]}),M.paint,'Returned lamp-control enclosure with actual switch bore').position.z=.051;
  B.mesh(g,portedPlate(.53,.37,.002,[{x:0,y:.02,r:.008}]),M.metal,'Controller rear plate with real service feedthrough').position.z=.012;
  const feed=B.band(g,[0,.02,.004],.006,.0078,.020,M.rubber,'Rear service-feedthrough grommet in actual panel bore');feed.rotation.x=Math.PI/2;
  const feedLip=B.band(g,[0,.02,.014],.006,.012,.002,M.rubber,'Grommet retaining lip against controller rear plate');feedLip.rotation.x=Math.PI/2;
  B.box(g,[.055,.015,.026],[.30,.23,.0016],M.dark,'Retained controller PCB');
  for(const x of [-.07,.18])for(const y of [-.08,.11])B.cylinder(g,[x,y,.020],.003,.010,M.steel,'PCB support standoff against rear plate','z');
  B.box(g,[.055,.005,.047],[.065,.050,.035],M.dark,'Lamp switching contact block');B.box(g,[.15,-.06,.045],[.065,.045,.032],M.dark,'Retained power terminal');
  const profile=[[.0043,-.009],[.0088,-.009],[.0088,.009],[.0043,.009],[.0043,-.009]].map(p=>new T.Vector2(...p));
  const bearing=B.mesh(g,new T.LatheGeometry(profile,Math.max(32,16/(globalThis.__THREE_DETAIL??1))),M.steel,'Open switch-shaft bearing through cover');bearing.position.set(-.17,-.055,front-.001);bearing.rotation.x=Math.PI/2;
  const seat=B.band(g,[-.17,-.055,front+.002],.009,.016,.004,M.steel,'Retaining ring against actual cover face');seat.rotation.x=Math.PI/2;
  this.selector=new T.Group();this.selector.name='Manual three-position lamp selector';this.selector.userData.animated=true;this.selector.position.set(-.17,-.055,.107);g.add(this.selector);
  B.cylinder(this.selector,[0,0,-.013],.004,.038,M.steel,'Retained rotating selector shaft','z');const hub=B.band(this.selector,[0,0,0],.004,.022,.012,M.yellow,'Bored selector hub seated on shaft');hub.rotation.x=Math.PI/2;
  const handle=B.box(this.selector,[0,.037,.001],[.014,.034,.012],M.yellow,'Bonded manual selector lever');handle.userData.noBatch=true;this.handle=handle;
  B.cylinder(this.selector,[0,0,.008],.022,.004,M.yellow,'Selector hub end cap','z');
  this.readout=B.label(g,[.085,.050,.1031],[.225,.085],'',{live:true});B.box(g,[.085,.050,.097],[.237,.097,.012],M.dark,'Supported power readout bezel');
  B.label(g,[0,.148,.0911],[.44,.030],'ОБЩИЙ СВЕТ');
  for(let i=0;i<3;i++){const angle=(1-i)*Math.PI/3;B.label(g,[-.17-.075*Math.sin(angle),-.055+.075*Math.cos(angle),.0911],[.060,.018],['ОТКЛ','НОЧЬ','РАБОТА'][i]);}
  if(batch)this.batching=batchStatic(this.group,()=>{},{cell:0,mergeMaterials:false});B.adopt(this.group);this.update(true);
 }
 update(force=false){const m=this.model;this.selector.rotation.z=(1-m.selector.position)*Math.PI/3;const now=performance.now();if(force||now-(this.drawAt||-Infinity)>500){this.drawAt=now;this.readout?.draw([`${m.fixtureCount} светильников`,`${m.supplyPower?'120':'0'} В · ${m.powerWatts.toFixed(2)} Вт`],m.supplyPower);}}
 dispose(){this.parts.dispose();}
}
