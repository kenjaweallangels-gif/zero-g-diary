import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const FAN_PORT_WASHER_M=.002;
const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);};
const unionAt=(g,p)=>g.children.find(m=>m.isMesh&&/sealed bulkhead union$/.test(m.name)&&Math.abs(m.position.x-p.x)<1e-8&&Math.abs(m.position.y-p.y)<1e-8);
export const fanMountingBoreRadius=p=>p.noDefaultCollar===true?p.r:p.r+.013;

/** Independent annular face normals retain real thin end material at low detail. */
function annulus(inner,outer,length){
 if(!(inner>0&&outer>inner&&length>0))throw new RangeError('Invalid fan port bearing material');
 const Lathe=T.ExactLatheGeometry||T.LatheGeometry,p=[[inner,-length/2],[outer,-length/2],[outer,length/2],[inner,length/2],[inner,-length/2]],parts=[];
 for(let i=0;i<4;i++){const g=new Lathe(p.slice(i,i+2).map(p=>new T.Vector2(...p)),32);g.normalizeNormals();parts.push(g);}const geometry=mergeGeometries(parts);for(const g of parts)g.dispose();geometry.userData.fanPortBearing={innerRadiusM:inner,outerRadiusM:outer,lengthM:length,preloadAndSealQualified:false};return geometry;
}

/** Proposed clearance sleeve and face bearings, located from actual material.
 * Electrical union shims fill the old axial gap without embedding either body.
 * This supplies no seal, preload, friction, material/pressure or force model. */
export function buildFanBackplatePortSupports(B,g,p,{prefix='Fan',seatName='Fan electrical union seating shim'}={}){
 const plate=g.userData.backplate;if(!plate)throw new Error('Fan port requires actual backing sheet');const box=bounds(plate),front=box.max.z,rear=box.min.z,inner=p.r-.003,outer=p.r+.012,union=unionAt(g,p);let unionRadius=0,unionRear=null;
 if(union){union.updateMatrix();const position=union.geometry.attributes.position,v=new T.Vector3();for(let i=0;i<position.count;i++){v.fromBufferAttribute(position,i).applyMatrix4(union.matrix);unionRadius=Math.max(unionRadius,Math.hypot(v.x-p.x,v.y-p.y));}const nominal=Math.max(union.geometry.parameters.radiusTop,union.geometry.parameters.radiusBottom);if(!(nominal>0&&Number.isFinite(nominal)&&unionRadius<=nominal+1e-7))throw new Error('Fan union exceeds its authored cylindrical envelope');unionRadius=nominal;unionRear=bounds(union).min.z;}
 const add=(id,od,length,z,name)=>{const m=B.mesh(g,annulus(id,od,length),B.mats.dark,name);m.position.set(p.x,p.y,z);m.rotation.x=Math.PI/2;return m;};
 add(inner,outer,front-rear,(front+rear)/2,`${prefix} mounting bored sleeve`);
 add(Math.max(inner,unionRadius?unionRadius+.0005:inner),p.r+.018,FAN_PORT_WASHER_M,front+FAN_PORT_WASHER_M/2,`${prefix} mounting front bearing washer`);
 add(inner,p.r+.018,FAN_PORT_WASHER_M,rear-FAN_PORT_WASHER_M/2,`${prefix} mounting rear bearing washer`);
 if(union){if(!(unionRear>front))throw new Error('Union does not leave a positive seating-shim gap');add(inner,unionRadius,unionRear-front,(unionRear+front)/2,seatName);}
}

/** Electrical branch starts at the actual rear connector face; the logical port
 * reference stays at its unchanged union centre. This is not a fluid inlet. */
export function fanElectricalCableStart(g,localPort){
 const union=unionAt(g,{x:localPort[0],y:localPort[1]});if(!union)throw new Error('Fan cable requires its actual electrical union');g.updateMatrix();return new T.Vector3(localPort[0],localPort[1],bounds(union).min.z).applyMatrix4(g.matrix).toArray();
}

/** The old rising rear route cut the actual Core corner closeout. Use the real
 * gap between neighboring rack frames below that closeout, then approach each
 * retained loom endpoint from the aisle side. No pressure-panel hole is added. */
export function fanElectricalCableRoute(g,localPort,target,back){
 const sign=Math.sign(localPort[0]);if(g.userData.bay?.wall!=='port'||!sign)throw new Error('Cable lane requires a port-side left/right electrical port');const neighbor=g.parent.children.find(b=>b.userData.bay?.wall===g.userData.bay.wall&&b.userData.bay?.i===g.userData.bay.i+sign);if(!neighbor)throw new Error('Fan cable route requires the actual adjacent rack frame');
 const frames=bay=>{bay.updateMatrix();return bay.children.filter(m=>m.name==='Returned load frame upright').map(m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(bay.matrix.clone().multiply(m.matrix));});},own=frames(g),adjacent=frames(neighbor),edge=sign<0?Math.min(...own.map(b=>b.min.x)):Math.max(...own.map(b=>b.max.x)),other=sign<0?Math.max(...adjacent.map(b=>b.max.x)):Math.min(...adjacent.map(b=>b.min.x));
 const width=sign*(other-edge);if(own.length!==2||adjacent.length!==2||width/4-.010<.002)throw new Error('Actual rack gap cannot retain two cable lanes with2mm envelope clearance');
 // Each bay uses the lane beside its own frame; opposite neighbors cannot
 // select the same line. Raise the return before turning over the frame corner.
 const start=fanElectricalCableStart(g,localPort),gap=(edge+other)/2-sign*width/4,front=target[2]+.05;return[start,[start[0],start[1],back],[gap,start[1],back],[gap,start[1],front],[gap,target[1],front],[target[0],target[1],front],[...target]];
}
