import * as T from 'three';

/** Keep mating duct/collar polygons consistent, with enough clearance for the rotating impeller. */
export function quarterVentBand(B,parent,p,inner,outer,length,material,name){
 const h=length/2,factor=globalThis.__THREE_DETAIL??1,profile=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(v=>new T.Vector2(...v)),
  mesh=B.mesh(parent,new T.LatheGeometry(profile,Math.max(32,16/factor)),material,name);mesh.position.set(...p);return mesh;
}

// Authored miniature inrunner/impeller, not a replica of the ISS 90 mm fan.
// Shaft/bore seats are ideal rigid joints; bearing clearance is geometric, not a force solver.
export function quarterVentFan(B,root,x,y,tube){
 const M=B.mats,scale=.72,shaftRadius=.0015,rotor=new T.Group(),precisionSegments=64/(globalThis.__THREE_DETAIL??1),
  band=(parent,p,inner,outer,length,material,name)=>{
   const h=length/2,profile=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(v=>new T.Vector2(...v)),m=B.mesh(parent,new T.LatheGeometry(profile,precisionSegments),material,name);m.position.set(...p);m.rotation.x=Math.PI/2;return m;
  };
 // The duct is a tessellated lathe, including LOD. Conform the three contact caps
 // to its actual inner polygon instead of floating short of, or cutting into, it.
 const radius=tube.geometry.parameters.points[0].x,segments=tube.geometry.parameters.segments,
  step=2*Math.PI/segments,phase=tube.geometry.parameters.phiStart-Math.PI/2,armHalf=.0015,core=.010,rootAngle=Math.asin(armHalf/core),tipAngle=Math.asin(armHalf/radius),shape=new T.Shape(),point=(r,a)=>[r*Math.cos(a),r*Math.sin(a)],wall=a=>radius*Math.cos(step/2)/Math.cos(a-phase-(Math.floor((a-phase)/step)+.5)*step);
 shape.moveTo(...point(core,-rootAngle));
 for(let arm=0;arm<3;arm++){
  const a=arm*2*Math.PI/3,lo=a-tipAngle,hi=a+tipAngle;shape.lineTo(...point(wall(lo),lo));
  for(let k=Math.ceil((lo-phase)/step);phase+k*step<hi;k++)shape.lineTo(...point(radius,phase+k*step));
  shape.lineTo(...point(wall(hi),hi));shape.lineTo(...point(core,a+rootAngle));
  shape.absarc(0,0,core,a+rootAngle,a+2*Math.PI/3-rootAngle,false);
 }
 shape.closePath();const hole=new T.Path();for(let k=0;k<=64;k++){const p=point(.0025,-k*2*Math.PI/64);if(k===0)hole.moveTo(...p);else hole.lineTo(...p);}hole.closePath();shape.holes.push(hole);
 const spider=B.mesh(root,new T.ExtrudeGeometry(shape,{depth:.004,bevelEnabled:false,curveSegments:12}),M.metal,'Closed motor spider with real shaft bore and duct-contact caps');spider.position.set(x,y,-.638);
 for(const[z,length]of [[-.639,.002],[-.632,.004]])band(root,[x,y,z],.0025,.010,length,M.dark,'Stationary ventilation motor body with shaft bore');
 // Retain round shaft seats across LOD: coarse rotating polygons would cut into a fixed tight bore.
 for(const z of [-.6375,-.6325])band(root,[x,y,z],.00152,.0025,.003,M.metal,'Stationary shaft bearing sleeve');
 rotor.position.set(x,y,-.62);rotor.scale.set(scale,scale,1);rotor.userData.animated=true;root.add(rotor);
 band(rotor,[0,0,0],shaftRadius/scale,.010,.018,M.dark,'Ventilation impeller hub with real shaft seat');
 const shaft=B.mesh(rotor,new T.CylinderGeometry(shaftRadius/scale,shaftRadius/scale,.017,precisionSegments),M.steel,'Rotating ventilation motor shaft through both bearing bores');shaft.rotation.x=Math.PI/2;shaft.position.z=-.0125;
 const bladeShape=new T.Shape();bladeShape.moveTo(.008,-.004);bladeShape.lineTo(.031,.002);bladeShape.quadraticCurveTo(.030,.016,.020,.020);bladeShape.lineTo(.006,.008);bladeShape.closePath();
 // Compensate the inherited XY scale so the physical blade section has a 25-degree pitch.
 const pitch=Math.atan(scale*Math.tan(25*Math.PI/180));
 for(let b=0;b<3;b++){
  const geometry=new T.ExtrudeGeometry(bladeShape,{depth:.0018,bevelEnabled:false,curveSegments:4});geometry.rotateX(pitch);
  const blade=B.mesh(rotor,geometry,M.dark,'Closed pitched ventilation impeller blade');blade.rotation.z=b*Math.PI*2/3;
 }
 return rotor;
}
