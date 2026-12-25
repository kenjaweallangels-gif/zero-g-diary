import * as T from 'three';
import {GALLEY_UTILITY as U} from './GalleyUtilityLayout.js';

/** Physical interfaces/routes for the existing finite consumer model, not a pressure-flow solver. */
export function buildGalleyUtilities(B,g){
 const M=B.mats,collar=(p,inner,outer,length,name,axis='z')=>{const m=B.band(g,p,inner,outer,length,M.steel,name);if(axis==='z')m.rotation.x=Math.PI/2;else if(axis==='x')m.rotation.z=Math.PI/2;return m;};
 for(const [port,r,kind]of [[U.waterInlet,.006,'Water'],[U.powerInlet,.010,'Power']]){
  B.cylinder(g,[port.x,port.y,-.36],r,.08,kind==='Water'?M.steel:M.rubber,`${kind} bulkhead interface through real backplane bore`,'z');
  collar([port.x,port.y,-.355],r+.0001,r+.006,.006,`${kind} bulkhead flange seated on backplane`);
  collar([port.x,port.y,-.385],r+.0001,r+.005,.006,`${kind} retained rear bulkhead coupling nut`);
 }
 // The water inlet lands at a fixed rear bladder fitting; only its front membrane collapses.
 collar([U.waterInlet.x,U.waterInlet.y,-.32],.0061,.008,.008,'Rigid bladder refill neck fixed to rear membrane');
 B.box(g,[U.waterInlet.x,U.waterInlet.y-.055,-.385],[.045,.055,.032],M.dark,'Refill isolation actuator on bulkhead valve');
 B.cylinder(g,[U.waterInlet.x,U.waterInlet.y-.01375,-.385],.004,.0275,M.steel,'Side actuator stem leaving axial water inlet clear');
 B.box(g,[U.waterInlet.x,U.waterInlet.y-.095,-.388],[.055,.025,.056],M.metal,'Refill actuator cradle contacting inner backplane skin');
 const bag=U.bagOutlet,quarter=[[...bag]];for(let i=0;i<=12;i++){const a=-Math.PI/2+i*Math.PI/24;quarter.push([bag[0],bag[1]+.009+.009*Math.sin(a),bag[2]-.003-.009*Math.cos(a)]);}
 collar([bag[0],bag[1],bag[2]-.0015],.0045,.006,.003,'Fixed bladder outlet neck with actual pipe bore');
 B.pipe(g,[...quarter,[.50,-.48,-.332],[.70,-.48,-.332],[.70,-.48,-.20],[.70,-.455,-.20]],.004,M.steel,'Potable bladder outlet through cassette roof to filter inlet');
 B.vessel(g,[.70,-.30,-.20],.045,.22,M.paint,'Replaceable point-of-use filter cartridge');
 for(const y of [-.37,-.23]){
  collar([.70,y,-.20],.0451,.050,.018,'Captured filter clamp connected to service cover','y');
  B.box(g,[.70,y,-.0595],[.025,.020,.181],M.metal,'Filter clamp standoff to load-spreading cover pad');
  B.box(g,[.70,y,.032],[.05,.04,.002],M.metal,'Filter support pad touching inner cover sheet');
 }
 for(const y of [-.455,-.145])B.cylinder(g,[.70,y,-.20],.008,.025,M.steel,'Filter threaded inlet/outlet boss');
 B.pipe(g,[[.70,-.145,-.20],[.70,-.10,-.20]],.004,M.steel,'Filtered water outlet to actual splitter');
 B.cylinder(g,[.70,-.10,-.20],.008,.024,M.steel,'Filtered-water branch tee body','x');
 B.pipe(g,[[.70,-.10,-.20],[.40,-.10,-.20],[.40,-.02,-.15],[.455,-.02,-.15]],.004,M.steel,'Filtered room-temperature branch to selector left inlet');
 B.pipe(g,[[.70,-.10,-.20],[.77,-.10,-.20],[.77,-.10,-.30],[.77,.25,-.30],[.68,.25,-.30]],.004,M.steel,'Filtered heater supply through cut lower enclosure skin');
 B.pipe(g,[[.63,.25,-.30],[.63,-.09,-.30],[.65,-.09,-.15],[.65,-.02,-.15],[.595,-.02,-.15]],.004,M.steel,'Hot coil return through cut lower skin to selector right inlet');
 for(const x of U.coilStarts){
  B.pipe(g,[[x,.355,-.15],[x,.355,-.346],[x,.25,-.346],[x,.25,-.30]],.004,M.steel,'Coil wet tail through actual rear insulation bore',{bendLimit:.012});
  const reducer=B.mesh(g,new T.CylinderGeometry(.0095,.004,.020,32),M.steel,'19-to-8 mm welded coil-tail reducer');reducer.rotation.x=Math.PI/2;reducer.position.set(x,.355,-.14);
  collar([x,.355,-.315],.0042,.007,.024,'Retained sleeve through heater jacket insulation');
 }
 // The power harness ends at the two real appliance controllers, not an arbitrary blank panel.
 for(const x of [-.0045,.0045])collar([U.powerInlet.x+x,U.powerInlet.y,-.406],.0037,.0045,.012,'Individual branch strain relief inside common power connector');
 B.pipe(g,[[U.powerInlet.x-.0045,U.powerInlet.y,-.412],[U.powerInlet.x-.0045,-.73,-.54],[-1.025,-.73,-.54],[-1.025,.30,-.54],[-.82,.30,-.54],[-.82,.30,-.315]],.0035,M.rubber,'Warmer power harness from bulkhead through backplane to isolated controller');
 B.pipe(g,[[U.powerInlet.x+.0045,U.powerInlet.y,-.412],[U.powerInlet.x+.0045,-.73,-.54],[U.powerInlet.x+.0045,-.90,-.54],[1.025,-.90,-.54],[1.025,.30,-.54],[.88,.30,-.54],[.88,.30,.0475]],.0035,M.rubber,'Dispenser power harness from bulkhead through backplane to controller termination');
 for(const p of [[-.82,.30,-.3025],[.88,.30,.060]])B.cylinder(g,p,.008,.025,M.dark,'Captive controller power entry with strain relief','z');
 for(const port of U.powerPasses)collar([port.x,port.y,-.355],.0037,.007,.006,'Power pass-through grommet on actual backplane bore');
 for(const x of [-1.025,1.025])for(const y of [-.50,-.15,.20]){
  collar([x,y,-.54],.0037,.006,.020,'Retained rear vertical harness saddle','y');
  B.pipe(g,[[x,y,-.534],[Math.sign(x)*1.0,y,-.360]],.004,M.metal,'Rear harness saddle support to inner backplane skin');
 }
 for(const x of [-.5,0,.5]){
  collar([x,-.90,-.54],.0037,.006,.020,'Retained rear transverse harness saddle','x');
  B.pipe(g,[[x,-.90,-.534],[x,-.78,-.360]],.004,M.metal,'Transverse harness saddle support to inner backplane skin');
 }
 return U;
}
