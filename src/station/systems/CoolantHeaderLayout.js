import * as T from 'three';

// Proposed60mm rear-service relocation clears actual inner corner panels.
// This is a routed geometric envelope, not a qualified coolant/pressure system.
export const COOLANT_HEADER_Y=-8.96-.060;
export const COOLANT_HEADER_SPACING=.055;

/** Two real bores in a closed capsule. Frame attachment/preload/force path and
 * seals remain pending; the former solid saddle is not treated as a clamp. */
export function buildCoolantHeaderClamp(B,g,x,side){
 const shape=new T.Shape();shape.moveTo(-.0275,-.020);shape.lineTo(.0275,-.020);shape.absarc(.0275,0,.020,-Math.PI/2,Math.PI/2,false);shape.lineTo(-.0275,.020);shape.absarc(-.0275,0,.020,Math.PI/2,3*Math.PI/2,false);shape.closePath();
 for(const cx of[-.0275,.0275]){const hole=new T.Path();hole.absarc(cx,0,.015,0,Math.PI*2,true);shape.holes.push(hole);}
 const geometry=new T.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:false,curveSegments:16});geometry.translate(0,0,-.0225);
 const m=B.mesh(g,geometry,B.mats.metal,'Coolant twin-bore service clamp support unqualified');m.position.set(x,COOLANT_HEADER_Y-.0275,side*.99);m.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0)));
 m.userData.coolantHeaderClamp={boreRadiusM:.015,outerRadiusM:.020,spacingM:COOLANT_HEADER_SPACING,frameSupportAndSealQualified:false};B.inventory.at(-1).mounting='Nominal paired clamp; actual frame support and force path pending';return m;
}
