import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';
import {MICRO_APPLY} from '../core/SurfaceMicroDetail.js';
import {WebbingReserve} from './WebbingReserve.js';

const width=.040,thickness=.0012,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export {materialDistanceFinish as patchWebbingMaterialDistance};
function plate(points,holes,depth){const outer=points.map(p=>new T.Vector2(...p));if(!T.ShapeUtils.isClockWise(outer))outer.reverse();const shape=new T.Shape(outer);for(const hole of holes){const inner=hole.map(p=>new T.Vector2(...p));if(T.ShapeUtils.isClockWise(inner))inner.reverse();shape.holes.push(new T.Path(inner));}const g=new T.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:false});g.translate(0,0,-depth/2);return g;}
const rectangle=(x0,x1,y0,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const circle=(r,n)=>Array.from({length:n},(_,i)=>[r*Math.sin(i*2*Math.PI/n),r*Math.cos(i*2*Math.PI/n)]);

// The station's manufactured finishes normally project in object metres. A fed
// strip instead needs MATERIAL metres: its weave must travel with its stock.
// Use one packed lookup and a derivative UV basis on the actual moving surface.
const MATERIAL_MICRO=/*glsl*/`{
 vec2 sp=vMicroP.xy*uSurfaceScale.x;
 vec2 dx=dFdx(sp),dy=dFdy(sp);
 float visibility=1.0-smoothstep(0.125,0.25,max(length(dx),length(dy)));
 if(visibility>0.0){
  vec4 detail=textureGrad(uSurfaceMicro,sp,dx,dy);
  vec2 slope=detail.rg*2.0-1.0;
  vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
  vec3 xp=cross(py,normal),yp=cross(normal,px);
  vec3 tu=xp*dx.x+yp*dy.x,tv=xp*dx.y+yp*dy.y;
  float metric=max(dot(tu,tu),dot(tv,tv));
  if(metric>1e-20)normal=normalize(normal+(tu*slope.x+tv*slope.y)*inversesqrt(metric)*uSurfaceScale.y*visibility);
  roughnessFactor=clamp(roughnessFactor+(detail.b-uSurfaceRoughnessMean)*uSurfaceScale.z*visibility,0.045,1.0);
  surfaceMicroAO=mix(1.0,detail.a,uSurfaceScale.w*visibility);
 }
}`;
function materialDistanceFinish(material){
 if(!material.userData.surfaceDetail)return;
 const compile=material.onBeforeCompile,key=material.customProgramCacheKey;
 material.onBeforeCompile=function(shader,renderer){compile.call(this,shader,renderer);shader.vertexShader=shader.vertexShader.replace('vMicroP = mp * ms;','vMicroP = vec3(uv.x * 0.040, uv.y * 0.0768, 0.0);');shader.fragmentShader=shader.fragmentShader.replace(MICRO_APPLY,MATERIAL_MICRO);};
 material.customProgramCacheKey=function(){return key.call(this)+'|conservedWebbing1';};
 material.userData.surfaceDetail.coordinateFrame='conserved material metres from fixed end; one packed UV lookup';
}

/** Separate service-fixture presentation, NOT installed behind the existing
 * bolted seat clamps. One continuous40x1.2mm strip, real bored roller/supports
 * and rail sleeves. No hands, automatic retraction, friction or load solver.
 * Only the strip buffers and a rigid carriage change; idle updates do no work. */
export function createPilotWebbingReserveView(model,{ctx={},metal=null,webbing=null,batch=true}={}){
 if(!(model instanceof WebbingReserve))throw new TypeError('A conserved webbing reserve is required');
 if(model.spec.minimumCarriageM<model.spec.radiusM+.025)throw new RangeError('This fixture requires the complete roller to clear its fixed inlet/guide throughout the stroke');
 const d=model.spec,owned=[],geometries=new Set(),group=new T.Group(),partRoot=new T.Group(),fixed=new T.Group(),carriage=new T.Group(),parts=[];group.name='ManualWebbingReserveFixture';partRoot.add(fixed,carriage);
 if(!metal){metal=manufacturedSurface(ctx,'Reserve fixture metal',{family:'metal',color:0x87979c,roughness:.46});owned.push(metal);}if(!webbing){webbing=manufacturedSurface(ctx,'Conserved40mm webbing stock',{family:'webbing',color:0x385664,roughness:.95});materialDistanceFinish(webbing);owned.push(webbing);}
 const add=(root,name,g,position=V(),order=0)=>{geometries.add(g);g.translate(position.x,position.y,position.z);const m=new T.Mesh(g,metal);m.name=name;m.renderOrder=order;root.add(m);parts.push({name,mesh:m,moving:root===carriage});return m;},box=(root,name,x,y,z,w,h,l,order=0)=>add(root,name,new T.BoxGeometry(w,h,l),V(x,y,z),order);
 const r=d.radiusM,cmax=d.maximumCarriageM,railStart=d.minimumCarriageM-.020,railEnd=cmax+.020,bedEnd=cmax+.032;
 box(fixed,'closed-bed',(bedEnd-.025)/2,-r-.063,0,bedEnd+.025,.006,.096);
 for(const sign of [-1,1]){
  box(fixed,`guide-rail:${sign}`,(railStart+railEnd)/2,-r-.040,sign*.034,railEnd-railStart,.008,.008);
  for(const x of [railStart+.004,railEnd-.004])box(fixed,`rail-foot:${sign}:${x}`,x,-r-.052,sign*.034,.008,.016,.008);
  box(fixed,`inlet-post:${sign}`,.010,(-r-.060-.0046)/2,sign*.030,.012,r+.0554,.008);
  // Sleeves have actual square through-bores with0.5mm radial rail clearance.
  const sleeve=plate(rectangle(-.008,.008,-.008,.008),[rectangle(-.0045,.0045,-.0045,.0045)],.016);sleeve.applyMatrix4(new T.Matrix4().makeBasis(V(0,1,0),V(0,0,1),V(1,0,0)));add(carriage,`bored-rail-sleeve:${sign}`,sleeve,V(0,-r-.040,sign*.034));
  const arm=plate(rectangle(-.009,.009,-.032,.009),[circle(.0033,64)],.004);add(carriage,`bored-bearing-arm:${sign}`,arm,V(0,-r,sign*.034));
 }
 // Captured inlet vice and lower pass-through guide. Only the first clamps;
 // the lower bars retain1mm clearance, so they never fabricate a cloth brake.
 for(const sign of [-1,1]){
  box(fixed,`inlet-jaw:${sign}`,.010,sign*(thickness/2+.002),0,.020,.004,.070,1);
  box(fixed,`outlet-guide:${sign}`,.010,-2*r+sign*(thickness/2+.003),0,.020,.004,.052,1);
  box(fixed,`inlet-cheek:${sign}`,.010,0,sign*.030,.020,thickness,.010,1);
 }
 const roller=plate(circle(r-thickness/2,2*d.segments),[circle(.0033,64)],.044);add(carriage,'bored-roller',roller,V(0,-r,0),1);
 const Cylinder=T.ExactCylinderGeometry||T.CylinderGeometry,axle=new Cylinder(.003,.003,.080,64);axle.rotateX(Math.PI/2);add(carriage,'roller-axle',axle,V(0,-r,0));
 // The service fixture has exposed axle ends; no invented strength-qualified
 // retainers or brake hardware. Brake is an explicit model interlock only.
 // Preserve ownership at exact opaque contact edges in both representations.
 // Bed/rail ->foot/post ->jaw/arm ->cheek are distinct touching layers. Merging
 // all metal into one draw changed a few MSAA pixels through depth-tie sorting.
 for(const p of parts)p.mesh.renderOrder=/inlet-cheek/.test(p.name)?3:/inlet-jaw|outlet-guide|bearing-arm|roller-axle/.test(p.name)?2:/rail-foot|inlet-post|rail-sleeve|bored-roller/.test(p.name)?1:0;
 const movingDraw=new T.Group();if(batch){
  for(const [root,destination]of [[fixed,group],[carriage,movingDraw]])for(const order of [0,1,2,3]){const selected=parts.filter(p=>p.mesh.parent===root&&p.mesh.renderOrder===order);if(!selected.length)continue;const clones=selected.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),g=mergeGeometries(clones,false);let start=0;g.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.add(g);const m=new T.Mesh(g,metal);m.renderOrder=order;destination.add(m);}group.add(movingDraw);
 }else group.add(partRoot);
 const rings=d.segments+4,section=new Float64Array(rings*12),stations=new Float64Array(rings),vertices=(rings-1)*24+12,positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uvs=new Float32Array(vertices*2),tapeGeometry=new T.BufferGeometry();tapeGeometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));tapeGeometry.setAttribute('normal',new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage));tapeGeometry.setAttribute('uv',new T.BufferAttribute(uvs,2).setUsage(T.DynamicDrawUsage));geometries.add(tapeGeometry);const tape=new T.Mesh(tapeGeometry,webbing);tape.name='one-continuous-stock';tape.renderOrder=4;group.add(tape);
 // A permanent conservative box covers the entire finite stroke. No per-frame
 // bounding-sphere scan or geometry/array allocation is needed while adjusting.
 tapeGeometry.boundingBox=new T.Box3(V(-d.maxIssuedM-thickness,-2*r-thickness,-width/2),V(cmax+r+thickness,thickness,width/2));tapeGeometry.boundingSphere=new T.Sphere();tapeGeometry.boundingBox.getBoundingSphere(tapeGeometry.boundingSphere);
 let previous=NaN,updates=0,disposed=false,cursor=0;
 const sectionAt=(i,x,y,tx,ty,s)=>{stations[i]=s;for(let j=0;j<4;j++){const w=j===0||j===3?-1:1,h=j<2?-1:1,k=i*12+j*3;section[k]=x+ty*h*thickness/2;section[k+1]=y-tx*h*thickness/2;section[k+2]=w*width/2;}};
 const triangle=(a,b,c)=>{const ai=a*3,bi=b*3,ci=c*3,abx=section[bi]-section[ai],aby=section[bi+1]-section[ai+1],abz=section[bi+2]-section[ai+2],acx=section[ci]-section[ai],acy=section[ci+1]-section[ai+1],acz=section[ci+2]-section[ai+2],nx=aby*acz-abz*acy,ny=abz*acx-abx*acz,nz=abx*acy-aby*acx,length=Math.hypot(nx,ny,nz);for(let j=0;j<3;j++){const n=j===0?a:j===1?b:c,k=n*3,p=cursor*3,u=cursor*2;positions[p]=section[k];positions[p+1]=section[k+1];positions[p+2]=section[k+2];normals[p]=nx/length;normals[p+1]=ny/length;normals[p+2]=nz/length;uvs[u]=n%4===0||n%4===3?0:1;uvs[u+1]=stations[Math.floor(n/4)]/.0768;cursor++;}};
 function update(){
  if(disposed||model.issuedM===previous)return false;previous=model.issuedM;const c=model.carriageM;sectionAt(0,0,0,1,0,0);sectionAt(1,c,0,1,0,c);for(let i=1;i<=d.segments;i++){const a=i*Math.PI/d.segments;sectionAt(i+1,c+r*Math.sin(a),-r+r*Math.cos(a),Math.cos(a),-Math.sin(a),c+d.bendM*i/d.segments);}sectionAt(rings-2,0,-2*r,-1,0,2*c+d.bendM);sectionAt(rings-1,-model.issuedM,-2*r,-1,0,d.stockM);cursor=0;
  for(let i=0;i<rings-1;i++)for(let j=0;j<4;j++){const k=(j+1)%4,a=i*4+j,b=(i+1)*4+j,f=(i+1)*4+k,e=i*4+k;if(j<2){triangle(a,f,b);triangle(a,e,f);}else{triangle(a,e,b);triangle(e,f,b);}}triangle(0,2,1);triangle(0,3,2);const last=(rings-1)*4;triangle(last,last+1,last+2);triangle(last,last+2,last+3);
  tapeGeometry.attributes.position.needsUpdate=tapeGeometry.attributes.normal.needsUpdate=tapeGeometry.attributes.uv.needsUpdate=true;carriage.position.x=c;movingDraw.position.x=c;updates++;return true;
 }
 update();return{group,partRoot,parts,carriage,tape,sections:section,stations,widthM:width,thicknessM:thickness,model,get updates(){return updates;},update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();geometries.forEach(g=>g.dispose());owned.forEach(m=>m.dispose());}};
}
