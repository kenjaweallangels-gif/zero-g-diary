import * as T from 'three';
import {MERIDIAN} from './MeridianLayout.js';

// Two axial microgravity retreats within the existing pressure liner, not extra pressure modules.
export const QUARTER=Object.freeze({width:2.1,height:1.68,depth:1.16,skin:.025,x:MERIDIAN.x+2.1,
 openingWidth:.96,openingHeight:1.38,openingCornerRadius:.006,openingCornerSegments:6,doorThickness:.016,doorTravel:.49,doorZ:-.027,
 railY:.82,airX:.77,airY:.780,airPortRadius:.031,ductInner:.025,ductOuter:.029,volume:2.05*1.63*1.065});
export const QUARTER_ROOMS=Object.freeze([
 {id:'meridian-cq-port',name:'МЕРИДИАН · личное место 1',side:1},
 {id:'meridian-cq-stbd',name:'МЕРИДИАН · личное место 2',side:-1},
]);
export function quarterMatrix(side){return new T.Matrix4().makeBasis(new T.Vector3(side,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,side)).setPosition(QUARTER.x,MERIDIAN.y,-side*MERIDIAN.aisleHalfWidth);}
export function quarterDoorX(side,position){return side*(QUARTER.openingWidth/4+QUARTER.doorTravel*position);}

// Legacy bedding prototype was authored in a1.10m cabin. All attachments use this same cabin placement.
export const QUARTER_BEDDING_Z=1.10-QUARTER.depth;
