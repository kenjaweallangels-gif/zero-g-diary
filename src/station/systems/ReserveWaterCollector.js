import * as T from 'three';
import {portedPlate} from './PortedPlate.js';

export const RESERVE_BAG_PORTS=Object.freeze([[.21,.28,.03],[-.21,.28,.005],[.21,-.28,-.53],[-.21,-.28,-.555]].map(([x,y,portY])=>Object.freeze({x,y,portY})));
export const RESERVE_RAW_PORT=Object.freeze([.41,-.565,-.30]);

/** Proposed3mm collector walls and two support bridges, not qualified fabrication,
 * seals, pressure/hold-up, welds or forces. Each wall is real closed material;
 * four separate inlet bores connect to the shared empty lumen. */
export function buildReserveWaterCollector(B,g){
 const M=B.mats,y=-.2625,h=.635;
 const left=B.mesh(g,portedPlate(.05,h,.003,RESERVE_BAG_PORTS.map(p=>({x:0,y:p.portY-y,r:.00825})),{radius:0}),M.steel,'Reserve collector left port wall');left.position.set(.4135,y,-.16);left.rotation.y=-Math.PI/2;
 B.box(g,[.4405,y,-.16],[.003,h,.05],M.steel,'Reserve collector right wall');
 const back=B.mesh(g,portedPlate(.024,h,.003,[{x:0,y:RESERVE_RAW_PORT[1]-y,r:.010}],{radius:0}),M.steel,'Reserve collector back outlet wall');back.position.set(.427,y,-.1835);
 B.box(g,[.427,y,-.1365],[.024,h,.003],M.steel,'Reserve collector front wall');
 for(const py of[-.5785,.0535])B.box(g,[.427,py,-.16],[.024,.003,.044],M.steel,'Reserve collector closed end');
 for(const py of[-.1,-.45])B.box(g,[.446,py,-.16],[.008,.025,.03],M.metal,'Reserve collector support bridge to retained upright');
 B.pipe(g,[[.427,RESERVE_RAW_PORT[1],-.185],[...RESERVE_RAW_PORT]],.008,M.steel,'Reserve collector outlet to raw-water union',{precise:true});
 g.userData.reserveCollector={wallThicknessM:.003,outerBoundsM:[[.412,-.58,-.185],[.442,.055,-.135]],rawPortM:[...RESERVE_RAW_PORT],holdUpModelQualified:false,sealsQualified:false,supportForcesQualified:false};
}

/** Retain the union's outer envelope, with an explicit bore clear of the old12mm
 * branch. Fixed facets preserve that bore in Lite; phase/seal/reducer remain open. */
export function reserveRawUnion(B,g,p,r,length){
 const Lathe=T.ExactLatheGeometry||T.LatheGeometry,geometry=new Lathe([[.01225,-length/2],[r,-length/2],[r,length/2],[.01225,length/2],[.01225,-length/2]].map(p=>new T.Vector2(...p)),32);geometry.normalizeNormals();
 const m=B.mesh(g,geometry,B.mats.dark,'raw-water sealed bulkhead union');m.position.set(...p);m.rotation.x=Math.PI/2;return m;
}
