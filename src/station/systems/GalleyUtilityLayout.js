import {HEATER_SUPPORTS} from './GalleyHeater.js';
// One source for cutouts and actual tube endpoints. Authored future hardware, metres.
export const GALLEY_UTILITY=Object.freeze({
 waterInlet:Object.freeze({x:.82,y:-.69,r:.0065}),powerInlet:Object.freeze({x:-.90,y:-.73,r:.0105}),
 powerPasses:Object.freeze([-.82,.88].map(x=>Object.freeze({x,y:.30,r:.004}))),
 coilStarts:Object.freeze([.68,.63]),jacketPorts:Object.freeze([.155,.105].map(x=>Object.freeze({x,y:-.09,r:.0045}))),
 heaterBasePorts:Object.freeze([...([.245,.105].map(x=>Object.freeze({x,y:.175,r:.0045}))),...HEATER_SUPPORTS.map(p=>Object.freeze({x:p.x-.525,y:-(p.z+.125),r:.0045}))]),
 jacketBasePorts:Object.freeze(HEATER_SUPPORTS.map(p=>Object.freeze({x:p.x-.525,y:-(p.z+.13),r:.0045}))),
 bagOutlet:Object.freeze([.50,-.65,-.32]),
});
