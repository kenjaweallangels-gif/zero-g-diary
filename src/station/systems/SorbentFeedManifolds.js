import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {airSheetJunction,airBranchSupport} from './AirBranchJunctions.js';

export const SORBENT_FEED=Object.freeze({source:Object.freeze([22.275,-8.25,-1.18]),beds:Object.freeze([23.325,24.375]),y:-8.62,z:-1.43,half:.07,wall:.003,bore:.0465});

/** A single fan trunk supplies two separate bed valve ends through real bores.
 * Existing room air model/bed interlocks are untouched; junction gas hold-up,
 * tube inner walls and endpoint valve/seal material remain unqualified. */
export function buildSorbentFeedManifolds(B,bays){
 const M=B.mats,g=B.assembly('vector-sorbent-feed','Shared fan feed and two sorbent branches','air',new T.Matrix4()),{source,beds,y,z,half:h}=SORBENT_FEED,air=(name,points)=>B.pipe(g,points,.045,M.paint,name,{precise:true,bendLimit:.135});
 air('Shared fan outlet to sorbent feed tee',[[...source],[source[0],source[1],-1.35],[source[0],y,z],[beds[0]-h,y,z]]);
 air('Sorbent feed tee to second bed elbow',[[beds[0]+h,y,z],[beds[1]-h,y,z]]);
 for(const[i,x]of beds.entries()){
  airSheetJunction(B,g,x,SORBENT_FEED,i===0,'Sorbent feed');air('Sorbent feed branch to retained bed valve',[[x,y,z+h],[x,y,-1.11]]);airBranchSupport(B,g,bays,x,h,SORBENT_FEED,'Sorbent feed');
 }
 for(const x of[22.55,23.65]){
  const clamp=B.mesh(g,portedPlate(.12,.12,.045,[{x:0,y:0,r:.0465}],{radius:0}),M.dark,'Sorbent feed straight bored support');clamp.position.set(x,y,z);clamp.rotation.y=Math.PI/2;airBranchSupport(B,g,bays,x,.06,SORBENT_FEED,'Sorbent feed');
 }
 g.userData.sorbentFeed={sourceM:[...source],bedEndsM:beds.map(x=>[x,y,-1.11]),wallThicknessM:.003,portRadiusM:.0465,pressureAndHoldUpQualified:false,sealsQualified:false,supportForcesQualified:false};return g;
}
