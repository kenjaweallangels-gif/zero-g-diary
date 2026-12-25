import * as T from 'three';
import {TEX_M} from './Builder.js';

/** Authored hollow free-end adapter. Skin thickness is a radial geometric
 * continuation, not a pressure, thermal blanket or strength qualification. */
export function freeModuleEndcap(hull,end,{angles,thickness=.0047752,length=.9,tipRadius=hull.r*.62,portRadius=.7,faceThickness=.06}={}){
 if(![-1,1].includes(end)||![thickness,length,tipRadius,portRadius,faceThickness].every(Number.isFinite)||thickness<=0||thickness>=tipRadius-portRadius||length<=0||tipRadius<=portRadius||tipRadius>=hull.r||portRadius<=0||faceThickness<=0||faceThickness>=length||!angles||angles.length<13)throw Error('Invalid free module endcap');
 const ordered=[...angles];if(ordered.some((a,i)=>!Number.isFinite(a)||(i&&a<=ordered[i-1]))||Math.abs(ordered.at(-1)-ordered[0]-2*Math.PI)>1e-9)throw Error('Invalid endcap boundary angles');
 const surface=profile=>{
  const positions=[],normals=[],uv=[],indices=[],cross=new T.Vector3(),v=new T.Vector3(),w=new T.Vector3();
  const P=(r,t,a)=>new T.Vector3(r*Math.cos(a),end*(hull.len/2+t),r*Math.sin(a));
  for(let j=0;j<profile.length;j++){
   const [r0,t0]=profile[j],[r1,t1]=profile[(j+1)%profile.length],dr=r1-r0,dt=t1-t0,l=Math.hypot(dr,dt);if(l<=0)throw Error('Collapsed endcap profile edge');
   for(let i=0;i<ordered.length-1;i++){
    const a=ordered[i],b=ordered[i+1],points=[P(r0,t0,a),P(r0,t0,b),P(r1,t1,b),P(r1,t1,a)],ns=[a,b,b,a].map(c=>new T.Vector3(dt*Math.cos(c)/l,-end*dr/l,dt*Math.sin(c)/l)),base=positions.length/3;
    for(let k=0;k<4;k++){positions.push(...points[k].toArray());normals.push(...ns[k].toArray());const angle=k===0||k===3?a:b,rad=k<2?r0:r1;uv.push(angle*rad/TEX_M,(k<2?0:l)/TEX_M);}
    for(const tri of [[0,1,2],[0,2,3]]){cross.crossVectors(v.subVectors(points[tri[1]],points[tri[0]]),w.subVectors(points[tri[2]],points[tri[0]]));const ids=cross.dot(ns[tri[0]])<0?[tri[0],tri[2],tri[1]]:tri;indices.push(...ids.map(k=>base+k));}
   }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.applyMatrix4(hull.frame);g.computeBoundingBox();g.computeBoundingSphere();return g;
 };
 const cone=surface([[hull.r,0],[tipRadius,length],[tipRadius-thickness,length],[hull.r-thickness,0]]),face=surface([[tipRadius,length-.01],[tipRadius,length-.01+faceThickness],[portRadius,length-.01+faceThickness],[portRadius,length-.01]]);
 const metadata={owner:hull.name,end,rootRadiusM:hull.r,tipRadiusM:tipRadius,radialThicknessM:thickness,minimumConeNormalThicknessM:thickness/Math.hypot(1,(hull.r-tipRadius)/length),lengthM:length,portRadiusM:portRadius,faceThicknessM:faceThickness,authored:true,pressureQualified:false,structuralQualified:false};cone.userData.moduleCap={...metadata,part:'cone'};face.userData.moduleCap={...metadata,part:'annularFace'};return{cone,face,metadata};
}
