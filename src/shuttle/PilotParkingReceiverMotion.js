import * as T from 'three';import {BoundedActuator} from '../observatory/BoundedActuator.js';import {cloneRigidSeatPartFinish} from './PilotSeatCamMotion.js';
const activeFixtures=new WeakSet();
export const PILOT_PARKING_PIN=Object.freeze({strokeM:.009,speedMps:.006,accelerationMps2:.030,pinBackM:-.006,tabFrontM:.008,stopUndersideM:.017});

/** Prescribed manual pin travel on the STATIC parked-tongue fixture only.
 * Nine millimetres clears the2mm tongue by2mm while the stem still spans the
 * entire2mm head guide. Actual stop lands retain the pull tab. No hand/force,
 * moving-tongue, clothing permission or crew-capture claim follows from this. */
export class PilotParkingReceiverMotion{
 #layout;#pins;#revision=0;
 constructor(layout){if(!layout?.staticParkedPoseOnly||layout.plans?.length!==5||layout.plans.some((p,i)=>p.index!==i))throw new TypeError('Five actual static parked tongues are required');this.#layout=layout;this.#pins=layout.plans.map(()=>new BoundedActuator(0,0,PILOT_PARKING_PIN.strokeM,PILOT_PARKING_PIN.speedMps,PILOT_PARKING_PIN.accelerationMps2));}
 #pin(index){if(!Number.isInteger(index)||index<0||index>=5)throw new RangeError('Unknown parked receiver');return this.#pins[index];}
 matches(layout){return this.#layout===layout;}
 get revision(){return this.#revision;}
 #command(index,open){const p=this.#pin(index),goal=open?PILOT_PARKING_PIN.strokeM:0;if(p.target===goal)return false;p.command(goal);this.#revision++;return true;}
 requestOpen(index){return this.#command(index,true);}
 requestClose(index){return this.#command(index,false);}
 read(index,out){if(!out||typeof out!=='object')throw new TypeError('A retained output record is required');const p=this.#pin(index);out.pinM=p.position;out.velocityMps=p.velocity;out.open=p.target===PILOT_PARKING_PIN.strokeM&&p.position===PILOT_PARKING_PIN.strokeM&&p.velocity===0;out.captured=p.target===0&&p.position===0&&p.velocity===0;out.phase=out.open?'open':out.captured?'captured':p.target?'withdrawing':'inserting';return out;}
 step(dt){if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Receiver pins require a finite interval within one second');let changed=false;for(const p of this.#pins){if(p.position===p.target&&p.velocity===0)continue;const x=p.position,v=p.velocity;p.step(dt);if(x!==p.position||v!==p.velocity)changed=true;}if(changed)this.#revision++;}
}

/** Adds physical9mm stop cages; updates actual borrowed source pins/tabs and
 * both their role batches and individual controls. Caller disposes this adapter
 * before its borrowed parked fixture. Disposal restores that original snapshot. */
export function createPilotParkingReceiverMotionView(motion,parked,mounts,{batch=true}={}){
 if(activeFixtures.has(parked)||!(motion instanceof PilotParkingReceiverMotion)||!motion.matches(parked?.layout)||parked.docks?.parts?.length!==38||!mounts?.material||parked.layout.plans.some(p=>!mounts.anchors.includes(p.anchor)))throw new TypeError('Matching actual parked fixture, receiver motion and seat mounts are required');
 const group=new T.Group(),partRoot=new T.Group(),controlRoot=new T.Group(),parts=[],geometries=[],instances=[],plainMaterial=cloneRigidSeatPartFinish(mounts.material),instanceMaterial=cloneRigidSeatPartFinish(mounts.material),plans=parked.layout.plans,rows=[],sets=[];group.name='RetainedParkingPinStops';const d=PILOT_PARKING_PIN;
 for(const [role,size,centre,order]of [['guide-post',[.004,.006,d.stopUndersideM+.002],[.027,-.005,(d.stopUndersideM-.002)/2],16],['travel-stop',[.007,.006,.002],[.0285,-.005,d.stopUndersideM+.001],17]]){const g=new T.BoxGeometry(...size).translate(...centre);geometries.push(g);const draw=new T.InstancedMesh(g,instanceMaterial,5);draw.name='parking-pin:'+role;draw.renderOrder=order;draw.frustumCulled=false;group.add(draw);instances.push(draw);for(const p of plans){const source=new T.Mesh(g,plainMaterial);source.name=p.anchor.id+':receiver:'+role;source.renderOrder=order;source.matrixAutoUpdate=false;source.matrix.copy(p.matrix);partRoot.add(source);parts.push({name:source.name,mesh:source,index:p.index,role});draw.setMatrixAt(p.index,p.matrix);const control=new T.InstancedMesh(g,instanceMaterial,1);control.name=source.name;control.renderOrder=order;control.frustumCulled=false;control.setMatrixAt(0,p.matrix);controlRoot.add(control);instances.push(control);}}
 for(const role of ['retention-shank','bored-pull-tab']){const draw=parked.docks.group.children.find(m=>m.isInstancedMesh&&m.name===(role==='retention-shank'?'parking-docks:pin:-0.006':'parking-docks:pull-tab'));if(!draw||draw.count!==5)throw new RangeError('The actual five canonical receiver pins/tabs are required');draw.instanceMatrix.setUsage(T.DynamicDrawUsage);sets.push(draw);}
 for(const p of plans){const sources=['retention-shank','bored-pull-tab'].map(role=>parked.docks.parts.find(x=>x.anchor===p.anchor.id&&x.role===role)?.mesh),controls=sources.map(m=>parked.docks.controlRoot.getObjectByName(m?.name));if(sources.some(m=>!m)||controls.some(m=>!m?.isInstancedMesh))throw new RangeError('Actual receiver source/control parts are missing');rows.push({plan:p,sources,controls,matrix:new T.Matrix4(),state:{},pinM:NaN});for(const c of controls)c.instanceMatrix.setUsage(T.DynamicDrawUsage);}
 activeFixtures.add(parked);let disposed=false,revision=-1,updates=0;function write(row,pinM){row.matrix.copy(row.plan.matrix);const e=row.matrix.elements;e[12]+=e[8]*pinM;e[13]+=e[9]*pinM;e[14]+=e[10]*pinM;for(let j=0;j<2;j++){row.sources[j].matrix.copy(row.matrix);row.sources[j].matrixWorldNeedsUpdate=true;row.controls[j].setMatrixAt(0,row.matrix);row.controls[j].instanceMatrix.needsUpdate=true;sets[j].setMatrixAt(row.plan.index,row.matrix);sets[j].instanceMatrix.needsUpdate=true;}}
 function update(){if(disposed||revision===motion.revision)return false;revision=motion.revision;let changed=false;for(const row of rows){motion.read(row.plan.index,row.state);if(row.state.pinM===row.pinM)continue;row.pinM=row.state.pinM;write(row,row.pinM);changed=true;}if(changed)updates++;return changed;}update();if(!batch){for(const m of group.children)m.visible=false;group.add(controlRoot);}
 return{group,partRoot,controlRoot,parts,clothFlowAccepted:false,handOperationAccepted:false,crewRetentionAccepted:false,get updates(){return updates;},update,dispose(){if(disposed)return;for(const row of rows)write(row,0);disposed=true;activeFixtures.delete(parked);group.removeFromParent();partRoot.removeFromParent();controlRoot.removeFromParent();instances.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());plainMaterial.dispose();instanceMaterial.dispose();}};
}
