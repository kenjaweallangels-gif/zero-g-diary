import * as T from 'three';
import {ZoneBuilder} from './Zone.js';
import {place,offset} from './Mesh.js';
import {boxSolid,handrail,lightPanel,seatTrack} from './Kit.js';
import {quarterSleepSupport} from '../systems/QuarterSleepSupport.js';
import {QUARTER as Q,QUARTER_ROOMS,quarterMatrix,QUARTER_BEDDING_Z} from '../MeridianQuartersLayout.js';
import {quarterFrontGeometry} from '../systems/QuarterFront.js';

/** Real cabin volumes replacing eight shallow decorative rack faces. Static shells are batched by zone. */
export function buildMeridianQuarters(I,main){
 const result=[];
 for(const spec of QUARTER_ROOMS){
  const matrix=quarterMatrix(spec.side),Z=new ZoneBuilder(I,spec.id,spec.name,matrix,{lite:I.lite,detail:I.detail,seed:410+result.length}),K=Z.K,W=Z.W;
  const panel=(p,size,name)=>{const M=place(...p);W.box('paint',M,...size,0xd2d0c7);const solid=boxSolid(M,...size.map(v=>v/2),name);solid.lightBoundary=true;Z.solids.push(solid);};
  panel([0,0,-Q.depth],[Q.width,Q.height,Q.skin],'quarter acoustic rear wall');
  for(const s of [-1,1]){
   panel([s*(Q.width-Q.skin)/2,0,-Q.depth/2],[Q.skin,Q.height,Q.depth],'quarter side wall');
   panel([0,s*(Q.height-Q.skin)/2,-Q.depth/2],[Q.width-2*Q.skin,Q.skin,Q.depth],'quarter upper/lower wall');
  }
  Z.sets['front:']=[];
  const frontZ=[0,-.07];for(const z of frontZ)W.geometry('front:paint',place(0,0,z),quarterFrontGeometry(),0xc7cac2);
  const sw=(Q.width-Q.openingWidth)/2,sh=(Q.height-Q.openingHeight)/2;
  for(const z of frontZ)for(const s of [-1,1]){
   for(const solid of [boxSolid(place(s*(Q.openingWidth/2+sw/2),0,z),sw/2,Q.height/2,Q.skin/2,'quarter front side'),boxSolid(place(0,s*(Q.openingHeight/2+sh/2),z),Q.openingWidth/2,sh/2,Q.skin/2,'quarter front upper/lower')]){solid.lightBoundary=true;Z.solids.push(solid);}
  }
  const shellZ=-Q.depth/2+Q.skin/2;
  Z.lampShell={center:new T.Vector3(0,0,shellZ),half:new T.Vector3(Q.width/2-Q.skin,Q.height/2-Q.skin,Q.depth/2),front:new T.Vector4(frontZ[1]-Q.skin/2-shellZ,frontZ[0]-Q.skin/2-shellZ,Q.openingWidth/2,Q.openingHeight/2),skin:Q.skin,corner:new T.Vector2(Q.openingCornerRadius,Q.openingCornerSegments)};
  // Retained bedding support stays clear of the entry; occupancy/body animation is a separate package.
  const dz=QUARTER_BEDDING_Z,sleepPlace=(x,y,z)=>place(x,y,z+dz);
  for(const y of [-.36,.36]){
   const a=new T.Vector3(-.99,y,-1.0875+dz),b=new T.Vector3(.99,y,-1.0875+dz);seatTrack(K,a,b,new T.Vector3(0,0,1));
  }
  for(const part of quarterSleepSupport()){
   const M=sleepPlace(...part.position);if(part.rotation)M.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...part.rotation)));
   W.geometry(part.material,M,part.geometry,part.color??(part.material==='rubber'?0x313636:0xb8bcbb));
  }
  Z.solids.push(boxSolid(sleepPlace(0,0,-.922),.98,.386,.066,'quarter retained bedding'));
  // Touch-accessible personal retention loops; no invented contents or fake instruments.
  K.set='front:';for(const s of [-1,1]){const z=s===1?.0125:-.0825;handrail(K,new T.Vector3(-.77,-.18,z),new T.Vector3(-.77,.18,z),new T.Vector3(0,0,s),0xb6bcb6,.035);Z.solids.push({type:'capsule',a:new T.Vector3(-.77,-.18,z+s*.035),b:new T.Vector3(-.77,.18,z+s*.035),radius:.018,name:'quarter grasp bar'});}K.set='';
  for(const x of [-.35,.35]){const F=new T.Matrix4().makeRotationX(Math.PI/2).setPosition(x,(Q.height-Q.skin)/2,-.56);lightPanel(K,F,.28,.07);Z.solids.push(boxSolid(offset(F,0,0,.02),.185,.06,.022,'quarter reading fixture'));}
  for(const [x,y]of [[-Q.airX,Q.airY],[Q.airX,-Q.airY]])Z.solids.push({type:'capsule',a:new T.Vector3(x,y,-.02),b:new T.Vector3(x,y,-.90),radius:.038,name:'quarter retained ventilation duct'});
  Z.box(0,0,(.05-Q.depth)/2,(Q.width-Q.skin*2)/2,(Q.height-Q.skin*2)/2,(Q.depth+.025)/2);
  // A capsule must straddle both sides; an un-overlapped union creates an invisible eroded boundary.
  Z.box(0,0,0,Q.openingWidth/2,Q.openingHeight/2,.95).passage=true;
  Z.portal('hab2',new T.Vector3(0,0,.015),1.35);Z.light(-.35,Q.height/2-.0675,-.56);Z.light(.35,Q.height/2-.0675,-.56);Z.lampDirection=new T.Vector3(0,-1,0);Z.exposure=.95;Z.ao={radius:.065,strength:.35};
  const localToMain=main.M.clone().invert().multiply(matrix),portal=new T.Vector3(0,0,.015).applyMatrix4(localToMain);
  main.portal(spec.id,portal,1.35);
  // Cabin bodies lie inside the existing full-radius module carve and pressure-shell liner.
  result.push(Z);
 }
 return result;
}
