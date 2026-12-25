import * as T from 'three';
import {portedPlate} from './PortedPlate.js';

/** Proposed separator hardware, not a manufacturer drawing or pressure rating.
 * Keep the existing stack/rods; leave 0.5mm nominal radial rod clearance. */
export function electrolysisSeparatorPlate(){
 const ports=[-.31,.31].flatMap(x=>[-.13,.13].map(y=>({x,y,r:.0125}))),raw=portedPlate(.75,.31,.018,ports,{radius:.009});
 // Local XY is the stack YZ face. Keep the transformed buffers on clone/export.
 raw.applyMatrix4(new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0)));
 const geometry=new T.BufferGeometry().copy(raw);raw.dispose();
 geometry.userData.electrolysisSeparator={thicknessM:.018,heightM:.75,widthM:.31,nominalBoreRadiusM:.0125,rodRadiusM:.012,pressureAndPreloadQualified:false};
 return geometry;
}
