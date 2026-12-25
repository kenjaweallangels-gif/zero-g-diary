import * as T from 'three';
import {MeshWriter} from './Mesh.js';
import {immutablePrismShape} from '../../core/ImmutablePrismShape.js';
// Captured pin/washer fits must keep their authored facets under browser LOD.
const CylinderGeometry=T.ExactCylinderGeometry||T.CylinderGeometry,LatheGeometry=T.ExactLatheGeometry||T.LatheGeometry;

const cache=new Map();
export const ROUND_HATCH_LEAF=Object.freeze({depth:.07,radialInset:.01,segments:32});
const shapeCache=new Map();
/** Exact faceted extrusion data from the source writer. The distance kernel uses
 * segment/cap features without per-frame BVH callbacks or triangle allocations. */
export function hatchCollisionShape(radius,depth,segments){
 if(!Number.isFinite(radius)||!Number.isFinite(depth)||radius<=0||depth<=0||!Number.isInteger(segments)||segments<5)throw new RangeError('Invalid faceted hatch collision shape');
 const key=[radius,depth,segments].join('|');if(shapeCache.has(key))return shapeCache.get(key);
 const W=new MeshWriter(1);W.cyl('body',new T.Matrix4().makeRotationX(Math.PI/2),radius,radius,depth,segments);const geometry=W.build().get('body'),p=geometry.attributes.position,points=new Float64Array(segments*2),planes=new Float64Array(segments*3);
 for(let i=0;i<segments;i++){points[2*i]=p.getX(2*i);points[2*i+1]=(p.getY(2*i)+p.getY(2*i+1))*.5;}
 for(let i=0;i<segments;i++){const j=(i+1)%segments,dx=points[2*j]-points[2*i],dy=points[2*j+1]-points[2*i+1],length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length;planes[3*i]=nx;planes[3*i+1]=ny;planes[3*i+2]=nx*points[2*i]+ny*points[2*i+1];}
 geometry.computeBoundingSphere();const shape=immutablePrismShape({geometry,points,planes,halfDepth:Math.abs(p.getZ(0))});shapeCache.set(key,shape);return shape;
}

/** Leaf body is triangle-exact; small handwheel/rim tubes use bounded capsules.
 * Every child has a safe enclosing sphere for exact nearest-child rejection. */
export function hatchLeafCollider(K,doorMatrix,radius){
 const children=[],bound=(child,center,r)=>{child.bound={center:center.clone(),radius:r};children.push(child);};
 const cylinder=(name,p,r,depth,segments)=>{
  const shape=hatchCollisionShape(r,depth,segments),center=new T.Vector3(...p);bound({type:'prism',name,shape,center,quaternion:new T.Quaternion()},center.clone().add(shape.geometry.boundingSphere.center),shape.geometry.boundingSphere.radius);
 };
 const capsule=(name,a,b,r)=>{const centre=a.clone().add(b).multiplyScalar(.5);bound({type:'capsule',name,a,b,radius:r},centre,a.distanceTo(b)/2+r);};
 const torus=(name,p,R,r,segments)=>{for(let i=0;i<segments;i++){const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;capsule(name,new T.Vector3(p[0]+R*Math.cos(a),p[1]+R*Math.sin(a),p[2]),new T.Vector3(p[0]+R*Math.cos(b),p[1]+R*Math.sin(b),p[2]),r);}};
 cylinder('Actual faceted pressure-hatch leaf',[0,0,0],radius,ROUND_HATCH_LEAF.depth,K.W.seg(ROUND_HATCH_LEAF.segments,5));
 cylinder('Actual central handwheel gearbox',[0,0,.075],.05,.07,K.W.seg(12,5));
 cylinder('Inspection cover glass',[0,(radius+ROUND_HATCH_LEAF.radialInset)*.62,.041],.05,.002,K.W.seg(16,5));
 torus('Handwheel rim',[0,0,.11],.17,.016,K.W.seg(24,6));
 torus('Inspection cover bezel',[0,(radius+ROUND_HATCH_LEAF.radialInset)*.62,.045],.055,.012,K.W.seg(16,6));
 for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;capsule('Handwheel spoke',new T.Vector3(0,0,.11),new T.Vector3(.17*Math.cos(a),.17*Math.sin(a),.11),.01);}
 return{type:'compound',name:'Hub pressure hatch leaf and handwheel',center:new T.Vector3().setFromMatrixPosition(doorMatrix),quaternion:new T.Quaternion().setFromRotationMatrix(doorMatrix),children,localPoint:new T.Vector3(),childNormal:new T.Vector3(),bestNormal:new T.Vector3(),inverse:new T.Quaternion()};
}
/** Positive-X boundary of the actual regular door polygon, not an ideal circle. */
export function hatchEdgeX(y,radius,segments){
 let x=-Infinity;
 for(let i=0;i<segments;i++){
  const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments,ay=-Math.sin(a)*radius,by=-Math.sin(b)*radius;
  if(Math.abs(by-ay)<1e-12||y<Math.min(ay,by)-1e-10||y>Math.max(ay,by)+1e-10)continue;
  const t=(y-ay)/(by-ay);x=Math.max(x,Math.cos(a)*radius*(1-t)+Math.cos(b)*radius*t);
 }if(!Number.isFinite(x))throw new RangeError('Hinge root must meet the door polygon');return x;
}

/** Closed lofted ear whose root follows the real faceted door side over its full
 * width. A coincident weld interface joins it; no hidden insertion into the leaf. */
export function hatchEar(radius,reach,segments,centreY){
 const half=.032,boss=.022,rootHalf=.010,cut=Math.asin(rootHalf/boss),n=32,ys=[centreY-half,centreY+half];
 // Both sides of a symmetric polygon contribute the same Y. Coincident loft
 // stations collapse to zero-area Float32 strips instead of adding detail.
 for(let i=0;i<segments;i++){const y=-Math.sin(i*2*Math.PI/segments)*radius;if(y>ys[0]+1e-8&&y<ys[1]-1e-8&&!ys.some(v=>Math.abs(v-y)<1e-9))ys.push(y);}ys.sort((a,b)=>a-b);
 const outer=y=>{
  const points=[[hatchEdgeX(y,radius,segments)-reach,-rootHalf]];
  for(let i=0;i<=n;i++){const a=Math.PI+cut+i*(2*Math.PI-2*cut)/n;points.push([boss*Math.cos(a),boss*Math.sin(a)]);}
  points.push([hatchEdgeX(y,radius,segments)-reach,rootHalf]);return points;
 };
 const inner=Array.from({length:32},(_,i)=>{const a=-i*2*Math.PI/32;return[.0063*Math.cos(a),.0063*Math.sin(a)];}),positions=[];
 const point=(p,y)=>[p[0],y,p[1]],tri=(a,b,c)=>positions.push(...a,...b,...c);
 const join=(lower,upper,y0,y1)=>{for(let i=0;i<lower.length;i++){const j=(i+1)%lower.length;tri(point(lower[i],y0),point(upper[i],y1),point(upper[j],y1));tri(point(lower[i],y0),point(upper[j],y1),point(lower[j],y0));}};
 for(let k=1;k<ys.length;k++){join(outer(ys[k-1]),outer(ys[k]),ys[k-1],ys[k]);join(inner,inner,ys[k-1],ys[k]);}
 for(const [y,reverse]of [[ys[0],false],[ys.at(-1),true]]){
  const contour=outer(y),all=contour.concat(inner),indices=T.ShapeUtils.triangulateShape(contour.map(p=>new T.Vector2(...p)),[inner.map(p=>new T.Vector2(...p))]);
  for(const ids of indices){const [a,b,c]=ids.map(i=>point(all[i],y));tri(a,reverse?c:b,reverse?b:c);}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();g.userData.hatchEar={radius,reach,segments,centreY,halfWidth:half,rootHalf,stations:ys};return g;
}

/** Authored parked pressure-hatch support. Geometry is independent of a pressure
 * or door actuator model; this does not make the retained static hatch operable. */
export function roundHatchSupport({radius,reach,frameOuter,segments}){
 const key=[radius,reach,frameOuter,segments].join('|');if(cache.has(key))return cache.get(key);
 const parts=[],add=(name,geometry,position,frame='fixed',rotation=null)=>{const p={name,geometry,position,frame,rotation};if(geometry.type==='LatheGeometry')geometry.normalizeNormals();geometry.userData.roundHatchSupport={name,frame};parts.push(p);return p;};
 const axisZ=.12,baseX=frameOuter+.075,cheek=(y)=>{
  const s=new T.Shape();for(const [i,p]of [[reach-.04,.095],[frameOuter+.005,.095],[frameOuter+.030,.035],[frameOuter+.120,.035],[frameOuter+.120,.155],[reach-.04,.155]].entries())i?s.lineTo(...p):s.moveTo(...p);s.closePath();
  const hole=new T.Path();hole.absarc(reach,axisZ,.0063,0,Math.PI*2,true);s.holes.push(hole);const g=new T.ExtrudeGeometry(s,{depth:.012,bevelEnabled:false,curveSegments:32});g.translate(0,0,-.006);add('Bored fixed clevis cheek',g,[0,y,0],'fixed',[Math.PI/2,0,0]);
 };
 for(const y of [-.25,.25]){
  add('Welded hinge base against bulkhead',new T.BoxGeometry(.12,.13,.020),[baseX,y,.025]);
  for(const side of [-1,1]){
   cheek(y+side*.047);
   const thrust=[[.0063,-.0045],[.019,-.0045],[.019,.0045],[.0063,.0045],[.0063,-.0045]].map(p=>new T.Vector2(...p));add('Inner thrust washer against moving ear',new LatheGeometry(thrust,64),[reach,y+side*.0365,axisZ]);
   const profile=[[.0063,-.004],[.009,-.004],[.009,.004],[.0063,.004],[.0063,-.004]].map(p=>new T.Vector2(...p));add('Captive pin end spacer',new LatheGeometry(profile,64),[reach,y+side*.057,axisZ]);
   add('Captive hinge pin head',new CylinderGeometry(.010,.010,.008,32),[reach,y+side*.065,axisZ]);
  }
  add('Continuous captured hinge pin',new CylinderGeometry(.006,.006,.122,32),[reach,y,axisZ]);
  add('Bored moving ear conforming to door side',hatchEar(radius,reach,segments,y),[0,0,0],'leaf');
 }
 cache.set(key,parts);return parts;
}

/** Append under the existing fixed frame and the unchanged parked leaf transform. */
export function appendRoundHatchSupport(K,F,{radius,reach,frameOuter,angle}){
 const parts=roundHatchSupport({radius,reach,frameOuter,segments:K.W.seg(32,5)}),fixed=F,leaf=F.clone().multiply(new T.Matrix4().makeTranslation(reach,0,.12)).multiply(new T.Matrix4().makeRotationY(angle));
 for(const p of parts){
  const M=(p.frame==='leaf'?leaf:fixed).clone().multiply(new T.Matrix4().makeTranslation(...p.position));if(p.rotation)M.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...p.rotation)));K.W.geometry(K.set+'metal',M,p.geometry,0xa1aaad);
  if(K.solids){p.geometry.computeBoundingBox();const box=p.geometry.boundingBox,rotation=new T.Quaternion().setFromRotationMatrix(M);K.solids.push({type:'box',name:'Hub hatch '+p.name,center:box.getCenter(new T.Vector3()).applyMatrix4(M),halfSize:box.getSize(new T.Vector3()).multiplyScalar(.5),quaternion:rotation});}
 }
 if(K.solids)K.solids.push(hatchLeafCollider(K,leaf.clone().multiply(new T.Matrix4().makeTranslation(-reach,0,0)),radius));
 if(K.functionalDetail){K.functionalDetail.added.pressureHatchHinges=(K.functionalDetail.added.pressureHatchHinges||0)+2;K.functionalDetail.attachmentInterfaces+=4;}
}
