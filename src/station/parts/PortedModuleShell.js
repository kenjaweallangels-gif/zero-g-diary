import * as THREE from 'three';
import {TEX_M} from './Builder.js';

// NASA CR-4720, printed A-30 / PDF page48: US common-module minimum skin .188in.
// Geometric reference only; Aurora's radius, ribs, bosses and loads are not that design.
export const MODULE_SKIN_REFERENCE=Object.freeze({thicknessM:.188*.0254,source:'https://ntrs.nasa.gov/api/citations/19960017822/downloads/19960017822.pdf',pdfPage:48,structuralQualified:false});
const TAU=2*Math.PI,wrap=a=>a-TAU*Math.floor(a/TAU);
const ordered=values=>values.sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>1e-10);

/** Closed cylindrical skin with actual radial bores and end annuli. HullFrame local Y is axial.
 * Window patch rectangles share a global grid, so their annuli never leave hanging edge vertices.
 * This constructs geometry only, not pressure/seal/strength or a contact-response certificate. */
export function portedModuleShell(hull,{thickness=MODULE_SKIN_REFERENCE.thicknessM,clearance=.02,margin=.12,segments=48,patchSteps=12,openings=hull.skinPorts??hull.windowPorts,strips=hull.windowStrips??[],allowEndSlots=false}={}){
 const R=hull.r,inner=R-thickness,half=hull.len/2;
 if(!(Number.isFinite(thickness)&&thickness>0&&inner>0&&Number.isFinite(clearance)&&clearance>=0&&margin>0&&Number.isInteger(segments)&&segments>=12&&Number.isInteger(patchSteps)&&patchSteps>=4))throw Error('Invalid ported skin dimensions');
 const angles=[...openings,...strips].map(w=>wrap(w.theta)).sort((a,b)=>a-b);
 let seam=0,gap=-1;
 for(let i=0;i<angles.length;i++){const next=i+1<angles.length?angles[i+1]:angles[0]+TAU,d=next-angles[i];if(d>gap){gap=d;seam=wrap(angles[i]+d/2);}}
 const ports=openings.map(w=>{
  const radius=w.cutRadius??w.r+clearance,theta=seam+wrap(w.theta-seam),h=radius+margin,a=Math.asin(h/inner);
  if(!(Number.isFinite(radius)&&radius>0&&h<inner&&w.t-h>-half&&w.t+h<half&&theta-a>seam&&theta+a<seam+TAU))throw Error('Window patch does not fit cylindrical skin');
  return{...w,radius,theta,h,a};
 });
 for(let i=0;i<ports.length;i++)for(let j=0;j<i;j++){const a=ports[i],b=ports[j];if(Math.abs(a.theta-b.theta)<a.a+b.a&&Math.abs(a.t-b.t)<a.h+b.h)throw Error('Overlapping window skin patches');}
 const slots=strips.map(w=>{
  const theta=seam+wrap(w.theta-seam),a=w.halfAngle;
  if(![theta,a,w.from,w.to].every(Number.isFinite)||a<=0||(allowEndSlots?w.from< -half||w.to>half:w.from<=-half||w.to>=half)||w.to<=w.from||theta-a<=seam||theta+a>=seam+TAU)throw Error('Strip does not fit cylindrical skin');
  return{...w,theta,a};
 });
 for(let i=0;i<slots.length;i++){
  const a=slots[i];
  for(const b of slots.slice(0,i))if(Math.abs(a.theta-b.theta)<a.a+b.a&&a.to>b.from&&a.from<b.to)throw Error('Overlapping skin strips');
  for(const b of ports)if(Math.abs(a.theta-b.theta)<a.a+b.a&&a.to>b.t-b.h&&a.from<b.t+b.h)throw Error('Strip overlaps round bore patch');
 }
 const ax=Array.from({length:segments+1},(_,i)=>seam+TAU*i/segments),ay=Array.from({length:Math.ceil(hull.len/.5)+1},(_,i)=>-half+hull.len*i/Math.ceil(hull.len/.5));
 for(const p of ports)for(let i=0;i<=patchSteps;i++){ax.push(p.theta-p.a+2*p.a*i/patchSteps);ay.push(p.t-p.h+2*p.h*i/patchSteps);}
 for(const s of slots){ax.push(s.theta-s.a,s.theta+s.a);ay.push(s.from,s.to);}
 const xs=ordered(ax),ys=ordered(ay),positions=[],normals=[],uv=[],index=[];
 const P=(r,a,t)=>new THREE.Vector3(r*Math.cos(a),t,r*Math.sin(a)),N=(a,s=1)=>new THREE.Vector3(s*Math.cos(a),0,s*Math.sin(a));
 const va=new THREE.Vector3(),vb=new THREE.Vector3(),cross=new THREE.Vector3(),average=new THREE.Vector3();
 const quad=(points,ns,tex)=>{
  const base=positions.length/3;
  for(let i=0;i<4;i++){positions.push(...points[i].toArray());normals.push(...ns[i].toArray());uv.push(...tex[i]);}
  for(const ids of [[0,1,2],[0,2,3]]){va.subVectors(points[ids[1]],points[ids[0]]);vb.subVectors(points[ids[2]],points[ids[0]]);cross.crossVectors(va,vb);average.copy(ns[ids[0]]).add(ns[ids[1]]).add(ns[ids[2]]);const tri=cross.dot(average)<0?[ids[0],ids[2],ids[1]]:ids;index.push(...tri.map(i=>base+i));}
 };
 const boreRims=[],boreWallQuads=[];
 const tex=(a,t)=>[a*R/TEX_M,(t+half)/TEX_M];
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
  const a=xs[i],b=xs[i+1],c=ys[j],d=ys[j+1],am=(a+b)/2,tm=(c+d)/2;
  if(ports.some(p=>Math.abs(am-p.theta)<p.a&&Math.abs(tm-p.t)<p.h)||slots.some(s=>Math.abs(am-s.theta)<s.a&&tm>s.from&&tm<s.to))continue;
  for(const [r,s]of [[R,1],[inner,-1]])quad([P(r,a,c),P(r,b,c),P(r,b,d),P(r,a,d)],[N(a,s),N(b,s),N(b,s),N(a,s)],[tex(a,c),tex(b,c),tex(b,d),tex(a,d)]);
 }
 // Close all four edges of each rectangular opening on the shared cylinder grid.
 // No copied patch border can leave hanging vertices against the retained skin.
 for(const s of slots){
  const aa=xs.filter(a=>a>=s.theta-s.a-1e-9&&a<=s.theta+s.a+1e-9),tt=ys.filter(t=>t>=s.from-1e-9&&t<=s.to+1e-9);
  for(const [t,sign]of [[s.from,1],[s.to,-1]])for(let i=1;i<aa.length;i++){
   if(allowEndSlots&&Math.abs(t)>=half-1e-10)continue;
   const a=aa[i-1],b=aa[i],n=new THREE.Vector3(0,sign,0),points=[P(R,a,t),P(R,b,t),P(inner,b,t),P(inner,a,t)];quad(points,[n,n,n,n],points.map(p=>[p.x/TEX_M,p.z/TEX_M]));
  }
  for(const [a,sign]of [[s.theta-s.a,1],[s.theta+s.a,-1]])for(let j=1;j<tt.length;j++){
   const c=tt[j-1],d=tt[j],n=new THREE.Vector3(-Math.sin(a)*sign,0,Math.cos(a)*sign),points=[P(R,a,c),P(R,a,d),P(inner,a,d),P(inner,a,c)];quad(points,[n,n,n,n],points.map(p=>[(p.y+half)/TEX_M,(Math.hypot(p.x,p.z)-inner)/TEX_M]));
  }
 }
 for(const p of ports){
  const x0=p.theta-p.a,x1=p.theta+p.a,y0=p.t-p.h,y1=p.t+p.h,tolerance=1e-9;
  const xx=xs.filter(x=>x>=x0-tolerance&&x<=x1+tolerance),yy=ys.filter(y=>y>=y0-tolerance&&y<=y1+tolerance),border=[];
  // One CCW loop in the unrolled cylinder, containing every shared grid vertex.
  for(const x of xx)border.push([x,y0]);for(const y of yy.slice(1))border.push([x1,y]);for(const x of xx.slice(0,-1).reverse())border.push([x,y1]);for(const y of yy.slice(1,-1).reverse())border.push([x0,y]);
  const rings=border.map(([a,t])=>{const alpha=Math.atan2(t-p.t,R*Math.sin(a-p.theta)),x=p.radius*Math.cos(alpha),y=p.radius*Math.sin(alpha);const outerAngle=p.theta+Math.asin(x/R),innerAngle=p.theta+Math.asin(x/inner);return{a,t,alpha,outerAngle,innerAngle,outer:P(R,outerAngle,p.t+y),inner:P(inner,innerAngle,p.t+y)};});
  const rimAngles=ordered(rings.map(v=>wrap(v.alpha)));boreRims.push({id:p.id,radiusM:p.radius,angles:[...rimAngles,rimAngles[0]+TAU]});
  const wall={id:p.id,bases:[]};boreWallQuads.push(wall);
  for(let i=0;i<rings.length;i++){
   const a=rings[i],b=rings[(i+1)%rings.length];
   for(const [r,s,key]of [[R,1,'outer'],[inner,-1,'inner']]){
    const ai=Math.atan2(a[key].z,a[key].x),bi=Math.atan2(b[key].z,b[key].x);
    quad([P(r,a.a,a.t),P(r,b.a,b.t),b[key],a[key]],[N(a.a,s),N(b.a,s),N(bi,s),N(ai,s)],[tex(a.a,a.t),tex(b.a,b.t),tex(b[key+'Angle'],b[key].y),tex(a[key+'Angle'],a[key].y)]);
   }
   const boreNormal=v=>new THREE.Vector3(Math.sin(p.theta)*Math.cos(v.alpha),-Math.sin(v.alpha),-Math.cos(p.theta)*Math.cos(v.alpha));
   const na=boreNormal(a),nb=boreNormal(b);
   wall.bases.push(positions.length/3);
   quad([a.outer,b.outer,b.inner,a.inner],[na,nb,nb,na],[[p.radius*a.alpha/TEX_M,0],[p.radius*(b.alpha<a.alpha?b.alpha+TAU:b.alpha)/TEX_M,0],[p.radius*(b.alpha<a.alpha?b.alpha+TAU:b.alpha)/TEX_M,thickness/TEX_M],[p.radius*a.alpha/TEX_M,thickness/TEX_M]]);
  }
 }
 for(let i=0;i<xs.length-1;i++)for(const sign of [-1,1]){const a=xs[i],b=xs[i+1],t=sign*half;if(allowEndSlots&&slots.some(s=>Math.abs((a+b)/2-s.theta)<s.a&&t>=s.from-1e-10&&t<=s.to+1e-10))continue;const n=new THREE.Vector3(0,sign,0),points=[P(R,a,t),P(R,b,t),P(inner,b,t),P(inner,a,t)];quad(points,[n,n,n,n],points.map(p=>[p.x/TEX_M,p.z/TEX_M]));}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(index);geometry.applyMatrix4(hull.frame);geometry.computeBoundingBox();geometry.computeBoundingSphere();
 // Every triangle stays outside the bisector support of its smallest angular
 // sector. Use actual rounded vertices/triangle spans, including bore patches.
 const point=new THREE.Vector3(),spanAngles=new Float64Array(3),attribute=geometry.attributes.position;
 let minRadius=Infinity,maxRadius=0,maxSpan=0;
 for(let i=0;i<index.length;i+=3){
  for(let k=0;k<3;k++){
   point.fromBufferAttribute(attribute,index[i+k]).sub(hull.center).applyQuaternion(hull.invQuat);
   const radius=Math.hypot(point.x,point.z);minRadius=Math.min(minRadius,radius);maxRadius=Math.max(maxRadius,radius);spanAngles[k]=wrap(Math.atan2(point.z,point.x));
  }
  spanAngles.sort();maxSpan=Math.max(maxSpan,TAU-Math.max(spanAngles[1]-spanAngles[0],spanAngles[2]-spanAngles[1],spanAngles[0]+TAU-spanAngles[2]));
 }
 const innerRadialBoundM=Math.max(0,minRadius*Math.cos(Math.min(Math.PI,maxSpan)/2)-1e-5);
 geometry.userData.moduleSkin={owner:hull.name,thicknessM:thickness,innerRadialBoundM,outerRadialBoundM:maxRadius+1e-5,windowIds:ports.filter(p=>p.role!=='radial').map(p=>p.id),windowStripIds:slots.map(s=>s.id),boreRims,endAngles:xs,structuralQualified:false};geometry.userData.boreWallQuads=boreWallQuads;return geometry;
}
