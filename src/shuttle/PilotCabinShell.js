import {Group,Mesh,BufferGeometry,Float32BufferAttribute,MeshPhysicalMaterial,Vector3} from 'three';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';
import {PILOT_CABIN_DIMENSIONS as D} from './PilotCabinLayout.js';

// Authored pressure-shell fixture, not measured Dragon/Orion hardware or a
// structural qualification. Interior faces match the existing cabin halfspaces.
const T=.028,GLASS_FRONT=.31*T,GLASS_BACK=.71*T,SEAL_FRONT=.30*T,SEAL_BACK=.72*T;
const WINDOW_Z=[-2.45,-1.55],SEAL_INSET_M=.006;
const WINDOWS=Object.freeze([
  Object.freeze({id:'starboard',firstFacet:4,lastFacet:10}),
  Object.freeze({id:'port',firstFacet:22,lastFacet:28}),
]);
// Authored axial face gland cut into the real neck lip, not an overlaid ring.
// Parker ORD5700 informs squeeze/fill only; compound, vacuum leakage and loads
// remain unqualified. The separate seal view shares this interface exactly.
export const PILOT_HATCH_SEAL_INTERFACE=Object.freeze({meanApothemM:.664,grooveHalfWidthM:.002,grooveDepthM:.0025,cordRadiusM:.0015,sectionSegments:32});
// Positive material bands for the straight neck only. The rear plane is an
// internal partition at the outer shoulder, not a new exposed end cap. The same
// constants below author the render neck/lip; shoulder/body/windows are separate.
export const PILOT_NECK_MATERIAL=Object.freeze({facets:D.facets,phaseRad:-Math.PI/D.facets,innerApothemM:D.neckRadius,outerApothemM:D.neckRadius+T,
  bands:Object.freeze([
    Object.freeze({innerApothemM:D.neckRadius,outerApothemM:PILOT_HATCH_SEAL_INTERFACE.meanApothemM-PILOT_HATCH_SEAL_INTERFACE.grooveHalfWidthM,frontZM:D.neckFrontZ,rearZM:D.forwardZ-T}),
    Object.freeze({innerApothemM:PILOT_HATCH_SEAL_INTERFACE.meanApothemM-PILOT_HATCH_SEAL_INTERFACE.grooveHalfWidthM,outerApothemM:PILOT_HATCH_SEAL_INTERFACE.meanApothemM+PILOT_HATCH_SEAL_INTERFACE.grooveHalfWidthM,frontZM:D.neckFrontZ+PILOT_HATCH_SEAL_INTERFACE.grooveDepthM,rearZM:D.forwardZ-T}),
    Object.freeze({innerApothemM:PILOT_HATCH_SEAL_INTERFACE.meanApothemM+PILOT_HATCH_SEAL_INTERFACE.grooveHalfWidthM,outerApothemM:D.neckRadius+T,frontZM:D.neckFrontZ,rearZM:D.forwardZ-T}),
  ])});
const STEP=2*Math.PI/D.facets,COS=Math.cos(Math.PI/D.facets);
const SLOPE=(D.aftRadius-D.forwardRadius)/(D.aftZ-D.forwardZ);
const RADIAL_PER_NORMAL=Math.sqrt(1+(SLOPE*COS)**2)/COS;
const V=(x,y,z)=>new Vector3(x,y,z);
const radius=z=>D.forwardRadius+SLOPE*(z-D.forwardZ);
function at(u,z,offset=0,neck=false){
  const i=Math.floor(u),f=u-i,a=(i+.5)*STEP,b=a+STEP;
  const r=neck?(D.neckRadius+offset)/COS:radius(z)+offset*RADIAL_PER_NORMAL;
  return V(r*((1-f)*Math.cos(a)+f*Math.cos(b)),r*((1-f)*Math.sin(a)+f*Math.sin(b)),z);
}
const radial=(u,sign=1)=>V(sign*Math.cos((u+.5)*STEP),sign*Math.sin((u+.5)*STEP),-sign*SLOPE*COS);

// Split only shading vertices at hard edges. Use the original indexed
// adjacency, not a positional tolerance: the gland is only 2.5mm deep.
// Corner-angle weighting removes a quad's diagonal from its smooth normal.
function shellCreasedNormals(g){
  const p=g.attributes.position,indices=g.index.array,faces=[],adjacent=Array.from({length:p.count},()=>[]);
  const a=V(0,0,0),b=V(0,0,0),c=V(0,0,0),u=V(0,0,0),v=V(0,0,0);
  for(let i=0;i<indices.length;i+=3){
    const ids=[indices[i],indices[i+1],indices[i+2]],points=ids.map(id=>V(p.getX(id),p.getY(id),p.getZ(id)));
    a.copy(points[0]);b.copy(points[1]);c.copy(points[2]);
    const normal=u.subVectors(b,a).cross(v.subVectors(c,a)).normalize(),face=faces.length;
    faces.push(normal.clone());
    for(let k=0;k<3;k++){
      u.subVectors(points[(k+1)%3],points[k]).normalize();v.subVectors(points[(k+2)%3],points[k]).normalize();
      adjacent[ids[k]].push({face,angle:Math.acos(Math.max(-1,Math.min(1,u.dot(v))))});
    }
  }
  const positions=[],normals=[],nextIndices=[],vertices=new Map(),threshold=Math.cos(Math.PI/6);
  for(let i=0;i<indices.length;i++){
    const id=indices[i],normal=faces[Math.floor(i/3)],neighbors=adjacent[id].filter(n=>faces[n.face].dot(normal)>threshold),key=id+':'+neighbors.map(n=>n.face).join(',');
    let next=vertices.get(key);
    if(next===undefined){
      a.set(0,0,0);for(const n of neighbors)a.addScaledVector(faces[n.face],n.angle);a.normalize();
      next=positions.length/3;vertices.set(key,next);positions.push(p.getX(id),p.getY(id),p.getZ(id));normals.push(a.x,a.y,a.z);
    }
    nextIndices.push(next);
  }
  const result=new BufferGeometry();result.setAttribute('position',new Float32BufferAttribute(positions,3));result.setAttribute('normal',new Float32BufferAttribute(normals,3));result.setIndex(nextIndices);
  result.computeBoundingBox();result.computeBoundingSphere();g.dispose();return result;
}

class SolidMesh {
  constructor(){this.positions=[];this.indices=[];this.vertexMap=new Map();}
  vertex(p){
    const key=[p.x,p.y,p.z].map(x=>Math.round(x*1e11)).join(',');
    let index=this.vertexMap.get(key);
    if(index===undefined){index=this.positions.length/3;this.positions.push(p.x,p.y,p.z);this.vertexMap.set(key,index);}
    return index;
  }
  triangle(a,b,c,hint){
    const n=new Vector3().subVectors(b,a).cross(new Vector3().subVectors(c,a));
    if(n.dot(hint)<0)[b,c]=[c,b];
    this.indices.push(this.vertex(a),this.vertex(b),this.vertex(c));
  }
  quad(a,b,c,d,hint){this.triangle(a,b,c,hint);this.triangle(a,c,d,hint);}
  geometry(smooth=false){
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(this.positions,3));g.setIndex(this.indices);
    if(smooth)return shellCreasedNormals(g);
    g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
}
function pressureBody(){
  const s=new SolidMesh(),zi=[D.forwardZ,...WINDOW_Z,D.aftZ],zo=[D.forwardZ-T,...WINDOW_Z,D.aftZ+T];
  for(let i=0;i<D.facets;i++){
    const u=i-1,v=i,window=WINDOWS.some(w=>i>=w.firstFacet&&i<=w.lastFacet);
    for(let row=0;row<3;row++){
      if(window&&row===1)continue;
      s.quad(at(u,zi[row]),at(v,zi[row]),at(v,zi[row+1]),at(u,zi[row+1]),radial((u+v)/2,-1));
      s.quad(at(u,zo[row],T),at(v,zo[row],T),at(v,zo[row+1],T),at(u,zo[row+1],T),radial((u+v)/2));
    }
    // The forward shoulder connects to a real tube. The helper containment
    // cylinder extending aft into the cabin never becomes a physical wall.
    s.quad(at(u,D.forwardZ,0,true),at(v,D.forwardZ,0,true),at(v,D.forwardZ),at(u,D.forwardZ),V(0,0,1));
    s.quad(at(u,D.forwardZ-T,T,true),at(v,D.forwardZ-T,T,true),at(v,D.forwardZ-T,T),at(u,D.forwardZ-T,T),V(0,0,-1));
    s.quad(at(u,D.neckFrontZ,0,true),at(v,D.neckFrontZ,0,true),at(v,D.forwardZ,0,true),at(u,D.forwardZ,0,true),radial((u+v)/2,-1).setZ(0));
    s.quad(at(u,D.neckFrontZ,T,true),at(v,D.neckFrontZ,T,true),at(v,D.forwardZ-T,T,true),at(u,D.forwardZ-T,T,true),radial((u+v)/2).setZ(0));
    const seal=PILOT_HATCH_SEAL_INTERFACE,inner=seal.meanApothemM-seal.grooveHalfWidthM-D.neckRadius,outer=seal.meanApothemM+seal.grooveHalfWidthM-D.neckRadius;
    const lip=[[0,0],[inner,0],[inner,seal.grooveDepthM],[outer,seal.grooveDepthM],[outer,0],[T,0]];
    for(let j=1;j<lip.length;j++){
      const [r0,z0]=lip[j-1],[r1,z1]=lip[j],hint=z1>z0?radial((u+v)/2).setZ(0):z1<z0?radial((u+v)/2,-1).setZ(0):V(0,0,-1);
      s.quad(at(u,D.neckFrontZ+z0,r0,true),at(v,D.neckFrontZ+z0,r0,true),at(v,D.neckFrontZ+z1,r1,true),at(u,D.neckFrontZ+z1,r1,true),hint);
    }
    s.triangle(V(0,0,D.aftZ),at(u,D.aftZ),at(v,D.aftZ),V(0,0,-1));
    s.triangle(V(0,0,D.aftZ+T),at(u,D.aftZ+T,T),at(v,D.aftZ+T,T),V(0,0,1));
  }
  for(const w of WINDOWS){
    const start=w.firstFacet-1,end=w.lastFacet,[front,rear]=WINDOW_Z;
    for(let i=w.firstFacet;i<=w.lastFacet;i++){
      s.quad(at(i-1,front),at(i,front),at(i,front,T),at(i-1,front,T),V(0,0,1));
      s.quad(at(i-1,rear),at(i,rear),at(i,rear,T),at(i-1,rear,T),V(0,0,-1));
    }
    const tangent=u=>V(-Math.sin((u+.5)*STEP),Math.cos((u+.5)*STEP),0);
    s.quad(at(start,front),at(start,rear),at(start,rear,T),at(start,front,T),tangent(start));
    s.quad(at(end,front),at(end,rear),at(end,rear,T),at(end,front,T),tangent(end).negate());
  }
  return s.geometry(true);
}
function windowParts(w){
  const start=w.firstFacet-1,end=w.lastFacet,[front,rear]=WINDOW_Z,n=end-start;
  const midZ=(front+rear)/2,du=SEAL_INSET_M/(radius(midZ)*STEP);
  const innerU=u=>start+du+(u-start)*(n-2*du)/n;
  const innerZ=z=>z===front?front+SEAL_INSET_M:rear-SEAL_INSET_M;
  const outer=[];
  for(let i=0;i<=n;i++)outer.push([start+i,front]);
  outer.push([end,rear]);
  for(let i=n-1;i>=0;i--)outer.push([start+i,rear]);
  const inner=outer.map(([u,z])=>[innerU(u),innerZ(z)]),centre=at((start+end)/2,midZ);
  const seal=new SolidMesh(),glass=new SolidMesh();
  for(let i=0;i<outer.length;i++){
    const j=(i+1)%outer.length,a=outer[i],b=outer[j],c=inner[j],d=inner[i],u=(a[0]+b[0])/2;
    seal.quad(at(...a,SEAL_FRONT),at(...b,SEAL_FRONT),at(...c,SEAL_FRONT),at(...d,SEAL_FRONT),radial(u,-1));
    seal.quad(at(...a,SEAL_BACK),at(...b,SEAL_BACK),at(...c,SEAL_BACK),at(...d,SEAL_BACK),radial(u));
    const outside=at(u,(a[1]+b[1])/2).sub(centre),inside=centre.clone().sub(at((c[0]+d[0])/2,(c[1]+d[1])/2));
    seal.quad(at(...a,SEAL_FRONT),at(...b,SEAL_FRONT),at(...b,SEAL_BACK),at(...a,SEAL_BACK),outside);
    seal.quad(at(...d,SEAL_FRONT),at(...c,SEAL_FRONT),at(...c,SEAL_BACK),at(...d,SEAL_BACK),inside);
    glass.quad(at(...d,GLASS_FRONT),at(...c,GLASS_FRONT),at(...c,GLASS_BACK),at(...d,GLASS_BACK),inside.negate());
  }
  for(let i=0;i<n;i++){
    const u=innerU(start+i),v=innerU(start+i+1),f=front+SEAL_INSET_M,r=rear-SEAL_INSET_M;
    glass.quad(at(u,f,GLASS_FRONT),at(v,f,GLASS_FRONT),at(v,r,GLASS_FRONT),at(u,r,GLASS_FRONT),radial((u+v)/2,-1));
    glass.quad(at(u,f,GLASS_BACK),at(v,f,GLASS_BACK),at(v,r,GLASS_BACK),at(u,r,GLASS_BACK),radial((u+v)/2));
  }
  return {glass:glass.geometry(),seal:seal.geometry(),clearInsetM:SEAL_INSET_M};
}

/** Owns its five geometries/three materials. Static and unattached on creation;
 * the caller supplies body-to-world presentation and explicit disposal. It adds
 * no containment/colliders, pressure simulation, equipment, hatch or controls. */
export function createPilotCabinShell({ctx={}}={}){
  const group=new Group();group.name='AuthoredPilotCabinShell';
  // Authored coated alloy and elastomer finishes, not exposed metallic paint
  // or measured flight samples. Metric detail follows the moving shell body.
  const wall=manufacturedSurface(ctx,'pilot-shell-coating',{family:'paint',color:0xaeb6b6,roughness:.58});
  const seal=manufacturedSurface(ctx,'pilot-window-elastomer',{family:'rubber',color:0x252b2d,roughness:.86});
  // Transparent PBR proxy preserves the existing far/near scene composition.
  // Qualified refraction, coating, scratches and reference grading are pending.
  const glass=new MeshPhysicalMaterial({color:0xe2ece7,roughness:.055,metalness:0,clearcoat:1,clearcoatRoughness:.08,ior:1.46,transparent:true,opacity:.15,depthWrite:false});
  const geometries=[],materials=[wall,seal,glass];
  function add(name,geometry,material){const mesh=new Mesh(geometry,material);mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);geometries.push(geometry);return mesh;}
  add('pressure-body',pressureBody(),wall);
  for(const w of WINDOWS){const p=windowParts(w);add(`${w.id}:seal`,p.seal,seal);add(`${w.id}:glass`,p.glass,glass);}
  const manifest=Object.freeze({authored:true,facets:D.facets,normalWallThicknessM:T,glassNormalThicknessM:GLASS_BACK-GLASS_FRONT,windows:WINDOWS,windowZ:WINDOW_Z.slice(),sealInsetM:SEAL_INSET_M,physicalNeckEndZ:D.neckPhysicalEndZ,helperNeckEndZ:D.neckContainmentEndZ,hatchSealInterface:PILOT_HATCH_SEAL_INTERFACE,pressureQualified:false,playable:false});
  group.userData.pilotCabin=manifest;
  let disposed=false;
  return {group,manifest,dispose(){if(disposed)return;disposed=true;group.removeFromParent();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
