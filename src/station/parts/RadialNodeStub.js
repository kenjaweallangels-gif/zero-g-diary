import * as T from 'three';import {TEX_M} from './Builder.js';

/** Closed tube material on the exact angular grid of its node bore. A separately
 * tessellated cylinder can recede behind the bore boundary even at equal radii.
 * This geometric joint does not establish a physical bond or pressure seal. */
export function radialNodeStub(hull,port,{innerRadius,outerRadius,from,to,kind='pressure'}={}){
 const rim=hull.skin.boreRims.find(r=>r.id===port.id),angles=rim?.angles;
 if(!angles||![innerRadius,outerRadius,from,to].every(Number.isFinite)||innerRadius<=0||outerRadius<=innerRadius||to<=from)throw Error('Invalid radial node stub');
 const n=port.n,u=hull.normal(port.theta+Math.PI/2),v=hull.dir,centre=hull.axisPoint(port.t),P=(r,t,a)=>centre.clone().addScaledVector(n,t).addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)),N=(a,s=1)=>u.clone().multiplyScalar(s*Math.cos(a)).addScaledVector(v,s*Math.sin(a));
 const positions=[],normals=[],uv=[],indices=[],cross=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 const quad=(points,ns,tex)=>{const base=positions.length/3;for(let i=0;i<4;i++){positions.push(...points[i].toArray());normals.push(...ns[i].toArray());uv.push(...tex[i]);}for(const tri of [[0,1,2],[0,2,3]]){cross.crossVectors(a.subVectors(points[tri[1]],points[tri[0]]),b.subVectors(points[tri[2]],points[tri[0]]));const ids=cross.dot(ns[tri[0]])<0?[tri[0],tri[2],tri[1]]:tri;indices.push(...ids.map(i=>base+i));}};
 for(let i=0;i<angles.length-1;i++){
  const a=angles[i],b=angles[i+1];for(const [r,s]of [[outerRadius,1],[innerRadius,-1]])quad([P(r,from,a),P(r,from,b),P(r,to,b),P(r,to,a)],[N(a,s),N(b,s),N(b,s),N(a,s)],[[r*a/TEX_M,0],[r*b/TEX_M,0],[r*b/TEX_M,(to-from)/TEX_M],[r*a/TEX_M,(to-from)/TEX_M]]);
  for(const [t,s]of [[from,-1],[to,1]]){const normal=n.clone().multiplyScalar(s);quad([P(outerRadius,t,a),P(outerRadius,t,b),P(innerRadius,t,b),P(innerRadius,t,a)],[normal,normal,normal,normal],[[outerRadius*Math.cos(a)/TEX_M,outerRadius*Math.sin(a)/TEX_M],[outerRadius*Math.cos(b)/TEX_M,outerRadius*Math.sin(b)/TEX_M],[innerRadius*Math.cos(b)/TEX_M,innerRadius*Math.sin(b)/TEX_M],[innerRadius*Math.cos(a)/TEX_M,innerRadius*Math.sin(a)/TEX_M]]);}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();g.userData.radialStub={owner:hull.name,portId:port.id,side:port.side,to:port.to,kind,innerRadiusM:innerRadius,outerRadiusM:outerRadius,fromM:from,toM:to,facets:angles.length-1,authored:true,physicalBondQualified:false,pressureQualified:false,thermalQualified:false};return g;
}
