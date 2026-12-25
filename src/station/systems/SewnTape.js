import * as T from 'three';

const cache=new WeakMap();
export const SEWN_TAPE=Object.freeze({width:.012,thickness:.00035,offset:.00002,tile:.027,pitch:.0045});

function clip(poly,a,b){
 const result=[],distance=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
 for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],dp=distance(p),dq=distance(q),inside=dp>=-1e-13,next=dq>=-1e-13;
  if(inside)result.push(p);
  if(inside!==next){const t=dp/(dp-dq);result.push(p.map((v,k)=>v+(q[k]-v)*t));}
 }
 return result;
}

/** Thin closed tape clipped to the actual front triangles. UV0 follows the sewn
 * path; shared stitch maps stay aligned through folds instead of world projection.
 * This is a fixed closed zipper tape, not an operable bag or cloth-force solver. */
export function sewnTape(body){
 if(cache.has(body))return cache.get(body);
 const D=SEWN_TAPE,path=body.userData.softStowage.closure.slice(0,-1).map(p=>p.slice(0,2)),count=path.length,
  lengths=[0],sides=[],positions=[],uv=[],edges=new Map(),attributes=body.attributes.position,index=body.index;
 let total=0;
 for(let i=0;i<count;i++){const a=path[i],b=path[(i+1)%count];total+=Math.hypot(b[0]-a[0],b[1]-a[1]);lengths.push(total);}
 const repeats=Math.max(1,Math.round(total/D.tile)),tile=total/repeats;
 for(let i=0;i<count;i++){
  const a=path[(i+count-1)%count],b=path[i],c=path[(i+1)%count],p=new T.Vector2(b[0]-a[0],b[1]-a[1]).normalize(),q=new T.Vector2(c[0]-b[0],c[1]-b[1]).normalize(),normal=new T.Vector2(-p.y-q.y,p.x+q.x).normalize(),extent=D.width*.5/normal.dot(new T.Vector2(-q.y,q.x));
  if(!(extent>0&&extent<D.width))throw Error('Unsupported sewn-tape corner');
  sides.push([[1,0],[-1,1]].map(([sign,v])=>[b[0]+normal.x*extent*sign,b[1]+normal.y*extent*sign,lengths[i]/tile,v]));
 }
 const key=p=>p.slice(0,3).map(v=>Math.round(v*1e7)).join(','),tri=(a,b,c)=>{
  if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<1e-14)return;
  for(const p of [a,b,c]){positions.push(p[0],p[1],p[2]);uv.push(p[3],p[4]);}
 };
 const wallTri=(a,b,c)=>{for(const p of [a,b,c]){positions.push(p[0],p[1],p[2]);uv.push(p[3],p[4]);}};
 const lift=(p,z)=>[p[0],p[1],p[2]+z,p[3],p[4]];
 for(let i=0;i<count;i++){
  const j=(i+1)%count,A=sides[i][0],B=sides[i][1],C=[...sides[j][1]],E=[...sides[j][0]];
  if(!j){C[2]=E[2]=repeats;}
  for(const region of [[A,B,C],[A,C,E]]){
   const [a,b,c]=region,den=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
   if(den<=1e-14)continue;
   const minX=Math.min(...region.map(p=>p[0])),maxX=Math.max(...region.map(p=>p[0])),minY=Math.min(...region.map(p=>p[1])),maxY=Math.max(...region.map(p=>p[1]));
   for(let k=0;k<(index?index.count:attributes.count);k+=3){
    let poly=[0,1,2].map(j=>{const n=index?index.getX(k+j):k+j;return[attributes.getX(n),attributes.getY(n),attributes.getZ(n)];});
    const [p,q,r]=poly;
    if((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])<=1e-14||Math.max(...poly.map(p=>p[0]))<minX||Math.min(...poly.map(p=>p[0]))>maxX||Math.max(...poly.map(p=>p[1]))<minY||Math.min(...poly.map(p=>p[1]))>maxY)continue;
    for(let n=0;n<3&&poly.length;n++)poly=clip(poly,region[n],region[(n+1)%3]);
    if(poly.length<3)continue;
    poly=poly.map(p=>{const x=p[0]-a[0],y=p[1]-a[1],u=(x*(c[1]-a[1])-y*(c[0]-a[0]))/den,v=((b[0]-a[0])*y-(b[1]-a[1])*x)/den;return[...p,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]),a[3]+u*(b[3]-a[3])+v*(c[3]-a[3])];});
    const bottom=poly.map(p=>lift(p,D.offset)),top=poly.map(p=>lift(p,D.offset+D.thickness));
    for(let n=1;n<poly.length-1;n++){tri(top[0],top[n],top[n+1]);tri(bottom[0],bottom[n+1],bottom[n]);}
    for(let n=0;n<poly.length;n++){
     const a=poly[n],b=poly[(n+1)%poly.length],ka=key(a),kb=key(b);if(ka===kb)continue;
     const edgeKey=ka<kb?ka+'|'+kb:kb+'|'+ka,previous=edges.get(edgeKey);
     if(previous)edges.delete(edgeKey);else edges.set(edgeKey,[a,b]);
    }
   }
  }
 }
 for(const [a,b]of edges.values()){
  const A=lift(a,D.offset),B=lift(b,D.offset),C=lift(b,D.offset+D.thickness),E=lift(a,D.offset+D.thickness);wallTri(A,B,C);wallTri(A,C,E);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
 geometry.userData.sewnTape={...D,totalLength:total,repeats,tileMeters:tile,actualPitchMeters:tile/6,frontConforming:true,normalReliefOnly:true};cache.set(body,geometry);return geometry;
}

export function sewnTapeMaterial(ctx){
 const set=ctx.textures?.sewnTape?.(),material=new T.MeshPhysicalMaterial({name:'Common cargo sewn zipper tape',color:0xffffff,roughness:1,metalness:0,sheen:.25,sheenColor:0xd9d4c4,sheenRoughness:.9,
  ...(set?{map:set.map,normalMap:set.normalMap,roughnessMap:set.ormMap,aoMap:set.ormMap,aoMapIntensity:.35}:{} )});
 material.userData.sewnTape={...SEWN_TAPE,generator:'tools/bake-sewn-tape.py',normalReliefOnly:true};return material;
}
