import * as T from 'three';

function clip(poly,axis,bound,sign){
 const out=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],ia=(a[axis]-bound)*sign>=-1e-12,ib=(b[axis]-bound)*sign>=-1e-12;
  if(ia)out.push(a);if(ia!==ib){const f=(bound-a[axis])/(b[axis]-a[axis]);out.push(a.map((v,j)=>j===axis?bound:v+(b[j]-v)*f));}
 }return out;
}
/** Sewn rectangular patch follows actual front triangles, with returned edges and a closed backing. */
export function fabricPatch(body,width,height,{offset=.00002,depth=.0006,closed=true}={}){
 const p=body.attributes.position,index=body.index,positions=[],uv=[],tri=(a,b,c)=>{for(const v of [a,b,c]){positions.push(...v);uv.push(v[0]/width+.5,v[1]/height+.5);}};
 for(let k=0;k<(index?index.count:p.count);k+=3){
  let poly=[0,1,2].map(j=>{const i=index?index.getX(k+j):k+j;return[p.getX(i),p.getY(i),p.getZ(i)];});
  const [a,b,c]=poly;if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<=1e-14)continue;
  for(const [axis,size]of [[0,width],[1,height]])poly=clip(clip(poly,axis,-size/2,1),axis,size/2,-1);
  if(poly.length<3)continue;
  const bottom=poly.map(v=>[v[0],v[1],v[2]+offset]),top=poly.map(v=>[v[0],v[1],v[2]+offset+(closed?depth:0)]);
  for(let i=1;i<poly.length-1;i++){tri(top[0],top[i],top[i+1]);if(closed)tri(bottom[0],bottom[i+1],bottom[i]);}
  if(closed)for(let i=0;i<poly.length;i++){
   const j=(i+1)%poly.length,onEdge=[0,1].some(axis=>Math.abs(Math.abs(poly[i][axis])-[width,height][axis]/2)<1e-9&&Math.abs(poly[i][axis]-poly[j][axis])<1e-9);
   if(onEdge){tri(bottom[i],bottom[j],top[j]);tri(bottom[i],top[j],top[i]);}
  }
 }
 const result=new T.BufferGeometry();result.setAttribute('position',new T.Float32BufferAttribute(positions,3));result.setAttribute('uv',new T.Float32BufferAttribute(uv,2));result.computeVertexNormals();return result;
}
