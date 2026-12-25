import * as T from 'three';
import {formedCover} from './FormedCover.js';
import {portedPlate} from './PortedPlate.js';
import {buildPassivePadStandoffs} from './PassiveMountingSupports.js';

export const VECTOR_CONTROLLER_FEED_Y=.56;
const FEEDS=[-.38,.38].map(x=>({x,y:VECTOR_CONTROLLER_FEED_Y-.12,r:.0185}));

/** Proposed3mm formed controller case and actual command clearance bores.
 * Existing commands/display/bus own their logic; no circuit/pressure/strength model. */
export function buildVectorControllerEnclosure(B,g){
 const ports=[-.14,-.39].flatMap(y=>[-.27,0,.27].map(x=>({x,y,r:.0345})));
 // Keep the real overhead identification plate clear of the formed top edge.
 const body=B.mesh(g,formedCover(.9,.98,.377,{sheet:.003,radius:.025,ports}),B.mats.paint,'Closed central service controller enclosure');body.position.set(0,.12,-.1185);
 const rear=B.mesh(g,portedPlate(.9,.98,.003,FEEDS,{radius:.025}),B.mats.paint,'Closed controller rear mounting sheet');rear.position.set(0,.12,-.3085);
 const front=B.mesh(g,portedPlate(.85,.96,.016,ports,{radius:0}),B.mats.dark,'Gasketed controller front cover');front.position.set(0,.12,.078);
 buildPassivePadStandoffs(B,g,'Closed controller rear mounting sheet',[[-.34,-.24],[.34,-.24],[-.34,.48],[.34,.48]]);
 g.userData.controllerEnclosure={sheetM:.003,commandBores:ports.map(p=>({...p})),electricalFeedsImplemented:false,pressureAndStrengthQualified:false};return {body,rear,front};
}


/** Nominal face bearing between each existing connector bulk and the actual rear
 * cap. Real pins/insulation/circuit continuity are not represented by this ring. */
export function buildVectorControllerFeedSeats(B,g){
 const rear=g.children.find(m=>m.name==='Closed controller rear mounting sheet');if(!rear)throw new Error('Controller feed needs actual rear cap');
 const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);},capBack=bounds(rear).min.z;
 for(const[circuit,x]of[['power',-.38],['data',.38]]){
  const connector=g.children.find(m=>m.name===`${circuit} sealed bulkhead union`);if(!connector)throw new Error('Controller feed requires its actual connector');const unionFront=bounds(connector).max.z,depth=capBack-unionFront;if(!(depth>0))throw new Error('Controller feed bearing needs a positive actual seating gap');
  const shape=new T.Shape();shape.absarc(0,0,.026,0,Math.PI*2,false);const hole=new T.Path();hole.absarc(0,0,.010,0,Math.PI*2,true);shape.holes.push(hole);const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:16});geometry.translate(0,0,-depth/2);
  const m=B.mesh(g,geometry,B.mats.dark,'Controller connector-to-case face bearing');m.position.set(x,VECTOR_CONTROLLER_FEED_Y,(capBack+unionFront)/2);m.userData.controllerFeedBearing={circuit,unionFaceZ:unionFront,caseBackZ:capBack,fullElectricalCircuitQualified:false};
 }
 g.userData.controllerEnclosure.geometryFeedRoutesImplemented=true;
}
