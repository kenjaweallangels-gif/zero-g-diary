import * as T from 'three';
import {H1_HATCH as H} from './H1HatchModel.js';
const LatheGeometry=T.ExactLatheGeometry||T.LatheGeometry;
// Authored face gland. Dimensions are apothems of one64-sided interface, not
// a pressure/leakage/material qualification. The seal and frame share them.
export const H1_SEAL_INTERFACE=Object.freeze({facets:64,meanApothem:.505,grooveHalfWidth:.0055,grooveFloor:.074,front:.080,back:.010,cordRadius:.004,sectionSegments:32});
const S=H1_SEAL_INTERFACE,COS=Math.cos(Math.PI/S.facets);
export function createH1HatchFrameParts(){
 const inner=H.radius,outer=H.radius+.13,g0=S.meanApothem-S.grooveHalfWidth,g1=S.meanApothem+S.grooveHalfWidth;
 const ring=(ri,ro,a,b)=>[[ri,a],[ro,a],[ro,b],[ri,b],[ri,a]];
 const profiles=[['frame-back',ring(inner,outer,S.back,.020)],['frame-inner-web',ring(inner,inner+.008,.020,.070)],['frame-outer-web',ring(outer-.008,outer,.020,.070)],['frame-grooved-face',[[inner,.070],[outer,.070],[outer,S.front],[g1,S.front],[g1,S.grooveFloor],[g0,S.grooveFloor],[g0,S.front],[inner,S.front],[inner,.070]]]];
 return profiles.map(([name,profile])=>{const geometry=new LatheGeometry(profile.map(([r,z])=>new T.Vector2(r/COS,z)),S.facets);geometry.rotateX(Math.PI/2);geometry.rotateZ(Math.PI/S.facets);geometry.userData.h1Gland={name,profile};return{name,geometry};});
}
/** Conservative body envelope of the frame; the tiny gland is filled only for
 * crew contact. Actual render metal retains the physical cut, tested separately. */
export function h1FrameCollider(){
 const children=[];for(let i=0;i<S.facets;i++){
  const a=-Math.PI/2+i*2*Math.PI/S.facets,centre=new T.Vector3((H.radius+.065)*Math.cos(a),(H.radius+.065)*Math.sin(a),(S.front+S.back)/2),half=new T.Vector3(.065,(H.radius+.13)*Math.tan(Math.PI/S.facets),(S.front-S.back)/2);
  children.push({type:'box',name:'H1 frame facet',center:centre,halfSize:half,quaternion:new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a),bound:{center:centre.clone(),radius:half.length()}});
 }
 return{type:'compound',name:'H1 hollow pressure frame body envelope',center:new T.Vector3(),quaternion:new T.Quaternion(),children,localPoint:new T.Vector3(),childNormal:new T.Vector3(),bestNormal:new T.Vector3(),inverse:new T.Quaternion()};
}
