import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Z=V(0,0,1);
const D=Object.freeze({facets:64,rootZM:.756,coverFrontZM:-.572,coverBackZM:.75,coverOuterM:1.65,coverWallM:.002,deckM:.006,engineOpeningM:.35,podHalfM:.05,podHalfLengthM:.06,podBoreM:.009,supportOuterM:.025,supportInnerM:.022});
function lathe(profile){
  // Separate profile segments keep manufactured creases sharp while sharing
  // smooth radial normals within each surface. A straight cone needs two axial
  // rings, not twelve redundant subdivisions or averaged cap normals across it.
  const position=[],normal=[],index=[],n=D.facets;
  for(let j=1;j<profile.length;j++){
    const a=profile[j-1],b=profile[j],dr=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dr,dz),base=position.length/3;
    if(!(length>0))throw new Error('Degenerate propulsion profile');
    for(const p of[a,b])for(let i=0;i<=n;i++){const angle=-Math.PI/2+Math.PI/n+i*2*Math.PI/n,c=Math.cos(angle),s=Math.sin(angle);position.push(p[0]*c,p[0]*s,p[1]);normal.push(dz/length*c,dz/length*s,-dr/length);}
    for(let i=0;i<n;i++){const x=base+i,y=x+n+1;index.push(x,x+1,y+1,x,y+1,y);}
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));geometry.setIndex(index);geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
function nozzle(throat,exit,length,flange){
  const wall=throat<.02?.0025:.006,neck=length*.12,profile=[[throat,0],[flange,0],[flange,neck*.4],[throat+wall,neck*.4],[throat+wall,neck]];
  // Authored conical bell, not a measured engine or an ideal-nozzle performance
  // calculation. Wall thickness is radial; thermal/load qualification is open.
  profile.push([exit+wall,length]);
  profile.push([exit,length],[throat,neck],[throat,0]);return lathe(profile);
}
function tube(start,end,normal,endNormal=null){
  const axis=V().subVectors(end,start).normalize(),x=V().crossVectors(axis,Math.abs(axis.z)<.8?Z:V(0,1,0)).normalize(),y=V().crossVectors(axis,x),den=normal.dot(axis);
  const tipNormal=endNormal||axis,tipDen=tipNormal.dot(axis);if(!(den>.1&&tipDen>.1))throw new Error('Unsupported propulsion brace foot angle');
  const rings=[];for(const radius of[D.supportOuterM,D.supportInnerM]){const base=[],tip=[];for(let i=0;i<32;i++){const a=i*Math.PI/16,r=V().copy(x).multiplyScalar(radius*Math.cos(a)).addScaledVector(y,radius*Math.sin(a));base.push(V().copy(start).add(r).addScaledVector(axis,-normal.dot(r)/den));tip.push(V().copy(end).add(r).addScaledVector(axis,-tipNormal.dot(r)/tipDen));}rings.push([base,tip]);}
  const positions=[],tri=(a,b,c,h)=>{if(V().subVectors(b,a).cross(V().subVectors(c,a)).dot(h)<0)[b,c]=[c,b];for(const p of[a,b,c])positions.push(p.x,p.y,p.z);},quad=(a,b,c,d,h)=>{tri(a,b,c,h);tri(a,c,d,h);};
  for(let i=0;i<32;i++){const j=(i+1)%32,[outer,inner]=rings,radial=V().copy(outer[1][i]).add(outer[1][j]).multiplyScalar(.5).sub(end);quad(outer[0][i],outer[0][j],outer[1][j],outer[1][i],radial);quad(inner[0][i],inner[0][j],inner[1][j],inner[1][i],radial.clone().negate());quad(outer[0][i],outer[0][j],inner[0][j],inner[0][i],normal.clone().negate());quad(outer[1][i],outer[1][j],inner[1][j],inner[1][i],tipNormal);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();return{geometry:g,baseOuter:rings[0][0],baseInner:rings[1][0],endOuter:rings[0][1],endInner:rings[1][1]};
}

/** Static dry propulsion construction, sourced from the ACTUAL 24 force columns.
 * Five draws: instanced bells/manifolds, merged braces, service cover and main bell.
 * No second thrust/fuel owner, live geometry rebuild or decorative engine glow.
 * Feed system, valves/plumes, structural/mass/thermal loads and collision remain
 * unqualified. The cover is an unpressurised equipment cover, not a fuel tank. */
export function createPilotPropulsionView({vehicle,cabinShell,ctx={}}={}){
  const bank=vehicle?.rcs,body=cabinShell?.group?.getObjectByName('pressure-body');
  if(bank?.count!==24||!body?.isMesh||cabinShell.manifest.normalWallThicknessM!==.028||!Number.isFinite(vehicle.mainThrustN)||vehicle.mainThrustN<=0)throw new Error('Propulsion view requires the real prototype force bank and cabin shell');
  body.updateWorldMatrix(true,false);const identity=new T.Matrix4();if(body.matrixWorld.elements.some((v,i)=>!Number.isFinite(v)||Math.abs(v-identity.elements[i])>1e-9))throw new Error('Build propulsion in the untransformed body frame before mounting the ship');
  const jets=[],pods=[],byPosition=new Map(),force=V(),moment=V();
  for(let i=0;i<24;i++){
    const position=V().fromArray(bank.positions,i*3),direction=V().fromArray(bank.directions,i*3);
    if(![...position,...direction].every(Number.isFinite)||Math.abs(direction.lengthSq()-1)>1e-9)throw new Error('Invalid propulsion force column');
    force.copy(direction).multiplyScalar(bank.jetThrustN);moment.crossVectors(position,force);
    for(let k=0;k<3;k++)if(Math.abs(force.getComponent(k)-bank.columns[i*6+k])>1e-8||Math.abs(moment.getComponent(k)-bank.columns[i*6+3+k]*bank.armM)>1e-8)throw new Error('RCS position/direction disagree with physical wrench');
    const exhaust=direction.clone().negate(),root=position.clone().addScaledVector(exhaust,D.podHalfLengthM),quaternion=new T.Quaternion().setFromUnitVectors(Z,exhaust),key=position.toArray().join(',');jets.push({index:i,position,direction,exhaust,root,quaternion});
    if(!byPosition.has(key)){const pod={position:position.clone(),axis:exhaust.clone(),jets:[]};byPosition.set(key,pod);pods.push(pod);}byPosition.get(key).jets.push(i);
  }
  if(pods.length!==12||pods.some(p=>p.jets.length!==2||jets[p.jets[0]].direction.dot(jets[p.jets[1]].direction)>-.999999))throw new Error('Prototype hardware requires twelve opposed two-jet pods');
  const group=new T.Group();group.name='PilotDryPropulsion';const geometries=[],parts=[],contacts=[],loadContacts=[],ownedInstances=[],temporary=new Set();
  // Authored exposed alloy and dielectric cover paint, not measured engine
  // coatings or thermal qualification. Metre-scale detail follows body/instance
  // coordinates. Isotropic response avoids imposing the planar brush-axis
  // convention on curved bells. Construct separate variants: Three.clone omits shader hooks.
  const plain=manufacturedSurface(ctx,'pilot-propulsion-alloy',{family:'metal',color:0x7b8488,roughness:.58,anisotropy:0}),
    instanced=manufacturedSurface(ctx,'pilot-propulsion-alloy-instances',{family:'metal',color:0x7b8488,roughness:.58,anisotropy:0}),
    coverMaterial=manufacturedSurface(ctx,'pilot-service-cover-paint',{family:'paint',color:0x9fa9ab,roughness:.65});
  let disposed=false;const dispose=()=>{if(disposed)return;disposed=true;group.removeFromParent();for(const mesh of ownedInstances)mesh.dispose();for(const g of geometries)g.dispose();for(const g of temporary)g.dispose();plain.dispose();instanced.dispose();coverMaterial.dispose();};
  try{
  const add=(name,g,material=plain)=>{const mesh=new T.Mesh(g,material);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);geometries.push(g);parts.push(mesh);return mesh;};
  // One closed material shell, including the rear annular deck and real engine
  // flange opening. Its forward annulus lands on the existing aft pressure face;
  // four separate internal engine struts carry the intended load path, not this
  //2mm cover. Neither that path nor the6mm supported deck is strength-qualified.
  const cover=add('unpressurised-service-cover',lathe([[D.coverOuterM-D.coverWallM,D.coverFrontZM],[D.coverOuterM,D.coverFrontZM],[D.coverOuterM,D.coverBackZM+D.deckM],[D.engineOpeningM,D.coverBackZM+D.deckM],[D.engineOpeningM,D.coverBackZM],[D.coverOuterM-D.coverWallM,D.coverBackZM],[D.coverOuterM-D.coverWallM,D.coverFrontZM]]),coverMaterial);
  const main=add('main-engine-open-bell',nozzle(.09,.60,1.2,.35));main.position.z=D.rootZM;
  const jetGeometry=nozzle(D.podBoreM,.055,.18,.035),shape=new T.Shape([new T.Vector2(-D.podHalfM,-D.podHalfM),new T.Vector2(D.podHalfM,-D.podHalfM),new T.Vector2(D.podHalfM,D.podHalfM),new T.Vector2(-D.podHalfM,D.podHalfM)]),bore=new T.Path();bore.absarc(0,0,D.podBoreM,Math.PI/D.facets,Math.PI*2+Math.PI/D.facets,true);shape.holes.push(bore);
  const podGeometry=new T.ExtrudeGeometry(shape,{depth:D.podHalfLengthM*2,bevelEnabled:false,curveSegments:32,steps:1});podGeometry.translate(0,0,-D.podHalfLengthM);
  const bells=new T.InstancedMesh(jetGeometry,instanced,24),manifolds=new T.InstancedMesh(podGeometry,instanced,12),matrix=new T.Matrix4(),scale=V(1,1,1);bells.name='24-physical-rcs-bells';manifolds.name='12-bored-rcs-manifolds';bells.castShadow=bells.receiveShadow=manifolds.castShadow=manifolds.receiveShadow=true;group.add(bells,manifolds);ownedInstances.push(bells,manifolds);geometries.push(jetGeometry,podGeometry);
  jets.forEach(j=>bells.setMatrixAt(j.index,matrix.compose(j.root,j.quaternion,scale)));
  body.updateWorldMatrix(true,false);group.updateMatrixWorld(true);const ray=new T.Raycaster(),normalMatrix=new T.Matrix3(),braceGeometries=[];
  for(let i=0;i<pods.length;i++){
    const pod=pods[i],target=V(0,0,pod.position.z>D.coverBackZM?-.5:Math.max(-2.4,pod.position.z)),inward=V().subVectors(target,pod.position).normalize();ray.set(pod.position,inward);ray.far=pod.position.distanceTo(target);
    const hit=ray.intersectObjects([body,cover],false)[0];if(!hit)throw new Error('No real shell/deck support for RCS pod');
    const start=hit.point.clone(),normal=hit.face.normal.clone().applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld)).normalize(),outward=V().subVectors(pod.position,start).normalize();
    if(Math.abs(outward.dot(pod.axis))>1e-8)throw new Error('Unsupported non-transverse RCS bracket');
    const end=pod.position.clone().addScaledVector(outward,-D.podHalfM),x=outward.clone().negate(),y=V().crossVectors(pod.axis,x).normalize(),q=new T.Quaternion().setFromRotationMatrix(matrix.makeBasis(x,y,pod.axis));manifolds.setMatrixAt(i,matrix.compose(pod.position,q,scale));
    const brace=tube(start,end,normal);braceGeometries.push(brace.geometry);temporary.add(brace.geometry);contacts.push({pod:i,source:hit.object.name,start,normal,end,podQuaternion:q,baseOuter:brace.baseOuter,baseInner:brace.baseInner,endOuter:brace.endOuter,endInner:brace.endInner});pod.quaternion=q;
  }
  const loadBrace=(name,start,end,target,tipNormal=Z)=>{const brace=tube(start,end,Z,tipNormal);braceGeometries.push(brace.geometry);temporary.add(brace.geometry);loadContacts.push({name,start,end,target,baseOuter:brace.baseOuter,baseInner:brace.baseInner,endOuter:brace.endOuter,endInner:brace.endInner});};
  for(let i=0;i<4;i++){const angle=i*Math.PI/2,radial=V(Math.cos(angle),Math.sin(angle),0);loadBrace('engine-load:'+i,radial.clone().multiplyScalar(1.05).setZ(D.coverFrontZM),radial.clone().multiplyScalar(.24).setZ(D.rootZM),main.name);}
  for(const c of contacts)if(c.source===cover.name){
    const radial=V(c.start.x,c.start.y,0).normalize(),anchorRadius=c.normal.z>.9?1.25:c.start.z<-.1?1.45:c.start.z>.1?1.15:1.25,start=radial.clone().multiplyScalar(anchorRadius).setZ(D.coverFrontZM);
    if(c.normal.z>.9)loadBrace('rcs-deck-support:'+c.pod,start,c.start.clone().setZ(D.coverBackZM),cover.name);
    else{ray.set(V(0,0,c.start.z),radial);ray.far=D.coverOuterM+1;const hit=ray.intersectObject(cover,false)[0];if(!hit)throw new Error('Missing inner cover support face');loadBrace('rcs-side-support:'+c.pod,start,hit.point.clone(),cover.name,radial);}
  }
  const braces=mergeGeometries(braceGeometries,false);braceGeometries.forEach(g=>{g.dispose();temporary.delete(g);});add('hollow-propulsion-load-frame',braces);
  bells.instanceMatrix.needsUpdate=manifolds.instanceMatrix.needsUpdate=true;bells.computeBoundingSphere();manifolds.computeBoundingSphere();group.updateMatrixWorld(true);
  return{group,jets,pods,bells,manifolds,cover,main,parts,contacts,loadContacts,dimensions:D,draws:5,feedSystemInstalled:false,loadQualified:false,dispose};
  }catch(error){dispose();throw error;}
}
