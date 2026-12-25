import * as THREE from 'three';
import { CUPOLA as C } from './CupolaLayout.js';

const pt=(r,t,a)=>new THREE.Vector3(r*Math.sin(t)*Math.cos(a),C.windowBaseDepth+r*Math.cos(t),r*Math.sin(t)*Math.sin(a));
/** Closed spherical-sector solid: two curved surfaces and all four returned edges. Build-time only. */
export function cupolaPatch(t0,t1,a0,a1,ri,ro,nt=8,na=8) {
  const positions=[],normals=[],uv=[],indices=[];
  let radialSign=0;
  const tri=(a,b,c,desired)=>{
    const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a));
    if(n.lengthSq()<1e-18)return;
    if(n.dot(desired)<0){const tmp=b;b=c;c=tmp;n.negate();}
    n.normalize();const k=positions.length/3;
    for(const p of [a,b,c]){
      positions.push(p.x,p.y,p.z);
      if(radialSign){const yy=p.y-C.windowBaseDepth,len=Math.hypot(p.x,yy,p.z);normals.push(p.x/len*radialSign,yy/len*radialSign,p.z/len*radialSign);}
      else normals.push(n.x,n.y,n.z);
      uv.push(0,0);
    }
    indices.push(k,k+1,k+2);
  };
  const quad=(a,b,c,d,n)=>{tri(a,b,c,n);tri(a,c,d,n);};
  for(const [r,sign]of [[ro,1],[ri,-1]])for(let j=0;j<nt;j++)for(let i=0;i<na;i++){
    radialSign=sign;
    const u=t0+(t1-t0)*j/nt,v=t0+(t1-t0)*(j+1)/nt,a=a0+(a1-a0)*i/na,b=a0+(a1-a0)*(i+1)/na;
    const normal=pt(1,(u+v)/2,(a+b)/2).sub(new THREE.Vector3(0,C.windowBaseDepth,0)).multiplyScalar(sign);
    quad(pt(r,u,a),pt(r,u,b),pt(r,v,b),pt(r,v,a),normal);
  }
  radialSign=0;
  for(const [a,sign]of (Math.abs(a1-a0-Math.PI*2)<1e-8?[]:[[a0,-1],[a1,1]]))for(let j=0;j<nt;j++){
    const u=t0+(t1-t0)*j/nt,v=t0+(t1-t0)*(j+1)/nt,n=new THREE.Vector3(-Math.sin(a)*sign,0,Math.cos(a)*sign);
    quad(pt(ri,u,a),pt(ro,u,a),pt(ro,v,a),pt(ri,v,a),n);
  }
  for(const [t,sign]of [[t0,-1],[t1,1]])for(let i=0;i<na;i++){
    const a=a0+(a1-a0)*i/na,b=a0+(a1-a0)*(i+1)/na,m=(a+b)/2;
    const n=new THREE.Vector3(Math.cos(t)*Math.cos(m)*sign,-Math.sin(t)*sign,Math.cos(t)*Math.sin(m)*sign);
    quad(pt(ri,t,a),pt(ri,t,b),pt(ro,t,b),pt(ro,t,a),n);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);return g;
}

export function cupolaFrameParts(inner=false) {
  const ri=inner?3.005:3.09,ro=inner?3.085:3.20,width=inner?.018:.025,parts=[];
  for(let k=0;k<C.sectors;k++){const a=k*Math.PI*2/C.sectors;parts.push(cupolaPatch(.045,Math.PI/2,a-width,a+width,ri,ro,24,1));}
  for(const t of [Math.PI/6,Math.PI/3])parts.push(cupolaPatch(t-.015,t+.015,0,Math.PI*2,ri,ro,1,96));
  parts.push(cupolaPatch(0,.065,0,Math.PI*2,ri,ro,4,64));
  return parts;
}
export function cupolaPaneParts() {
  const parts=[];
  for(let j=0;j<C.latitudes.length-1;j++)for(let k=0;k<C.sectors;k++)parts.push(cupolaPatch(C.latitudes[j],C.latitudes[j+1],k*Math.PI*2/C.sectors,(k+1)*Math.PI*2/C.sectors,C.paneInnerRadius,C.paneOuterRadius,8,12));
  return parts;
}
/** Append a prepared shared curved solid to the interior's material bucket without creating meshes. */
export function appendCupolaGeometry(W,name,g,color=0xb5bcc2) {
  const b=W.bucket(name),p=g.attributes.position,n=g.attributes.normal,c=new THREE.Color(color),base=b.count;
  for(let i=0;i<p.count;i++){b.p.push(p.getX(i),p.getY(i),p.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));b.u.push(0,0);b.c.push(c.r,c.g,c.b);}
  for(let i=0;i<g.index.count;i++)b.i.push(base+g.index.getX(i));W.tris+=g.index.count/3;g.dispose();
}
