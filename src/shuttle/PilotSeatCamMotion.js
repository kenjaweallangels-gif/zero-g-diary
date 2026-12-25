import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {cloneMaterial} from '../core/Materials.js';
import {MICRO_POSITION} from '../core/SurfaceMicroDetail.js';
import {PilotWebbingClamp,createPilotWebbingClamp,WEBBING_CLAMP as D} from './PilotWebbingClamp.js';

/** The alternate seat's actual ten pin/cam drives. No stock or buckle driver is
 * exposed: releasing a clamp alone cannot grant a fictitious cloth/crew state. */
export class PilotSeatCamMotion{
 #cams;#indices;#seats;#mounts;#revision=0;
 constructor(mounts){
  if(!mounts?.closedSnapshotOnly||mounts.anchors?.length!==10||new Set(mounts.anchors.map(a=>a.id)).size!==10||mounts.anchors.some(a=>typeof a.id!=='string'||!a.id||typeof a.seat!=='string'||!a.seat||!Number.isInteger(a.index)||a.index<0||a.index>4))throw new TypeError('Ten distinct alternate seat cams are required');
  const seats=new Set(mounts.anchors.map(a=>a.seat));if(seats.size!==2||[...seats].some(s=>new Set(mounts.anchors.filter(a=>a.seat===s).map(a=>a.index)).size!==5))throw new RangeError('Each of the two seats requires five distinct cam indices');
  this.#mounts=mounts;this.#cams=mounts.anchors.map(()=>new PilotWebbingClamp());this.#indices=new Map(mounts.anchors.map((a,i)=>[a.id,i]));this.#seats=mounts.anchors.map(a=>a.seat);
 }
 #index(id){const i=this.#indices.get(id);if(i===undefined)throw new RangeError('Unknown seat cam');return i;}
 get revision(){return this.#revision;}
 requestOpen(id){const changed=this.#cams[this.#index(id)].requestOpen();if(changed)this.#revision++;return changed;}
 requestClose(id){const changed=this.#cams[this.#index(id)].requestClose();if(changed)this.#revision++;return changed;}
 matches(mounts){return this.#mounts===mounts;}
 read(id,out){if(!out||typeof out!=='object')throw new TypeError('A retained output record is required');const m=this.#cams[this.#index(id)];out.angleRad=m.angleRad;out.pinM=m.pinM;out.liftM=m.liftM;out.phase=m.phase;out.captured=m.captured;out.open=m.open;return out;}
 captured(seat){if(!this.#seats.includes(seat))throw new RangeError('Unknown seat');for(let i=0;i<10;i++)if(this.#seats[i]===seat&&!this.#cams[i].captured)return false;return true;}
 step(dt){if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Seat cams need a finite interval within one second');let changed=false;for(let i=0;i<10;i++){const m=this.#cams[i];if(m.captured||m.open)continue;const angle=m.angleRad,pin=m.pinM;m.step(dt);if(angle!==m.angleRad||pin!==m.pinM)changed=true;}if(changed)this.#revision++;}
}

// Keep a rigid part's physical finish attached to its own metre coordinates.
// Instance transforms rotate slope/brush axes, not the sampled texture position.
// The view supports rigid unit transforms only; scale/shear is not a cloth model.
function rigidFinish(source){
 const m=cloneMaterial(source),previous=m.onBeforeCompile,key=m.customProgramCacheKey;
 m.onBeforeCompile=function(sh,renderer){previous.call(this,sh,renderer);if(!this.userData.surfaceDetail)return;
  if(!sh.vertexShader.includes(MICRO_POSITION))throw new Error('Rigid cam finish needs the metre-detail contract');
  sh.vertexShader=sh.vertexShader.replace(MICRO_POSITION,`{
   vMicroP=transformed;vMicroN=normalize(objectNormal);
   mat3 axes=mat3(modelViewMatrix);
   #ifdef USE_INSTANCING
    axes=axes*mat3(instanceMatrix);
   #endif
   vMicroAx=normalize(axes[0]);vMicroAy=normalize(axes[1]);vMicroAz=normalize(axes[2]);
  }`);
 };
 m.customProgramCacheKey=function(){return key.call(this)+'|rigidCamMetres1';};
 if(m.userData.surfaceDetail)m.userData.surfaceDetail={...m.userData.surfaceDetail,coordinateFrame:'rigid cam part local metres; instance axes rotate slopes/brush only'};
 return m;
}
// Reuse the same manufactured rigid-local projection for other moving seat
// parts. The historical cache key remains stable for existing cam programs.
export {rigidFinish as cloneRigidSeatPartFinish};

/** Nine submitted hardware batches: three fixed contact layers plus six rigid
 * root/layer instance sets. Source parts stay available for independent geometry
 * QA. Individual one-instance moving controls use the same material coordinates
 * and Float32 transforms as the merged instance sets for pixel comparisons.
 * Caller owns mounts/material/layout. No App installation or crew-force claim. */
export function createPilotSeatCamMotionView(motion,mounts,{batch=true}={}){
 if(!(motion instanceof PilotSeatCamMotion)||!motion.matches(mounts)||!mounts?.material||mounts.anchors?.length!==10)throw new TypeError('Seat cam motion and its actual mount fixture are required');
 const state={};for(const a of mounts.anchors)motion.read(a.id,state);
 const group=new T.Group(),partRoot=new T.Group(),controlRoot=new T.Group(),parts=[],geometries=new Set(),instanceMaterial=rigidFinish(mounts.material),plainMaterial=rigidFinish(mounts.material),canonical=createPilotWebbingClamp(new PilotWebbingClamp(),{metal:plainMaterial,batch:false}),rootNames=['jaw','rotor','pin'],sets=[],rows=[],fixed=[];
 group.name='OperableSeatCams';partRoot.name='OperableSeatCamSources';controlRoot.name='IndividualSeatCamDraws';
 // Front lips meet the edge web. Give that contact a stable order in both the
 // merged and individual controls instead of relying on object-depth sorting.
 for(const p of mounts.parts){const c=p.role.startsWith('cam:')?canonical.parts.find(c=>'cam:'+c.name===p.role):null;if(c&&c.root!=='fixed')continue;const mesh=new T.Mesh(p.mesh.geometry,mounts.material);mesh.name=p.name;mesh.renderOrder=p.role.endsWith('-lip')?1:p.mesh.renderOrder;partRoot.add(mesh);parts.push({...p,mesh,root:'fixed'});fixed.push(mesh);const control=mesh.clone();controlRoot.add(control);}
 for(let order=0;order<=2;order++){const selected=fixed.filter(m=>m.renderOrder===order),clones=selected.map(m=>m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()),g=mergeGeometries(clones,false);let start=0;g.userData.sourceParts=selected.map((m,i)=>{const row={name:m.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.add(g);const mesh=new T.Mesh(g,mounts.material);mesh.name='fixed-cams:'+order;mesh.renderOrder=order;group.add(mesh);}
 for(const root of rootNames)for(let order=3;order<=6;order++){const selected=canonical.parts.filter(p=>p.root===root&&p.mesh.renderOrder===order);if(!selected.length)continue;const clones=selected.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),g=mergeGeometries(clones,false);clones.forEach(g=>g.dispose());geometries.add(g);const mesh=new T.InstancedMesh(g,instanceMaterial,10);mesh.name=root+':'+order;mesh.renderOrder=order;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;group.add(mesh);sets.push({root,mesh});}
 for(let i=0;i<10;i++){
  const a=mounts.anchors[i],roots={},controls={};for(const root of rootNames){const node=new T.Group();node.matrixAutoUpdate=false;partRoot.add(node);roots[root]=node;controls[root]=[];}
  for(const p of canonical.parts){if(p.root==='fixed')continue;const mesh=new T.Mesh(p.mesh.geometry,plainMaterial);mesh.name=a.id+':cam:'+p.name;mesh.renderOrder=p.mesh.renderOrder;roots[p.root].add(mesh);parts.push({name:mesh.name,mesh,anchor:a.id,role:'cam:'+p.name,root:p.root});const control=new T.InstancedMesh(p.mesh.geometry,instanceMaterial,1);control.name=mesh.name;control.renderOrder=mesh.renderOrder;control.frustumCulled=false;controlRoot.add(control);controls[p.root].push(control);}
  rows.push({anchor:a,roots,controls,state:{},angle:NaN,pin:NaN});
 }
 const position=new T.Vector3(),rotation=new T.Quaternion(),unit=new T.Vector3(1,1,1),z=new T.Vector3(0,0,1),pose=new T.Matrix4(),world=new T.Matrix4();let disposed=false,updates=0,revision=-1;
 function update(){if(disposed||revision===motion.revision)return false;revision=motion.revision;let changed=false;for(let i=0;i<10;i++){const r=rows[i],s=motion.read(r.anchor.id,r.state);if(s.angleRad===r.angle&&s.pinM===r.pin)continue;r.angle=s.angleRad;r.pin=s.pinM;changed=true;
   for(const root of rootNames){rotation.identity();if(root==='jaw')position.set(0,s.liftM,0);else if(root==='rotor'){position.set(0,D.shaftY,0);rotation.setFromAxisAngle(z,-s.angleRad);}else position.set(D.pinX,D.shaftY,s.pinM);
    pose.compose(position,rotation,unit);world.multiplyMatrices(r.anchor.camMatrix,pose);r.roots[root].matrix.copy(world);r.roots[root].matrixWorldNeedsUpdate=true;
    for(const set of sets)if(set.root===root){set.mesh.setMatrixAt(i,world);set.mesh.instanceMatrix.needsUpdate=true;}
    for(const control of r.controls[root]){control.setMatrixAt(0,world);control.instanceMatrix.needsUpdate=true;}
   }
  }if(changed)updates++;return changed;
 }
 update();if(!batch){for(const s of sets)s.mesh.visible=false;for(const m of group.children)if(m.isMesh&&!m.isInstancedMesh)m.visible=false;group.add(controlRoot);}
 return{group,partRoot,controlRoot,parts,motion,mounts,clothFlowAccepted:false,crewRetentionAccepted:false,get updates(){return updates;},update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();controlRoot.removeFromParent();geometries.forEach(g=>g.dispose());canonical.dispose();for(const s of sets)s.mesh.dispose();for(const r of rows)for(const root of rootNames)for(const c of r.controls[root])c.dispose();instanceMaterial.dispose();plainMaterial.dispose();}};
}
