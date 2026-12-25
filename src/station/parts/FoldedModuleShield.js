import * as T from 'three';
import {TEX_M} from './Builder.js';

/** Finite-thickness folded shield tray. Its underside cavity stays open;
 * the material itself is a closed solid. Authored dimensions, no MMOD/strength rating. */
export function foldedModuleShield(rIn,rOut,arc,length,{segments=6,thickness=.002}={}){
 if(![rIn,rOut,arc,length,thickness].every(Number.isFinite)||rIn<=0||rOut-rIn<=thickness||arc<=0||arc>=Math.PI||length<=2*thickness||arc/2<=thickness/rIn||!Number.isInteger(segments)||segments<1||segments>64)throw Error('Invalid folded shield dimensions');
 const ao=arc/2,ai=ao-thickness/rIn,ho=length/2,hi=ho-thickness,positions=[],normals=[],uv=[],indices=[];
 const P=(r,a,t)=>new T.Vector3(r*Math.cos(a),t,r*Math.sin(a)),N=(a,s=1)=>new T.Vector3(s*Math.cos(a),0,s*Math.sin(a)),E=(a,s=1)=>new T.Vector3(-s*Math.sin(a),0,s*Math.cos(a)),Y=s=>new T.Vector3(0,s,0);
 const v=new T.Vector3(),w=new T.Vector3(),cross=new T.Vector3(),mean=new T.Vector3();
 const quad=(points,ns,tex)=>{const base=positions.length/3;for(let i=0;i<4;i++){positions.push(...points[i].toArray());normals.push(...ns[i].toArray());uv.push(...tex[i]);}for(const tri of [[0,1,2],[0,2,3]]){cross.crossVectors(v.subVectors(points[tri[1]],points[tri[0]]),w.subVectors(points[tri[2]],points[tri[0]]));mean.copy(ns[tri[0]]).add(ns[tri[1]]).add(ns[tri[2]]);const t=cross.dot(mean)<0?[tri[0],tri[2],tri[1]]:tri;indices.push(...t.map(i=>base+i));}};
 const texture=(a,t)=>[rOut*a/TEX_M,t/TEX_M];
 const n=Math.max(segments,Math.ceil(arc/.12));
 const angles=[...Array.from({length:n+1},(_,i)=>-ao+2*ao*i/n),-ai,ai].sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>1e-12);
 const innerAngles=angles.filter(a=>a>=-ai-1e-12&&a<=ai+1e-12),times=[-ho,-hi,hi,ho];
 // Shared facet angles keep the inner skin inside every outer facet, including
 // narrow trim panels. Independently scaled rings could cross under coarse LOD.
 for(const [radius,as,ts,sign]of [[rOut,angles,times,1],[rOut-thickness,innerAngles,[-hi,hi],-1]]){
  for(let i=0;i<as.length-1;i++){
   const a0=as[i],a1=as[i+1];
   for(let j=0;j<ts.length-1;j++){const t0=ts[j],t1=ts[j+1];quad([P(radius,a0,t0),P(radius,a1,t0),P(radius,a1,t1),P(radius,a0,t1)],[N(a0,sign),N(a1,sign),N(a1,sign),N(a0,sign)],[texture(a0,t0),texture(a1,t0),texture(a1,t1),texture(a0,t1)]);}
   for(const end of [-1,1]){const t=end*ts.at(-1),normal=Y(end*sign);quad([P(rIn,a0,t),P(rIn,a1,t),P(radius,a1,t),P(radius,a0,t)],[normal,normal,normal,normal],[[rIn*a0/TEX_M,0],[rIn*a1/TEX_M,0],[radius*a1/TEX_M,(radius-rIn)/TEX_M],[radius*a0/TEX_M,(radius-rIn)/TEX_M]]);}
  }
  for(const side of [-1,1]){const angle=side*as.at(-1),normal=E(angle,side*sign);for(let j=0;j<ts.length-1;j++){const t0=ts[j],t1=ts[j+1];quad([P(rIn,angle,t0),P(rIn,angle,t1),P(radius,angle,t1),P(radius,angle,t0)],[normal,normal,normal,normal],[[t0/TEX_M,0],[t1/TEX_M,0],[t1/TEX_M,(radius-rIn)/TEX_M],[t0/TEX_M,(radius-rIn)/TEX_M]]);}}
 }
 for(let i=0;i<angles.length-1;i++)for(let j=0;j<times.length-1;j++){
  const a=angles[i],b=angles[i+1],t0=times[j],t1=times[j+1];if(Math.abs((a+b)/2)<ai&&Math.abs((t0+t1)/2)<hi)continue;
  quad([P(rIn,a,t0),P(rIn,b,t0),P(rIn,b,t1),P(rIn,a,t1)],[N(a,-1),N(b,-1),N(b,-1),N(a,-1)],[texture(a,t0),texture(b,t0),texture(b,t1),texture(a,t1)]);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();g.userData.shieldPanel={thicknessM:thickness,minimumTopFacetNormalM:thickness*Math.cos(Math.max(...angles.slice(1).map((a,i)=>a-angles[i]))/2),authored:true,impactQualified:false,structuralQualified:false};return g;
}
