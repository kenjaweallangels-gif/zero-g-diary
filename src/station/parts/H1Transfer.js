import * as T from 'three';
import {immutablePrismShape} from '../../core/ImmutablePrismShape.js';
const Lathe=T.ExactLatheGeometry||T.LatheGeometry;
const N=64,STEP=2*Math.PI/N,COS=Math.cos(Math.PI/N),TAN=Math.tan(Math.PI/N);
// Station metres, port-local +Z outward. Apothems share the inner hatch's
// fixed64-sided phase. Authored geometry, not pressure/load qualification.
export const H1_TRANSFER=Object.freeze({facets:N,thickness:.014,captureProxyFrontM:.12,inner:Object.freeze([
 Object.freeze([.48,-1.81]),Object.freeze([.48,-1.75]),Object.freeze([1.30,-1.55]),
 Object.freeze([1.30,-.36]),Object.freeze([1.18,-.08]),Object.freeze([1.18,0])])});
export const H1_TRANSFER_RING_PARTS=Object.freeze([
 // Partition the continuous capture assembly at the back plate's front plane.
 // Its former20mm corner overlap was hidden inside the same exterior solid.
 Object.freeze({name:'capture-drum',material:'metalMachined',inner:1.50,outer:1.52,z0:-.38,z1:-.06}),
 Object.freeze({name:'drum-back',material:'metalMachined',inner:1.314,outer:1.52,z0:-.40,z1:-.38}),
 Object.freeze({name:'capture-face',material:'metalMachined',inner:1.194,outer:1.52,z0:-.06,z1:0}),
 Object.freeze({name:'blanket',material:'mliBlack',inner:1.326,outer:1.334,z0:-1.05,z1:-.45}),
 Object.freeze({name:'blanket-support-0',material:'metalDark',inner:1.314,outer:1.326,z0:-1.05,z1:-1.04}),
 Object.freeze({name:'blanket-support-1',material:'metalDark',inner:1.314,outer:1.326,z0:-.46,z1:-.45}),
]);
export function h1OuterProfile(){
 const p=H1_TRANSFER.inner,t=H1_TRANSFER.thickness,lines=[];
 for(let i=1;i<p.length;i++){const dr=p[i][0]-p[i-1][0],dz=p[i][1]-p[i-1][1],l=Math.hypot(dr,dz),a=dz/l,b=-dr/l;lines.push([a,b,a*p[i][0]+b*p[i][1]+t]);}
 return p.map(([r,z],i)=>{if(i===0||i===p.length-1){const l=lines[i===0?0:lines.length-1];return[(l[2]-l[1]*z)/l[0],z];}const [a,b,c]=lines[i-1],[d,e,f]=lines[i],det=a*e-b*d;return[(c*e-b*f)/det,(a*f-c*d)/det];});
}
export function h1Lathe(profile){
 const p=[...profile];if(p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1])p.push(p[0]);
 const g=new Lathe(p.map(([r,z])=>new T.Vector2(r/COS,z)),N);g.rotateX(Math.PI/2);g.rotateZ(Math.PI/N);return g;
}
export function createH1PressureTube(){return h1Lathe([...h1OuterProfile(),...[...H1_TRANSFER.inner].reverse()]);}
export function createH1TransferParts(){
 return [
  {name:'pressure-tube',material:'hullWhite',geometry:createH1PressureTube()},
  ...H1_TRANSFER_RING_PARTS.map(p=>({name:p.name,material:p.material,geometry:h1Lathe([[p.inner,p.z0],[p.outer,p.z0],[p.outer,p.z1],[p.inner,p.z1]])})),
 ];
}
export function regularPolygon(ap,n,phase=0){return Array.from({length:n},(_,i)=>{const a=phase+i*2*Math.PI/n,r=ap/Math.cos(Math.PI/n);return[r*Math.cos(a),r*Math.sin(a)];});}
export function hollowPlate(outer,hole,depth){
 const shape=new T.Shape(outer.map(p=>new T.Vector2(...p))),path=new T.Path(hole.map(p=>new T.Vector2(...p)));shape.holes.push(path);
 const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1});g.translate(0,0,-depth/2);g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));return g;
}
function prism(points,halfDepth,center=new T.Vector3(),quaternion=new T.Quaternion()){
 const mx=points.reduce((s,p)=>s+p[0],0)/points.length,my=points.reduce((s,p)=>s+p[1],0)/points.length;center.add(new T.Vector3(mx,my,0).applyQuaternion(quaternion));points=points.map(([x,y])=>[x-mx,y-my]);
 const planes=[];for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length],dx=q[0]-p[0],dy=q[1]-p[1],l=Math.hypot(dx,dy);planes.push(dy/l,-dx/l,(dy*p[0]-dx*p[1])/l);}
 const shape=immutablePrismShape({points:points.flat(),planes,halfDepth}),radius=Math.sqrt(Math.max(...points.map(p=>p[0]*p[0]+p[1]*p[1]))+halfDepth*halfDepth);
 return{type:'prism',center,quaternion,shape,bound:{center:center.clone(),radius}};
}
function compound(children,name){return{type:'compound',name,center:new T.Vector3(),quaternion:new T.Quaternion(),children,localPoint:new T.Vector3(),childNormal:new T.Vector3(),bestNormal:new T.Vector3(),inverse:new T.Quaternion()};}
/** Facet prisms conservatively extend only tangentially; the bore's actual
 * inner face planes are retained. Each child is bounded for the existing kernel. */
export function h1TransferCollider(){
 const children=[],p=H1_TRANSFER.inner,o=h1OuterProfile();
 for(let j=0;j<N;j++){const a=-Math.PI/2+j*STEP,c=Math.cos(a),s=Math.sin(a),q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(c,s,0),new T.Vector3(0,0,1),new T.Vector3(s,-c,0)));
  for(let i=1;i<p.length;i++)children.push(prism([p[i-1],o[i-1],o[i],p[i]],Math.max(o[i-1][0],o[i][0])*TAN,new T.Vector3(),q.clone()));
 }
 // Capture drum/face also stop an EVA body outside the pressure wall.
 for(const [ri,ro,z0,z1]of [[1.50,1.52,-.4,-.06],[1.314,1.52,-.4,-.38],[1.194,1.52,-.06,0],[1.194,1.70,-.3,H1_TRANSFER.captureProxyFrontM]])for(let j=0;j<N;j++){
  const a=-Math.PI/2+j*STEP,q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a),center=new T.Vector3((ri+ro)/2*Math.cos(a),(ri+ro)/2*Math.sin(a),(z0+z1)/2),halfSize=new T.Vector3((ro-ri)/2,ro*TAN,(z1-z0)/2);
  children.push({type:'box',center,quaternion:q,halfSize,bound:{center:center.clone(),radius:halfSize.length()}});
 }
 return compound(children,'port:H1');
}
function polygonRadius(ap,n,phase,a){const step=2*Math.PI/n,normal=phase+step/2,delta=a-normal-step*Math.round((a-normal)/step);return ap/Math.cos(delta);}
/** Union of both polygons' vertex angles gives planar convex sectors without
 * filling the axial hole, including the hex corners. */
export function annularPlateCollider(outerAp,innerAp,depth,name){
 const angles=[];for(const [n,phase]of [[6,0],[N,-Math.PI/2+Math.PI/N]])for(let i=0;i<n;i++)angles.push(((phase+i*2*Math.PI/n)%(2*Math.PI)+2*Math.PI)%(2*Math.PI));angles.sort((a,b)=>a-b);
 const unique=angles.filter((a,i)=>!i||a-angles[i-1]>1e-10),children=[];
 for(let i=0;i<unique.length;i++){const a=unique[i],b=unique[(i+1)%unique.length],point=(ap,n,phase,t)=>{const r=polygonRadius(ap,n,phase,t);return[r*Math.cos(t),r*Math.sin(t)];};children.push(prism([point(innerAp,N,-Math.PI/2+Math.PI/N,a),point(outerAp,6,0,a),point(outerAp,6,0,b),point(innerAp,N,-Math.PI/2+Math.PI/N,b)],depth/2));}
 return compound(children,name);
}
export function hubShellCollider(length=5.9){
 const children=[];for(let i=0;i<6;i++){const a=Math.PI/6+i*Math.PI/3,center=new T.Vector3(3.18*Math.cos(a),3.18*Math.sin(a),0),halfSize=new T.Vector3(.02,3.2*Math.tan(Math.PI/6),length/2);children.push({type:'box',center,halfSize,quaternion:new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a),bound:{center:center.clone(),radius:halfSize.length()}});}
 return compound(children,'hub hollow side walls');
}
