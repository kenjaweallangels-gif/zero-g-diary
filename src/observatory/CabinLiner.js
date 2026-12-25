import * as THREE from 'three';
import { isObservationWindow } from './SphericalPressureShell.js';

/** Removable curved closeouts, with returned edges and stand-offs to the pressure vessel.
 * Grid cuts follow the actual glazing boundaries. The closed pressure skin remains behind them. */
export function cabinLinerPanels({floorY=-2.65,frontZ=-3.175}={}) {
  const thetaMax=Math.acos(-4.705/4.8),R=4.618,ri=4.592;
  const rows=[0,4,8,11,12,16,20,24],cols=[0,2,6,12,18,22,24,26,30,31,33,36,39,41,42,48];
  const pos=[],norm=[],uv=[],colors=[],mounts=[];let panels=0;
  const point=(t,p)=>new THREE.Vector3(Math.sin(t)*Math.cos(p),Math.cos(t),Math.sin(t)*Math.sin(p));
  const clip=(poly,axis,limit)=>{
    const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=a[axis]-limit,db=b[axis]-limit;
      if(da>=0)out.push(a);if((da<0)!==(db<0))out.push(a.clone().lerp(b,da/(da-db)));}return out;
  };
  const key=p=>p.toArray().map(x=>x.toFixed(8)).join(',');
  const tri=(a,b,c,normalSign,color)=>{
    const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a));if(n.lengthSq()<1e-18)return;
    n.normalize();for(const p of [a,b,c]){pos.push(...p.toArray());norm.push(...(normalSign?p.clone().normalize().multiplyScalar(normalSign):n).toArray());
      uv.push(Math.atan2(p.z,p.x)*R,Math.acos(THREE.MathUtils.clamp(p.y/p.length(),-1,1))*R);colors.push(color,color,color);}
  };
  for(let j=0;j<rows.length-1;j++)for(let k=0;k<cols.length-1;k++){
    if(isObservationWindow(rows[j],cols[k]))continue;
    const ta=rows[j]*thetaMax/24+.0015,tb=rows[j+1]*thetaMax/24-.0015,pa=cols[k]*2*Math.PI/48+.0015,pb=cols[k+1]*2*Math.PI/48-.0015;
    const nt=Math.max(1,Math.ceil((tb-ta)/.065)),np=Math.max(1,Math.ceil((pb-pa)/.065)),edges=new Map();let cells=0;
    const tone=.92+((j*11+k*7)%5)*.012;
    for(let it=0;it<nt;it++)for(let ip=0;ip<np;ip++){
      const t0=ta+(tb-ta)*it/nt,t1=ta+(tb-ta)*(it+1)/nt,p0=pa+(pb-pa)*ip/np,p1=pa+(pb-pa)*(ip+1)/np;
      let poly=[point(t0,p0),point(t1,p0),point(t1,p1),point(t0,p1)];
      poly=clip(clip(poly,'z',(frontZ+.035)/R),'y',(floorY+.015)/ri);if(poly.length<3)continue;cells++;
      const outer=poly.map(p=>p.clone().multiplyScalar(R)),inner=poly.map(p=>p.clone().multiplyScalar(ri));
      for(let n=1;n<poly.length-1;n++){tri(inner[0],inner[n],inner[n+1],-1,tone);tri(outer[0],outer[n+1],outer[n],1,tone);}
      for(let n=0;n<poly.length;n++){const a=poly[n],b=poly[(n+1)%poly.length],ka=key(a),kb=key(b),id=ka<kb?ka+'|'+kb:kb+'|'+ka;
        const e=edges.get(id);if(e)e.count++;else edges.set(id,{a,b,count:1});}
    }
    if(!cells)continue;panels++;
    for(const e of edges.values())if(e.count===1){const a=e.a.clone().multiplyScalar(R),b=e.b.clone().multiplyScalar(R),c=e.b.clone().multiplyScalar(ri),d=e.a.clone().multiplyScalar(ri);
      tri(a,b,c,0,tone*.85);tri(a,c,d,0,tone*.85);}
    // Four captive mounts per service panel; avoid partial patches clipped by the deck or OTA.
    for(const t of [ta+.018,tb-.018])for(const p of [pa+.018,pb-.018]){
      if(t>=tb||p>=pb)continue;const n=point(t,p),v=n.clone().multiplyScalar(ri);
      if(v.y>floorY+.10&&v.z>frontZ+.13)mounts.push({normal:n,front:v,back:n.clone().multiplyScalar(4.645)});
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeBoundingSphere();
  return {geometry,mounts,panels,innerRadius:ri,outerRadius:R};
}
