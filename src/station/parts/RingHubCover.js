import * as T from 'three';
import {TEX_M} from './Builder.js';

/** Actual cylinder root in the hub's YZ plane, including coarse/odd LOD phase. */
export function hubRootLoop(geometry,x){
  const points=new Map(),p=geometry.attributes.position;let outerRadius=0;
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i)-x)<1e-4)outerRadius=Math.max(outerRadius,Math.hypot(p.getY(i),p.getZ(i)));
  // Closed cladding has inner and outer rim vertices at the same end plane.
  // Only the outer polygon mates the cover, never an interleaved double loop.
  for(let i=0;i<p.count;i++)if(outerRadius>.1&&Math.abs(p.getX(i)-x)<1e-4&&Math.abs(Math.hypot(p.getY(i),p.getZ(i))-outerRadius)<1e-5){
    const y=p.getY(i),z=p.getZ(i);points.set(`${Math.round(y*1e6)}|${Math.round(z*1e6)}`,new T.Vector2(y,z));
  }
  const loop=[...points.values()].sort((a,b)=>Math.atan2(a.y,a.x)-Math.atan2(b.y,b.x));
  if(loop.length<3)throw Error('Hub cover has no cylinder root');return loop;
}

/** Closed authored cover around the off-axis crew pipe. Outer edge follows the
 * actual drum polygon; the hole is independent of decorative geometry LOD.
 * Axial thickness/profile are geometric proposals, not a pressure/bearing rating. */
export function ringHubCover(outer,{baseX,depth=0,thickness,boreY=-1,boreRadius=1.2,rows=10}){
  if(outer.length<3||!(thickness>0)||depth<0||!(boreRadius>0))throw Error('Invalid hub cover');
  const centre=new T.Vector2(boreY,0),tau=2*Math.PI,angles=[];
  for(let i=0;i<96;i++)angles.push(i*tau/96);
  for(const p of outer){const a=Math.atan2(p.y,p.x-boreY);angles.push((a+tau)%tau);}
  angles.sort((a,b)=>a-b);const grid=angles.filter((a,i)=>!i||a-angles[i-1]>1e-7);
  if(tau-grid.at(-1)+grid[0]<1e-7)grid.pop();
  const cross=(a,b)=>a.x*b.y-a.y*b.x,radius=Math.max(...outer.map(p=>p.length()));
  const edge=angle=>{
    const d=new T.Vector2(Math.cos(angle),Math.sin(angle));let distance=Infinity;
    for(let i=0;i<outer.length;i++){
      const p=outer[i],e=outer[(i+1)%outer.length].clone().sub(p),den=cross(d,e);if(Math.abs(den)<1e-12)continue;
      const q=p.clone().sub(centre),t=cross(q,e)/den,s=cross(q,d)/den;
      if(t>0&&s>=-1e-8&&s<=1+1e-8)distance=Math.min(distance,t);
    }
    if(!(distance>boreRadius))throw Error('Hub bore outside cover');
    return{inner:centre.clone().addScaledVector(d,boreRadius),outer:centre.clone().addScaledVector(d,distance)};
  };
  const borders=grid.map(edge),rings=[],count=depth?rows:1;
  for(let j=0;j<=count;j++)rings.push(borders.map(b=>{
    const p=b.inner.clone().lerp(b.outer,j/count);
    const x=j===count?0:depth*Math.sqrt(Math.max(0,1-p.lengthSq()/(radius*radius)));
    return new T.Vector3(baseX+x,p.x,p.y);
  }));
  const positions=[],normals=[],uv=[],indices=[],tmp=new T.Vector3();
  const tri=(a,b,c,n)=>{let v=[a,b,c];tmp.crossVectors(b.clone().sub(a),c.clone().sub(a));if(tmp.dot(n)<0)v=[a,c,b];tmp.crossVectors(v[1].clone().sub(v[0]),v[2].clone().sub(v[0])).normalize();const start=positions.length/3;for(const p of v){positions.push(...p.toArray());normals.push(...tmp.toArray());uv.push(p.y/TEX_M,p.z/TEX_M);}indices.push(start,start+1,start+2);};
  const quad=(a,b,c,d,n)=>{tri(a,b,c,n);tri(a,c,d,n);},back=p=>p.clone().add(new T.Vector3(-thickness,0,0));
  for(let i=0;i<grid.length;i++){
    const k=(i+1)%grid.length;
    for(let j=0;j<count;j++){
      const [a,b,c,d]=[rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i]];
      quad(a,b,c,d,new T.Vector3(1,0,0));quad(back(a),back(b),back(c),back(d),new T.Vector3(-1,0,0));
    }
    for(const j of [0,count]){
      const a=rings[j][i],b=rings[j][k],n=new T.Vector3(0,(a.y+b.y)/2-boreY,(a.z+b.z)/2).multiplyScalar(j===0?-1:1);
      quad(a,b,back(b),back(a),n);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();
  g.userData.ringHubCover={baseX,depth,axialThicknessM:thickness,boreY,boreRadiusM:boreRadius,outerVertices:outer.length,boreFacets:grid.length,authored:true,pressureQualified:false,bearingQualified:false};return g;
}
