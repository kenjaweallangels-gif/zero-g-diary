import {portedPlate} from './PortedPlate.js';
import {sorbentUpperCoupling} from './SorbentCanisterShell.js';

/** Proposed sheet plenum instead of interpenetrating solid header/tee/reducers.
 * No pressure/hold-up/seal/material or support-force qualification. */
export function buildSorbentOutputCollector(B,g){
 const M=B.mats,x=.64,y=.55,h=.14,z=-.17,d=.19,t=.003,inner=x-2*t;
 for(const side of[-1,1]){
  B.box(g,[side*(x-t)/2,y,z],[t,h,d],M.steel,'Sorbent output collector closed X wall');
  const wall=B.mesh(g,portedPlate(inner,h,t,side<0?[{x:0,y:0,r:.0465}]:[],{radius:0}),M.steel,'Sorbent output collector Z wall');wall.position.set(0,y,z+side*(d-t)/2);
  const horizontal=B.mesh(g,portedPlate(inner,d-2*t,t,side<0?[-.22,.22].map(x=>({x,y:.05,r:.0245})):[],{radius:0}),M.steel,'Sorbent output collector Y wall');horizontal.position.set(0,y+side*(h-t)/2,z);horizontal.rotation.x=Math.PI/2;
 }
 for(const px of[-.22,.22]){const m=B.mesh(g,sorbentUpperCoupling(),M.steel,'Bored sorption bed upper manifold coupling');m.position.set(px,.47,-.12);}
 const plate=g.userData.backplate;if(!plate)throw new Error('Sorbent collector needs its actual mounting backplate');plate.updateMatrix();plate.geometry.computeBoundingBox();const front=plate.geometry.boundingBox.clone().applyMatrix4(plate.matrix).max.z,padFront=front+t,bottom=y-h/2;
 for(const px of[-.10,.10]){
  B.box(g,[px,bottom-.04,front+t/2],[.06,.08,t],M.metal,'Sorbent output collector pad on actual backplate');
  B.box(g,[px,bottom-t/2,(padFront+z)/2],[.06,t,z-padFront],M.metal,'Sorbent output collector bottom support rail');
 }
 g.userData.sorbentOutputCollector={outerBoundsM:[[-x/2,y-h/2,z-d/2],[x/2,y+h/2,z+d/2]],wallThicknessM:t,outletRadiusM:.0465,inletRadiusM:.0245,upperCouplingInnerRadiusM:.021,canisterPressureQualified:false,pressureAndHoldUpQualified:false,sealsQualified:false,supportForcesQualified:false};
}
