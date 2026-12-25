import {Group,Mesh,MeshStandardMaterial,BufferGeometry,Float32BufferAttribute,Vector2,Vector3,Quaternion,ShapeUtils} from 'three';
import * as T from 'three';
import {hatchEar,hatchEdgeX} from '../station/interior/RoundHatchSupport.js';
import {PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
import {PILOT_CABIN_DIMENSIONS as C} from './PilotCabinLayout.js';
const CylinderGeometry=T.ExactCylinderGeometry||T.CylinderGeometry,LatheGeometry=T.ExactLatheGeometry||T.LatheGeometry;

// A welded reinforcing collar on the actual faceted neck supports two clevises.
// All sizes are authored fixture choices; loads, fatigue, fasteners and mass are
// not qualified. Filled tiny bores in crew colliders are not a pin-contact solver.
const N=C.facets,STEP=2*Math.PI/N,COS=Math.cos(Math.PI/N);
const INNER=C.neckRadius+.028,OUTER=INNER+.006,ZF=-4.13,ZB=-4.03,BORE=.0063;
const V=(x,y,z)=>new Vector3(x,y,z);
function surfaceX(y){
  let x=Infinity;for(let i=0;i<N;i++){const a=i*STEP,c=Math.cos(a);if(c>1e-9)x=Math.min(x,(OUTER-Math.sin(a)*y)/c);}return x;
}
const profile=y=>[[surfaceX(y),ZB],[H.hingeXM+.035,ZB],[H.hingeXM+.035,H.pivotZM-.035],[H.hingeXM-.035,H.pivotZM-.035],[surfaceX(y),ZF]];
function cheekGeometry(centerY){
  const ys=[centerY-.006,centerY+.006],r=OUTER/COS;
  for(let i=0;i<N;i++){const y=r*Math.sin((i+.5)*STEP);if(y>ys[0]+1e-9&&y<ys[1]-1e-9&&!ys.some(v=>Math.abs(v-y)<1e-9))ys.push(y);}ys.sort((a,b)=>a-b);
  const hole=Array.from({length:64},(_,i)=>[H.hingeXM+BORE*Math.cos(i*2*Math.PI/64),H.pivotZM+BORE*Math.sin(i*2*Math.PI/64)]),positions=[];
  const point=(p,y)=>V(p[0],y,p[1]);
  function triangle(a,b,c,hint){if(new Vector3().subVectors(b,a).cross(new Vector3().subVectors(c,a)).dot(hint)<0)[b,c]=[c,b];positions.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);}
  function join(lower,upper,y0,y1){for(let i=0;i<lower.length;i++){const j=(i+1)%lower.length,dx=(upper[j][0]+lower[j][0]-upper[i][0]-lower[i][0])/2,dz=(upper[j][1]+lower[j][1]-upper[i][1]-lower[i][1])/2,hint=V(-dz,0,dx);triangle(point(lower[i],y0),point(upper[i],y1),point(upper[j],y1),hint);triangle(point(lower[i],y0),point(upper[j],y1),point(lower[j],y0),hint);}}
  for(let i=1;i<ys.length;i++){join(profile(ys[i-1]),profile(ys[i]),ys[i-1],ys[i]);join(hole,hole,ys[i-1],ys[i]);}
  for(const [y,sign]of [[ys[0],-1],[ys.at(-1),1]]){
    const outer=profile(y),all=outer.concat(hole),faces=ShapeUtils.triangulateShape(outer.map(p=>new Vector2(...p)),[hole.map(p=>new Vector2(...p))]);
    for(const [a,b,c]of faces)triangle(point(all[a],y),point(all[b],y),point(all[c],y),V(0,sign,0));
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.computeVertexNormals();g.userData.rootY=ys;return g;
}
function cheekCollider(centerY,ys){
  // The conservative root extends only into the collar, not the accessible bore.
  const minX=Math.min(...ys.map(surfaceX)),points=profile(centerY);points[0][0]=points[4][0]=minX;
  const xy=new Float64Array(points.flat()),planes=new Float64Array(points.length*3);
  for(let i=0;i<points.length;i++){const j=(i+1)%points.length,dx=points[j][0]-points[i][0],dy=points[j][1]-points[i][1],len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len;planes[3*i]=nx;planes[3*i+1]=ny;planes[3*i+2]=nx*points[i][0]+ny*points[i][1];}
  return {type:'prism',name:'pilot-hatch-fixed-clevis',center:V(0,centerY,0),quaternion:new Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2),shape:{points:xy,planes,halfDepth:.006}};
}
function ringGeometry(inner,outer,height){const p=[[inner,-height/2],[outer,-height/2],[outer,height/2],[inner,height/2],[inner,-height/2]].map(p=>new Vector2(...p));return new LatheGeometry(p,64);}

/** One full-depth radial vent sector connects the pin clearance to the passage.
 * Without it, coincident ideal washer/head faces trap an unmodelled annular gas
 * pocket. This authored slotted thrust washer is not a strength qualification.
 * Its conservative crew envelope remains unchanged. */
export function pilotVentedWasherGeometry(){
  const positions=[],vertices=[],ri=BORE,ro=.019,h=.009,n=64;
  for(let i=1;i<=n;i++){const a=i*2*Math.PI/n;for(const [r,y]of[[ri,-h/2],[ro,-h/2],[ro,h/2],[ri,h/2]])vertices.push(V(r*Math.sin(a),y,r*Math.cos(a)));}
  const tri=(a,b,c)=>{for(const i of[a,c,b])positions.push(...vertices[i].toArray());};
  for(let i=0;i<n-1;i++)for(let j=0;j<4;j++){const k=(j+1)%4,a=4*i+j,b=4*i+k,c=4*(i+1)+k,d=4*(i+1)+j;tri(a,b,c);tri(a,c,d);}
  tri(0,2,1);tri(0,3,2);const e=4*(n-1);tri(e,e+1,e+2);tri(e,e+2,e+3);
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.computeVertexNormals();g.userData.pilotVent={axis:'Y',firstAngleRad:0,lastAngleRad:2*Math.PI/n,innerRadiusM:ri,outerRadiusM:ro,depthM:h};return g;
}

/** Owns all meshes/materials. The owner explicitly registers localMovingParts
 * once with the closed mechanism; recreating the view never duplicates physics.
 * fixedColliders and model.colliders stay in body metres; App must transform them
 * with the vehicle when binding actual world collisions. */
export function createPilotHatchHinge(model){
  if(!model?.rotation?.isQuaternion||!model?.pivot?.isVector3)throw new RangeError('A pilot hatch mechanism is required');
  const group=new Group(),moving=new Group(),fixed=new Group();group.name='PilotHatchHinge';moving.name='PilotHatchMovingEars';moving.position.copy(model.pivot);group.add(fixed,moving);
  const material=new MeshStandardMaterial({color:0x899597,roughness:.48,metalness:.45}),geometries=[],fixedColliders=[],localMoving=[];const bores=[],roots=[];
  const add=(parent,name,g,position=null)=>{const m=new Mesh(g,material);m.name=name;if(position)m.position.copy(position);parent.add(m);geometries.push(g);return m;};
  const band=ringGeometry(INNER/COS,OUTER/COS,ZB-ZF);band.rotateX(Math.PI/2);band.rotateZ(Math.PI/N);add(fixed,'faceted-neck-reinforcing-collar',band,V(0,0,(ZF+ZB)/2));
  for(let i=0;i<N;i++){
    const a=i*STEP;fixedColliders.push({type:'box',name:'pilot-hatch-collar-facet',center:V((INNER+OUTER)/2*Math.cos(a),(INNER+OUTER)/2*Math.sin(a),(ZF+ZB)/2),halfSize:V((OUTER-INNER)/2,OUTER*Math.tan(Math.PI/N),(ZB-ZF)/2),quaternion:new Quaternion().setFromAxisAngle(V(0,0,1),a)});
  }
  for(const cy of [-.25,.25]){
    const ear=hatchEar(H.radiusM,H.hingeXM,64,cy);add(moving,`bored-moving-ear:${cy}`,ear);bores.push({part:`bored-moving-ear:${cy}`,center:V(H.hingeXM,cy,H.pivotZM),halfWidth:.032,radius:BORE,moving:true});
    const ys=ear.userData.hatchEar.stations,minX=Math.min(...ys.map(y=>hatchEdgeX(y,H.radiusM,64)-H.hingeXM)),joinX=-Math.sqrt(.022**2-.010**2);
    localMoving.push({type:'box',name:`moving-ear-root:${cy}`,center:V((minX+joinX)/2,cy,0),halfSize:V((joinX-minX)/2,.032,.010)},{type:'cyl',name:`moving-ear-boss:${cy}`,a:V(0,cy-.032,0),b:V(0,cy+.032,0),r:.022});
    roots.push({part:`bored-moving-ear:${cy}`,ys:ys.slice()});
    for(const side of [-1,1]){
      const y=cy+side*.047,g=cheekGeometry(y);add(fixed,`bored-fixed-cheek:${cy}:${side}`,g);fixedColliders.push(cheekCollider(y,g.userData.rootY));bores.push({part:`bored-fixed-cheek:${cy}:${side}`,center:V(H.hingeXM,y,H.pivotZM),halfWidth:.006,radius:BORE,moving:false});roots.push({part:`bored-fixed-cheek:${cy}:${side}`,ys:g.userData.rootY.slice()});
      add(fixed,`thrust-washer:${cy}:${side}`,pilotVentedWasherGeometry(),V(H.hingeXM,cy+side*.0365,H.pivotZM));
      add(fixed,`pin-spacer:${cy}:${side}`,ringGeometry(BORE,.009,.008),V(H.hingeXM,cy+side*.057,H.pivotZM));
      add(fixed,`pin-head:${cy}:${side}`,new CylinderGeometry(.010,.010,.008,32),V(H.hingeXM,cy+side*.065,H.pivotZM));
      fixedColliders.push({type:'cyl',name:'pilot-hatch-washer-envelope',a:V(H.hingeXM,cy+side*.032,H.pivotZM),b:V(H.hingeXM,cy+side*.041,H.pivotZM),r:.019},{type:'cyl',name:'pilot-hatch-spacer-envelope',a:V(H.hingeXM,cy+side*.053,H.pivotZM),b:V(H.hingeXM,cy+side*.061,H.pivotZM),r:.009},{type:'cyl',name:'pilot-hatch-pin-head',a:V(H.hingeXM,cy+side*.061,H.pivotZM),b:V(H.hingeXM,cy+side*.069,H.pivotZM),r:.010});
    }
    add(fixed,`captured-pin:${cy}`,new CylinderGeometry(.006,.006,.122,64),V(H.hingeXM,cy,H.pivotZM));fixedColliders.push({type:'cyl',name:'pilot-hatch-pin',a:V(H.hingeXM,cy-.061,H.pivotZM),b:V(H.hingeXM,cy+.061,H.pivotZM),r:.006});
  }
  const update=()=>{moving.quaternion.copy(model.rotation);moving.updateMatrix();};update();let disposed=false;
  return {group,fixed,moving,fixedColliders,localMovingParts:localMoving,bores,roots,update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();geometries.forEach(g=>g.dispose());material.dispose();}};
}
