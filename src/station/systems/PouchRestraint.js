import * as T from 'three';

const cache=new Map();
function clip(poly,bound,sign){
 const out=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],ia=(a[0]-bound)*sign>=-1e-12,ib=(b[0]-bound)*sign>=-1e-12;
  if(ia)out.push(a);if(ia!==ib){const f=(bound-a[0])/(b[0]-a[0]);out.push([bound,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]);}
 }return out;
}
/** Closed webbing at the convex support envelope of the actual pouch strip.
 * It bridges folds under tension and meets two tray anchors. Authored rest shape, not a cloth solver. */
export function pouchRestraint(geometry,centerX,height,depth,{width=.018,thickness=.0015,anchorY=-height/2,anchorZ=depth/2+.010}={}){
 if(![centerX,height,depth,width,thickness,anchorY,anchorZ].every(Number.isFinite)||!(height>0&&depth>0&&width>0&&thickness>0&&anchorZ>depth/2))throw new RangeError('Invalid pouch restraint dimensions');
 const key=[geometry.uuid,centerX,height,depth,width,thickness,anchorY,anchorZ].join('|');if(cache.has(key))return cache.get(key);
 const points=[[-anchorZ,anchorY],[anchorZ,anchorY]],pos=geometry.attributes.position,index=geometry.index;
 for(let k=0;k<(index?index.count:pos.count);k+=3){
  let poly=[0,1,2].map(j=>{const i=index?index.getX(k+j):k+j;return[pos.getX(i),pos.getY(i),pos.getZ(i)];});
  poly=clip(clip(poly,centerX-width/2,1),centerX+width/2,-1);for(const p of poly)points.push([p[2],p[1]]);
 }
 const unique=[...new Map(points.map(p=>[p.map(v=>v.toFixed(8)).join('|'),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),upper=[],cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 for(let i=unique.length-1;i>=0;i--){const p=unique[i];while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=1e-12)upper.pop();upper.push(p);}
 const rings=[],positions=[],normals=[];
 for(let i=0;i<upper.length-1;i++){const dz=upper[i+1][0]-upper[i][0],dy=upper[i+1][1]-upper[i][1],length=Math.hypot(dz,dy);normals.push([dy/length,-dz/length]);}
 for(let i=0;i<upper.length;i++){
  const a=normals[Math.max(0,i-1)],b=normals[Math.min(normals.length-1,i)],nz=a[0]+b[0],ny=a[1]+b[1],length=Math.hypot(nz,ny),normal=[nz/length,ny/length],miter=thickness/Math.max(.25,normal[0]*b[0]+normal[1]*b[1]),p=upper[i];
  rings.push([[centerX-width/2,p[1],p[0]],[centerX+width/2,p[1],p[0]],[centerX+width/2,p[1]+normal[1]*miter,p[0]+normal[0]*miter],[centerX-width/2,p[1]+normal[1]*miter,p[0]+normal[0]*miter]]);
 }
 const tri=(a,b,c)=>positions.push(...a,...b,...c);
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<4;j++){const n=(j+1)%4;tri(rings[i][j],rings[i+1][j],rings[i+1][n]);tri(rings[i][j],rings[i+1][n],rings[i][n]);}
 tri(rings[0][0],rings[0][1],rings[0][2]);tri(rings[0][0],rings[0][2],rings[0][3]);const last=rings.at(-1);tri(last[0],last[2],last[1]);tri(last[0],last[3],last[2]);
 let volume=0;for(let i=0;i<positions.length;i+=9){const a=new T.Vector3(...positions.slice(i,i+3)),b=new T.Vector3(...positions.slice(i+3,i+6)),c=new T.Vector3(...positions.slice(i+6,i+9));volume+=a.dot(b.cross(c))/6;}
 if(volume<0)for(let i=0;i<positions.length;i+=9)for(let axis=0;axis<3;axis++){const temp=positions[i+3+axis];positions[i+3+axis]=positions[i+6+axis];positions[i+6+axis]=temp;}
 const result=new T.BufferGeometry();result.setAttribute('position',new T.Float32BufferAttribute(positions,3));result.computeVertexNormals();result.userData.restraint={width,thickness,centerX,profile:upper,anchors:[upper[0],upper.at(-1)],restShapeOnly:true};cache.set(key,result);return result;
}
