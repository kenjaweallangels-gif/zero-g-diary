import * as THREE from 'three';

export const PRESSURE_PANEL_GRID=Object.freeze({azimuth:48,latitude:24});
export const OBSERVATION_WINDOWS=Object.freeze([
  Object.freeze({minRow:12,maxRow:15,columns:Object.freeze([0,1,22,23,24,25])}),
  Object.freeze({minRow:8,maxRow:10,columns:Object.freeze([31,32,39,40])}),
]);
export const isObservationWindow=(j,k)=>OBSERVATION_WINDOWS.some(b=>j>=b.minRow&&j<=b.maxRow&&b.columns.includes(k));
export const OBSERVATION_WINDOW_GLSL=OBSERVATION_WINDOWS.map(b=>`(j>=${b.minRow}&&j<=${b.maxRow}&&(${b.columns.map(k=>`k==${k}`).join('||')}))`).join('||');

/** Closed, individually returned spherical panels. The two bores are construction-time cuts,
 * shared by pressure skins, glazing and structural coamings; no camera-dependent discard. */
export function sphericalPanels({radius=4.8,thickness=.16,frontZ=-3.175,bottomY=-4.705}={}) {
  const opaque=[],glass=[],seams=[],R=radius,ri=R-thickness,N=PRESSURE_PANEL_GRID.azimuth,T=PRESSURE_PANEL_GRID.latitude;
  const thetaMax=Math.acos(bottomY/R),limit=frontZ/R;
  const point=(t,p)=>new THREE.Vector3(Math.sin(t)*Math.cos(p),Math.cos(t),Math.sin(t)*Math.sin(p));
  const clip=poly=>{
    const out=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=a.z-limit,db=b.z-limit;
      if(da>=0)out.push(a);
      if((da<0)!==(db<0))out.push(a.clone().lerp(b,da/(da-db)));
    }return out;
  };
  const normals=new Map([[opaque,[]],[glass,[]]]);
  const triangle=(out,a,b,c,flip=false,surface=0)=>{
    const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a));if(n.lengthSq()<1e-16)return;
    n.normalize().multiplyScalar(flip?-1:1);
    for(const p of [a,flip?c:b,flip?b:c]){out.push(...p.toArray());normals.get(out).push(...(surface?p.clone().normalize().multiplyScalar(surface):n).toArray());}
  };
  const closed=(out,poly)=>{
    const outer=poly.map(p=>p.clone().multiplyScalar(R)),inner=poly.map(p=>p.clone().multiplyScalar(ri));
    // Polar parameter winding points inward; explicit outward face order is shared at the cuts.
    for(let k=1;k<poly.length-1;k++){triangle(out,outer[0],outer[k],outer[k+1],true,1);triangle(out,inner[0],inner[k],inner[k+1],false,-1);}
    for(let k=0;k<poly.length;k++){const j=(k+1)%poly.length;triangle(out,outer[k],outer[j],inner[j]);triangle(out,outer[k],inner[j],inner[k]);}
  };
  let windows=0,panels=0;
  for(let j=0;j<T;j++)for(let k=0;k<N;k++){
    const t0=j*thetaMax/T,t1=(j+1)*thetaMax/T,p0=k*2*Math.PI/N,p1=(k+1)*2*Math.PI/N;
    const poly=clip([point(t0,p0),point(t1,p0),point(t1,p1),point(t0,p1)]);
    if(poly.length<3)continue;
    const window=isObservationWindow(j,k);
    closed(window?glass:opaque,poly);panels++;if(window)windows++;
    if(window||j%4===0||k%6===0)for(let i=0;i<poly.length;i++){
      const a=poly[i].clone().multiplyScalar(ri-.015),b=poly[(i+1)%poly.length].clone().multiplyScalar(ri-.015);
      if(a.distanceToSquared(b)>1e-6)seams.push({a,b,window});
    }
  }
  const geometry=data=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals.get(data),3));
    const uv=[];for(let i=0;i<data.length;i+=3)uv.push(Math.atan2(data[i+2],data[i])/(2*Math.PI)+.5,Math.acos(Math.max(-1,Math.min(1,data[i+1]/R)))/Math.PI);
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeBoundingSphere();return g;};
  // Adjacent panels share one physical coaming. Coincident duplicate rods shimmer at distance.
  const unique=new Map(),key=p=>p.toArray().map(v=>v.toFixed(6)).join(',');
  for(const seam of seams){const a=key(seam.a),b=key(seam.b),id=a<b?a+'|'+b:b+'|'+a;
    const previous=unique.get(id);if(previous)previous.window ||= seam.window;else unique.set(id,seam);}
  return {opaque:geometry(opaque),glass:geometry(glass),seams:[...unique.values()],panels,windows};
}
