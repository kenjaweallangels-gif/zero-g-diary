import * as T from 'three';
import {cloneMaterial} from '../../core/Materials.js';
import {materialEnvironmentFrame} from '../../core/MaterialEnvironmentFrame.js';

/** Fixed-pose room snapshot for a bounded reflection probe. Geometry/maps are borrowed;
 * materials, instance attributes and shadow maps are owned. The current procedural
 * environment is an explicit one-bounce seed, never the output being captured.
 * This is not converged GI, moving-object reflections, parallax correction or exterior radiance. */
export function roomReflectionSnapshot(zone,{seedEnvironment,lights=[],neighbours=[]}={}){
 if(!zone?.group||!zone.M||!seedEnvironment)throw new Error('A built room, frame and explicit seed are required');
 const scene=new T.Scene();scene.background=new T.Color(0);
 const materials=new Map(),meshes=[],ownedLights=[],sources=[],zones=[zone,...neighbours];
 zone.group.updateWorldMatrix(true,true);
 const frame=new T.Matrix4().multiplyMatrices(zone.group.matrixWorld,zone.M);
 const material=source=>{
  if(!materials.has(source)){
   const m=cloneMaterial(source);
   if(source.envMap)m.envMap=seedEnvironment;
   m.needsUpdate=true;materials.set(source,m);
  }return materials.get(source);
 };
 const addLight=source=>{
  source.updateWorldMatrix(true,false);const light=source.clone(false);
  light.position.setFromMatrixPosition(source.matrixWorld);light.quaternion.setFromRotationMatrix(source.matrixWorld);
  light.layers.enableAll();light.castShadow=light.isPointLight&&light.intensity>0;
  if(light.shadow){light.shadow.autoUpdate=false;light.shadow.needsUpdate=true;}
  scene.add(light);ownedLights.push(light);
 };
 for(const z of zones){
  z.group.updateWorldMatrix(true,true);
  z.group.traverse(source=>{
   // Zone/root visibility is camera culling; actual hidden parts inside that room remain hidden.
   for(let p=source;p&&p!==z.group;p=p.parent)if(!p.visible)return;
   if(source.isLight){addLight(source);return;}
   if(!source.isMesh||source.count===0)return;
   const M=Array.isArray(source.material)?source.material.map(material):material(source.material);
   const mesh=source.isInstancedMesh?new T.InstancedMesh(source.geometry,M,source.instanceMatrix.count):new T.Mesh(source.geometry,M);
   if(source.isInstancedMesh){mesh.instanceMatrix.copy(source.instanceMatrix);mesh.count=source.count;if(source.instanceColor)mesh.instanceColor=source.instanceColor.clone();}
   mesh.name=source.name;mesh.matrix.copy(source.matrixWorld);mesh.matrixAutoUpdate=false;mesh.layers.enableAll();
   mesh.castShadow=[].concat(M).some(m=>m.isMeshStandardMaterial&&!m.transparent);mesh.receiveShadow=true;
   scene.add(mesh);meshes.push(mesh);sources.push(source);
  });
 }
 for(const light of lights)addLight(light);
 const metadata={room:zone.id,zones:zones.map(z=>z.id),meshes:meshes.length,instances:meshes.reduce((n,m)=>n+(m.isInstancedMesh?m.count:0),0),materials:materials.size,
  pointLights:ownedLights.filter(l=>l.isPointLight&&l.intensity>0).map(l=>({position:l.position.toArray(),intensity:l.intensity,color:l.color.toArray(),distance:l.distance,decay:l.decay})),
  seedUuid:seedEnvironment.uuid,roomFrame:frame.toArray(),geometryBorrowed:true,sourcePose:'Current visible descendant transforms; room-level camera culling ignored'};
 return{scene,frame,metadata,materials,sources,dispose(){
  for(const m of materials.values())m.dispose();
  for(const mesh of meshes)if(mesh.isInstancedMesh)mesh.dispose();
  for(const light of ownedLights){light.shadow?.map?.dispose();light.shadow?.mapPass?.dispose();light.dispose?.();}
  scene.clear();
 }};
}

/** Explicit one-time capture. No application update hook or default installation. */
export class RoomReflectionProbe{
 constructor(renderer,{resolution=128,shadowSize=128}={}){
  if(!Number.isInteger(resolution)||resolution<16||resolution>512||(resolution&(resolution-1))||!Number.isInteger(shadowSize)||shadowSize<32||shadowSize>512||(shadowSize&(shadowSize-1)))throw new RangeError('Bounded power-of-two probe/shadow sizes required');
  this.renderer=renderer;this.resolution=resolution;this.shadowSize=shadowSize;this.target=null;this.cube=null;this.bindings=[];
 }
 capture(zone,options){
  if(this.target||this.cube)throw new Error('A probe is captured once; construct a new owner for another snapshot');
  const snapshot=roomReflectionSnapshot(zone,options),r=this.renderer,start=performance.now(),
   state={target:r.getRenderTarget(),face:r.getActiveCubeFace(),mip:r.getActiveMipmapLevel(),autoClear:r.autoClear,toneMapping:r.toneMapping,
    shadow:{enabled:r.shadowMap.enabled,type:r.shadowMap.type,autoUpdate:r.shadowMap.autoUpdate,needsUpdate:r.shadowMap.needsUpdate}};
  let pm;
  try{
   for(const light of snapshot.scene.children)if(light.isLight&&light.shadow){light.shadow.mapSize.setScalar(this.shadowSize);light.shadow.bias=-.0001;light.shadow.normalBias=.002;light.shadow.camera.near=.025;light.shadow.camera.far=32;}
   this.cube=new T.WebGLCubeRenderTarget(this.resolution,{type:T.HalfFloatType,generateMipmaps:false});
   const camera=new T.CubeCamera(.02,32,this.cube),position=new T.Vector3(),rotation=new T.Quaternion(),scale=new T.Vector3();snapshot.frame.decompose(position,rotation,scale);
   camera.position.copy(position);camera.quaternion.copy(rotation);camera.layers.enableAll();
   for(const child of camera.children)child.layers.enableAll();
   r.autoClear=true;r.toneMapping=T.NoToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;r.shadowMap.autoUpdate=true;r.shadowMap.needsUpdate=true;
   camera.update(r,snapshot.scene);pm=new T.PMREMGenerator(r);this.target=pm.fromCubemap(this.cube.texture);
   this.metadata={...snapshot.metadata,resolution:this.resolution,shadowSize:this.shadowSize,captureMs:performance.now()-start,framePosition:position.toArray(),frameQuaternion:rotation.toArray(),
    outputUuid:this.target.texture.uuid,feedback:false,dynamic:false,parallaxCorrected:false,exteriorIncluded:false};
   return this;
  }catch(error){this.target?.dispose();this.cube?.dispose();this.target=this.cube=null;throw error;}
  finally{pm?.dispose();snapshot.dispose();r.setRenderTarget(state.target,state.face,state.mip);r.autoClear=state.autoClear;r.toneMapping=state.toneMapping;Object.assign(r.shadowMap,state.shadow);}
 }
 get texture(){return this.target?.texture||null;}
 bindToZone(zone){
  if(!this.texture||this.metadata.room!==zone.id||this.bindings.length)throw new Error('A captured matching room with no existing bindings is required');
  const materials=new Set();zone.group.traverse(mesh=>{if(mesh.isMesh)for(const m of [].concat(mesh.material))if(m.envMap&&materialEnvironmentFrame(m)?.name===zone.id)materials.add(m);});
  for(const material of materials){this.bindings.push({material,previous:material.envMap});material.envMap=this.texture;material.needsUpdate=true;}
  return this.bindings.length;
 }
 restore(){for(const b of this.bindings){b.material.envMap=b.previous;b.material.needsUpdate=true;}this.bindings.length=0;}
 dispose(){this.restore();this.target?.dispose();this.cube?.dispose();this.target=this.cube=null;}
}
