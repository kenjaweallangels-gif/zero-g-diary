import * as T from 'three';

export class HeaterCoil extends T.Curve {
 constructor(radius){super();this.radius=radius;}
 getPoint(t,out=new T.Vector3()){const angle=t*Math.PI*16;return out.set(this.radius*Math.cos(angle),(t-.5)*.18,this.radius*Math.sin(angle));}
}
const outer=new HeaterCoil(.155);
export const HEATER_SUPPORTS=Object.freeze([Math.PI/2,Math.PI,3*Math.PI/2].map(angle=>{
 const t=angle/(16*Math.PI),p=outer.getPoint(t).add(new T.Vector3(.525,.445,-.13));return Object.freeze({t,x:p.x,y:p.y,z:p.z,radialX:Math.cos(angle),radialZ:Math.sin(angle)});
}));

/** Three retained radial cradles, each carrying both coils; authored load paths, no strength claim. */
export function buildHeaterSupports(B,g){
 const M=B.mats,axis=new T.Vector3(0,1,0),tangent=new T.Vector3(),position=new T.Vector3();
 for(const support of HEATER_SUPPORTS){
  for(const radius of [.155,.105]){
   const curve=new HeaterCoil(radius);curve.getPoint(support.t,position).add(new T.Vector3(.525,.445,-.13));curve.getTangent(support.t,tangent);
   const liner=B.band(g,position.toArray(),.00955,.0105,.014,M.cloth,'Compliant thermal liner captured inside coil saddle');liner.quaternion.setFromUnitVectors(axis,tangent);
   const clamp=B.band(g,position.toArray(),.01055,.012,.014,M.metal,'Rigid first-turn coil saddle, clear of next heater turn');clamp.quaternion.copy(liner.quaternion);
   B.box(g,[position.x,position.y-.015,position.z],[.03,.006,.03],M.metal,'Coil saddle load lug to radial cradle');
  }
  const middleRadius=.130;B.box(g,[.525+middleRadius*support.radialX,support.y-.015,-.13+middleRadius*support.radialZ],
   Math.abs(support.radialX)>.5?[.020,.006,.012]:[.012,.006,.020],M.metal,'Radial cradle beam linking inner and outer saddle lugs');
  const bottom=.071,top=support.y-.018;
  B.cylinder(g,[support.x,(bottom+top)/2,support.z],.004,top-bottom,M.steel,'Heater load post through insulation bore to lower case sheet');
 }
}
