import * as T from 'three';
import {HullFrame,latheAt,TEX_M} from './Builder.js';
import {portedModuleShell} from './PortedModuleShell.js';

const TAU=2*Math.PI,wrap=a=>a-TAU*Math.floor(a/TAU);

/** Retain finite material around strip bays, including slots exiting a blanket end.
 * The extra20mm trim clearance is authored, not a qualified seal/thermal joint. */
export function stripModuleWrap(H,c,length,radius,{thickness=.004,kind='blanket',padding=.02}={}){
 const offset=c.clone().sub(H.center).dot(H.dir),layer=new HullFrame(c,H.dir,radius,length,H.name),half=length/2;
 const strips=H.windowStrips.map(s=>({...s,theta:s.theta,halfAngle:s.halfAngle+padding/H.r,from:Math.max(-half,s.from-offset-padding),to:Math.min(half,s.to-offset+padding)})).filter(s=>s.to>s.from);
 const g=portedModuleShell(layer,{thickness,openings:[],strips,allowEndSlots:true});
 g.userData.moduleStripLayer={...g.userData.moduleSkin,role:'wrappedMaterial'};
 delete g.userData.moduleSkin; // A blanket is not another primary pressure vessel.
 g.userData.hollowWrap={owner:H.name,kind,centre:c.toArray(),axis:H.dir.toArray(),radiusM:radius,lengthM:length,radialThicknessM:thickness,trimmedForStrips:true,stripIds:strips.map(s=>s.id),authored:true,thermalQualified:false,structuralQualified:false};return g;
}

export function stripHardwareClear(H,t,theta,halfAxial=0,halfArc=0){
 return !(H.windowStrips||[]).some(s=>t+halfAxial>s.from&&t-halfAxial<s.to&&Math.abs(Math.atan2(Math.sin(theta-s.theta),Math.cos(theta-s.theta)))<s.halfAngle+halfArc/H.r);
}

/** Complement of full strip bays for a narrow transverse part. Put the angular
 * seam inside a removed bay so retained sectors never have coincident end caps. */
export function stripRetainedAngles(H,from,to,padding=.02){
 const slots=(H.windowStrips||[]).filter(s=>to>s.from&&from<s.to);if(!slots.length)return[[0,TAU]];
 const seam=slots[0].theta,cuts=[];
 for(const s of slots){const c=seam+wrap(s.theta-seam),a=s.halfAngle+padding/H.r;for(const turn of[-TAU,0,TAU]){const lo=Math.max(seam,c-a+turn),hi=Math.min(seam+TAU,c+a+turn);if(hi>lo)cuts.push([lo,hi]);}}
 cuts.sort((a,b)=>a[0]-b[0]);const keep=[];let cursor=seam;for(const[lo,hi]of cuts){if(lo>cursor+1e-10)keep.push([cursor,lo]);cursor=Math.max(cursor,hi);}if(cursor<seam+TAU-1e-10)keep.push([cursor,seam+TAU]);return keep;
}

/** Closed revolved profile sectors, rather than an intact ring over the glazing.
 * Profile and trim are illustrative geometry, not a welding/load/material model. */
export function stripSafeLathe(H,t,profile,segments=72,{padding=.02,kind='trimmedRing'}={}){
 const ys=profile.map(p=>p[1]),keep=stripRetainedAngles(H,t+Math.min(...ys),t+Math.max(...ys),padding);
 if(keep.length===1&&keep[0][0]===0&&keep[0][1]===TAU)return latheAt(H.axisPoint(t),H.dir,profile,segments);
 let shape=profile.map(p=>new T.Vector2(...p));if(shape[0].distanceTo(shape.at(-1))<1e-10)shape.pop();if(T.ShapeUtils.area(shape)<0)shape.reverse();
 if(shape.length<3||shape.some(p=>!Number.isFinite(p.x+p.y)||p.x<=0))throw Error('Invalid trimmed ring profile');
 const triangles=T.ShapeUtils.triangulateShape(shape.map(p=>p.clone()),[]),positions=[],normals=[],uv=[],indices=[],P=(p,a)=>H.point(t+p.y,a,p.x),scratch=new T.Vector3();
 const tri=(a,b,c,n,tex)=>{let p=[a,b,c],u=tex;scratch.crossVectors(b.clone().sub(a),c.clone().sub(a));if(scratch.dot(n)<0){p=[a,c,b];u=[tex[0],tex[2],tex[1]];}const base=positions.length/3;for(let i=0;i<3;i++){positions.push(...p[i].toArray());normals.push(...n.toArray());uv.push(...u[i]);}indices.push(base,base+1,base+2);};
 const quad=(p,n,tex)=>{tri(p[0],p[1],p[2],n,tex.slice(0,3));tri(p[0],p[2],p[3],n,[tex[0],tex[2],tex[3]]);};
 for(const[a,b]of keep){
  const count=Math.max(2,Math.ceil(segments*(b-a)/TAU));
  for(let j=0;j<count;j++){const aa=a+(b-a)*j/count,bb=a+(b-a)*(j+1)/count;for(let i=0;i<shape.length;i++){
   const p=shape[i],q=shape[(i+1)%shape.length],dr=q.x-p.x,dy=q.y-p.y,n=H.normal((aa+bb)/2).multiplyScalar(dy).addScaledVector(H.dir,-dr).normalize(),distance=p.distanceTo(q);
   quad([P(p,aa),P(p,bb),P(q,bb),P(q,aa)],n,[[aa*p.x/TEX_M,0],[bb*p.x/TEX_M,0],[bb*q.x/TEX_M,distance/TEX_M],[aa*q.x/TEX_M,distance/TEX_M]]);
  }}
  for(const[angle,sign]of[[a,-1],[b,1]]){const n=H.normal(angle+Math.PI/2).multiplyScalar(sign);for(const ids of triangles)tri(...ids.map(i=>P(shape[i],angle)),n,ids.map(i=>[shape[i].x/TEX_M,shape[i].y/TEX_M]));}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();g.userData.stripTrimmedRing={owner:H.name,t,kind,paddingM:padding,retainedAngles:keep,profile:shape.map(p=>p.toArray()),authored:true,structuralQualified:false,thermalQualified:false};return g;
}
