import * as T from 'three';
import {BoundedActuator} from '../observatory/BoundedActuator.js';
import {PilotSeatCamMotion,createPilotSeatCamMotionView,cloneRigidSeatPartFinish} from './PilotSeatCamMotion.js';
import {PilotSeatFeedShape,isPilotSeatFeedProfile} from './PilotSeatFeedProfile.js';
import {createPilotStockedRestraint,createMetricPilotReturn} from './PilotStockedRestraint.js';
import {PILOT_RETURN_SECTION as R} from './PilotRestraintWebbing.js';
import {PILOT_BUCKLE as B,PilotRestraintBuckle,createPilotRestraintBuckle} from './PilotRestraintBuckle.js';
const internals=new WeakMap();
function camsOpen(d){for(let i=0;i<5;i++)if(!d.cams.read(d.spec.anchorIds[i],d.state).open)return false;return true;}

/** Prescribed manual2cm service motion beside a fixed body proxy. Own the real
 * five clamps and feed coordinate together: no caller can expose the cam drive
 * and close it through moving cloth. This does not qualify hands, friction,
 * restraint force, donning, departure or actual crew capture. */
export class PilotSeatStockFeed{
 constructor(mounts,profile,{releaseProfile=null}={}){
  if(!isPilotSeatFeedProfile(profile)||profile.motionKind!=='service'||!mounts?.anchors||profile.strips?.length!==5||!Number.isFinite(profile.travelM)||profile.travelM<=0||profile.travelM>.020||profile.strips.some((s,i)=>s.index!==i||s.anchor!==mounts.anchors.find(a=>a.seat===profile.seat&&a.index===i)))throw new TypeError('The actual fixed-stock seat profile and its mounts are required');
  if(releaseProfile&&(!isPilotSeatFeedProfile(releaseProfile)||releaseProfile.motionKind!=='tongue'||releaseProfile.fixedAwayM!==.020||profile.travelM!==.020||releaseProfile.travelM!==B.tongueReleaseM||releaseProfile.seat!==profile.seat||releaseProfile.suited!==profile.suited||releaseProfile.centre.distanceTo(profile.centre)>1e-9||releaseProfile.keyframes!==profile.keyframes||releaseProfile.routeSegments!==profile.routeSegments||releaseProfile.strips.some((s,i)=>s.anchor!==profile.strips[i].anchor||s.sectionCount!==profile.strips[i].sectionCount)))throw new RangeError('Buckle release requires the same fixed body/stock at the stopped20mm service pose');
  const spec=Object.freeze({travelM:profile.travelM,seat:profile.seat,releaseAwayM:releaseProfile?.fixedAwayM??0,anchorIds:Object.freeze(profile.strips.map(s=>s.anchor.id))});internals.set(this,{mounts,profile,releaseProfile,spec,cams:new PilotSeatCamMotion(mounts),buckle:releaseProfile?new PilotRestraintBuckle():null,drive:new BoundedActuator(0,0,profile.travelM,.008,.024),state:{}});
 }
 get offsetM(){return internals.get(this).drive.position;}
 get velocityMps(){return internals.get(this).drive.velocity;}
 get settled(){const d=internals.get(this).drive;return d.position===d.target&&d.velocity===0;}
 get clampCaptured(){const d=internals.get(this);return d.cams.captured(d.spec.seat);}
 get buckleCaptured(){return internals.get(this).buckle?.captured??true;}
 get bucklePhase(){return internals.get(this).buckle?.phase??'latched';}
 get tongueM(){return internals.get(this).buckle?.tongue.position??0;}
 get pinM(){return internals.get(this).buckle?.pin.position??0;}
 readBuckle(out){if(!out||typeof out!=='object')throw new TypeError('A retained buckle state record is required');const b=internals.get(this).buckle;out.phase=b?.phase??'latched';out.captured=b?.captured??true;out.pinM=b?.pin.position??0;out.tongueM=b?.tongue.position??0;out.pinVelocityMps=b?.pin.velocity??0;out.tongueVelocityMps=b?.tongue.velocity??0;return out;}
 get feedAllowed(){const d=internals.get(this);return this.buckleCaptured&&camsOpen(d);}
 #anchor(index){if(!Number.isInteger(index)||index<0||index>4)throw new RangeError('Only five real seat strip indices are supported');return internals.get(this).spec.anchorIds[index];}
 requestOpen(index){const id=this.#anchor(index);return this.settled&&this.buckleCaptured&&internals.get(this).cams.requestOpen(id);}
 requestClose(index){const id=this.#anchor(index);return this.settled&&this.buckleCaptured&&internals.get(this).cams.requestClose(id);}
 requestRelease(){const d=internals.get(this);if(!d.buckle||!this.settled||this.offsetM!==d.spec.releaseAwayM||!camsOpen(d))return false;return d.buckle.requestRelease();}
 requestCapture(){const d=internals.get(this);if(!d.buckle||!this.settled||!camsOpen(d))return false;return d.buckle.requestCapture();}
 readCam(id,out){return internals.get(this).cams.read(id,out);}
 commandOffset(metres){const d=internals.get(this);if(!Number.isFinite(metres)||metres<0||metres>d.spec.travelM)throw new RangeError('Feed exceeds the finite authored buckle travel');if(!this.feedAllowed)return false;d.drive.command(metres);return true;}
 step(dt){
  if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Seat feed needs a finite interval within one second');const d=internals.get(this);d.cams.step(dt);let buckleMoved=false;if(d.buckle&&d.buckle.phase!=='latched'&&d.buckle.phase!=='released'){if(!camsOpen(d)||!this.settled||this.offsetM!==d.spec.releaseAwayM)throw new Error('Buckle motion lost its finite open-cam service stage');const pin=this.pinM,tongue=this.tongueM;d.buckle.step(dt);buckleMoved=pin!==this.pinM||tongue!==this.tongueM;}if(this.settled||dt===0)return buckleMoved;if(!this.feedAllowed)throw new Error('Moving fixed-cut stock lost its open cams');const before=d.drive.position;let left=dt;while(left>0){const h=Math.min(left,1/240);left-=h;d.drive.step(h);}return before!==d.drive.position||buckleMoved;
 }
}

/** Grant presentation, not access to the private cam controller. The returned
 * diagnostic source parts contain no actuator references. Caller owns mounts. */
export function createPilotSeatStockFeedHardware(model,{batch=true}={}){
 const d=internals.get(model);if(!d)throw new TypeError('An owned seat stock/cam aggregate is required');const view=createPilotSeatCamMotionView(d.cams,d.mounts,{batch});delete view.motion;return view;
}

/** Render the same moving fixed cuts, five permanent rings and translated closed
 * buckle on the actual seat cams. This prescribed service fixture still has no
 * forces/hands/donning or App installation. Only the aggregate can move it; the
 * shape evaluator and private cam controller are not exposed through the view. */
export function createPilotSeatStockFeedView(model,{ctx={},batch=true}={}){
 const d=internals.get(model);if(!d)throw new TypeError('An owned finite seat feed is required');const {profile,mounts}=d,seat=mounts.layout.seats.find(s=>s.id===profile.seat),base=createPilotStockedRestraint({mounts,seat,suited:profile.suited,ctx,batch:false}),shape=new PilotSeatFeedShape(profile,{alternate:d.releaseProfile}),hardware=createPilotSeatStockFeedHardware(model,{batch}),group=new T.Group(),partRoot=new T.Group(),parts=[],material=base.parts[0].mesh.material;const buckleMetal=d.buckle?cloneRigidSeatPartFinish(mounts.material):null,buckle=d.buckle?createPilotRestraintBuckle(d.buckle,{metal:buckleMetal}):base.buckle;if(d.buckle){delete buckle.model;buckle.group.position.copy(profile.basePosition);buckle.group.quaternion.copy(profile.rotation);buckle.partRoot.position.copy(profile.basePosition);buckle.partRoot.quaternion.copy(profile.rotation);}group.name='SameCutSeatFeed';base.partRoot.removeFromParent();group.add(hardware.group,buckle.group);
 const returned=createMetricPilotReturn(),ringGeometries=[];for(const strip of shape.strips){const mesh=new T.Mesh(strip.geometry,material);mesh.name=strip.anchor.id+':moving-main';mesh.renderOrder=7;partRoot.add(mesh);parts.push({name:mesh.name,mesh,index:strip.index,kind:'main'});const ringGeometry=returned.geometry.clone().applyMatrix4(new T.Matrix4().makeRotationZ(B.angle0+strip.index*Math.PI*2/5)).applyQuaternion(profile.rotation);ringGeometries.push(ringGeometry);const ring=new T.Mesh(ringGeometry,material);ring.name=strip.anchor.id+':permanent-return';ring.renderOrder=7.1;partRoot.add(ring);parts.push({name:ring.name,mesh:ring,index:strip.index,kind:'return'});}returned.geometry.dispose();
 let vertices=0,indexCount=0;const ranges=[...parts.filter(p=>p.kind==='main'),...parts.filter(p=>p.kind==='return')].map(p=>{const g=p.mesh.geometry,r={part:p,start:vertices,count:g.attributes.position.count,indexStart:indexCount,direction:p.kind==='return'?new T.Vector3(Math.cos(B.angle0+p.index*Math.PI*2/5),Math.sin(B.angle0+p.index*Math.PI*2/5),0).applyQuaternion(profile.rotation):null,restPositions:p.kind==='return'?Float64Array.from(g.attributes.position.array):null};if(r.restPositions)for(let i=2;i<r.restPositions.length;i+=3)if(Math.abs(Math.abs(r.restPositions[i])-R.outerHalfDepthM)<1e-9)r.restPositions[i]=Math.sign(r.restPositions[i])*R.outerHalfDepthM;vertices+=r.count;indexCount+=g.index?.count??r.count;return r;}),positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2),indices=new (vertices>65535?Uint32Array:Uint16Array)(indexCount),geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('normal',new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('uv',new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage));geometry.setIndex(new T.BufferAttribute(indices,1));const bounds=new T.Box3();
 for(const r of ranges){const g=r.part.mesh.geometry,p=g.attributes.position,n=g.attributes.normal,t=g.attributes.uv;for(let i=0;i<r.count;i++){const j=r.start+i;positions[j*3]=p.getX(i);positions[j*3+1]=p.getY(i);positions[j*3+2]=p.getZ(i);normals[j*3]=n.getX(i);normals[j*3+1]=n.getY(i);normals[j*3+2]=n.getZ(i);uv[j*2]=t.getX(i);uv[j*2+1]=t.getY(i);}for(let i=0;i<(g.index?.count??r.count);i++)indices[r.indexStart+i]=r.start+(g.index?g.index.getX(i):i);if(!g.boundingBox)g.computeBoundingBox();bounds.union(g.boundingBox);}
 bounds.expandByScalar(profile.travelM);geometry.boundingBox=bounds;geometry.boundingSphere=new T.Sphere();bounds.getBoundingSphere(geometry.boundingSphere);geometry.userData.sourceParts=ranges.map(r=>({name:r.part.name,start:r.start,count:r.count}));const tape=new T.Mesh(geometry,material);tape.name='same-cut-main-and-return-stock';tape.renderOrder=7;if(batch)group.add(tape);else group.add(partRoot);
 let previous=NaN,previousTongue=NaN,updates=0,disposed=false;
 function update(){if(disposed)return false;const moved=hardware.update(),buckleMoved=buckle.update(),offset=model.offsetM,tongue=model.tongueM;if(offset===previous&&tongue===previousTongue)return moved||buckleMoved;previous=offset;previousTongue=tongue;shape.setProfile(d.releaseProfile&&model.bucklePhase!=='latched'?d.releaseProfile:profile);shape.update(shape.profile.motionKind==='tongue'?tongue:offset);
  for(const r of ranges){const p=r.part,g=p.mesh.geometry;if(p.kind==='main'){positions.set(g.attributes.position.array,r.start*3);normals.set(g.attributes.normal.array,r.start*3);uv.set(g.attributes.uv.array,r.start*2);}else{const source=g.attributes.position;for(let i=0;i<r.count;i++){source.array[i*3]=r.restPositions[i*3]+profile.basePosition.x+r.direction.x*tongue;source.array[i*3+1]=r.restPositions[i*3+1]+profile.basePosition.y+r.direction.y*tongue;source.array[i*3+2]=(profile.basePosition.z-offset)+r.restPositions[i*3+2];}source.needsUpdate=true;positions.set(source.array,r.start*3);}}
  buckle.group.position.z=buckle.partRoot.position.z=profile.basePosition.z-offset;geometry.attributes.position.needsUpdate=geometry.attributes.normal.needsUpdate=geometry.attributes.uv.needsUpdate=true;updates++;return true;
 }
 update();return{group,partRoot,parts,hardware,buckle,tape,mainStockM:profile.mainStockM,sewnReturnStockM:base.sewnReturnStockM,clothPhysicsAccepted:false,crewRetentionAccepted:false,get updates(){return updates;},update,readStrip(index,out){if(!Number.isInteger(index)||index<0||index>4||!out||typeof out!=='object')throw new RangeError('A real strip index and retained output record are required');const s=shape.strips[index];out.cutM=s.cutM;out.workingM=s.workingM;out.extraTailM=s.extraTailM;out.sectionCount=s.sectionCount;out.offsetM=model.offsetM;out.tongueM=model.tongueM;out.profileCoordinateM=shape.offsetM;out.stage=shape.profile.motionKind;return out;},readSection(index,station,out){const s=shape.strips[index];if(!s||!Number.isInteger(station)||station<0||station>=s.sectionCount||!out||out.length<12)throw new RangeError('A real section and retained twelve-number output are required');for(let i=0;i<12;i++)out[i]=s.sections[station*12+i];return out;},dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();hardware.dispose();shape.dispose();geometry.dispose();ringGeometries.forEach(g=>g.dispose());if(d.buckle){buckle.dispose();buckleMetal.dispose();}base.dispose();}};
}
