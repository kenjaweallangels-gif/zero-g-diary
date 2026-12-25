import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {airSheetJunction,airBranchSupport} from './AirBranchJunctions.js';

export const CONDENSER_RETURN=Object.freeze({beds:Object.freeze([23.325,24.375]),end:Object.freeze([25.425,-7.8,-1.17]),y:-7.45,z:-1.43,half:.07,wall:.003,bore:.0465});

/** One return merges the two retained sorbent ends. Junction sheet material and
 * support contact geometry do not qualify old headers, seals, gas hold-up or forces. */
export function buildCondenserReturnManifolds(B,bays){
 const M=B.mats,g=B.assembly('vector-condenser-return','Shared sorbent return to condenser','air',new T.Matrix4()),{beds,end,y,z,half:h}=CONDENSER_RETURN,air=(name,points)=>B.pipe(g,points,.045,M.paint,name,{precise:true,bendLimit:.135});
 for(const[i,x]of beds.entries()){
  // The first elbow has a right port and a closed left wall; the second is a tee.
  airSheetJunction(B,g,x,CONDENSER_RETURN,true,'Condenser return',i!==0);
  air('Sorbent outlet to shared return junction',[[x,y,-.95],[x,y,z+h]]);
  airBranchSupport(B,g,bays,x,h,CONDENSER_RETURN,'Condenser return');
 }
 air('Shared sorbent return interconnect',[[beds[0]+h,y,z],[beds[1]-h,y,z]]);
 air('Common sorbent return to condenser plenum',[[beds[1]+h,y,z],[end[0],y,z],[end[0],end[1],-1.35],[...end]]);
 for(const x of[23.65,25.15]){
  const clamp=B.mesh(g,portedPlate(.12,.12,.045,[{x:0,y:0,r:.0465}],{radius:0}),M.dark,'Condenser return straight bored support');clamp.position.set(x,y,z);clamp.rotation.y=Math.PI/2;airBranchSupport(B,g,bays,x,.06,CONDENSER_RETURN,'Condenser return');
 }
 g.userData.condenserReturn={bedEndsM:beds.map(x=>[x,y,-.95]),condenserEndM:[...end],wallThicknessM:.003,portRadiusM:.0465,pressureAndHoldUpQualified:false,sealsQualified:false,supportForcesQualified:false};return g;
}
