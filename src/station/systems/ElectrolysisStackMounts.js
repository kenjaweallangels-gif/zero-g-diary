import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {MOUNTING_RAIL} from '../interior/MountingRailProfile.js';

// Proposed nominal mounts, not rated joints: threads/preload/material reactions remain open.
export const STACK_MOUNT_PORTS=Object.freeze([-.31,.31].map(x=>Object.freeze({x,y:0,r:.0045})));
const basis=()=>new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0));
function generic(raw,kind,{face=true}={}){if(face)raw.applyMatrix4(basis());raw.normalizeNormals();const g=new T.BufferGeometry().copy(raw);raw.dispose();g.userData.stackMount={kind,threadPreloadAndForceQualified:false};return g;}
function extruded(shape,depth,kind){const raw=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:16});raw.translate(0,0,-depth/2);return generic(raw,kind);}
function washer(){const s=new T.Shape(),hole=new T.Path();s.absarc(0,0,.009,0,2*Math.PI,false);hole.absarc(0,0,.0045,0,2*Math.PI,true);s.holes.push(hole);return extruded(s,.002,'washer');}
function hexagon(depth,bored){const s=new T.Shape(),radius=.013/Math.sqrt(3);for(let i=0;i<6;i++){const a=i*Math.PI/3,x=radius*Math.cos(a),y=radius*Math.sin(a);if(i)s.lineTo(x,y);else s.moveTo(x,y);}s.closePath();if(bored){const hole=new T.Path();hole.absarc(0,0,.0045,0,2*Math.PI,true);s.holes.push(hole);}return extruded(s,depth,bored?'unthreaded-nut-blank':'bolt-head');}
const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);};
export function buildElectrolysisStackMounts(B,g){
 const uprights=g.children.filter(m=>m.name==='Returned load frame upright'),ends=g.children.filter(m=>m.name==='Compressed stack endplate');
 if(uprights.length!==2||ends.length!==2)throw new Error('Stack mount requires actual retained uprights/endplates');
 // Core service h/c and seatTrack offset; retain a 1mm gap from the actual rail envelope.
 const frameHalf=1.12-.3-.02-MOUNTING_RAIL.width/2-.001,panel=g.children.find(m=>m.name==='Returned mounting backplate with sealed utility penetrations'),panelFront=bounds(panel).max.z;
 for(const bar of g.children.filter(m=>m.name==='Closed cross-frame section')){const b=bounds(bar),s=b.getSize(new T.Vector3()),old=bar.geometry;const innerEdge=Math.min(Math.abs(b.min.y),Math.abs(b.max.y));s.y=frameHalf-innerEdge;if(!(s.y>0))throw new Error('Track envelope must retain a crossbar section');s.z=b.max.z-Math.max(b.min.z,panelFront);bar.position.set(bar.position.x,Math.sign(bar.position.y)*(frameHalf+innerEdge)/2,(b.max.z+panelFront)/2);bar.geometry=generic(new T.BoxGeometry(s.x,s.y,s.z),'crossbar',{face:false});B.geometries.delete(old);old.dispose();B.geometries.add(bar.geometry);}
 for(const side of[-1,1]){
  const upright=uprights.find(m=>Math.sign(m.position.x)===side),end=ends.find(m=>Math.sign(m.position.x)===side),ub=bounds(upright),eb=bounds(end),size=ub.getSize(new T.Vector3()),inner=b=>side<0?-b.max.x:b.min.x,outer=b=>side<0?-b.min.x:b.max.x,bridgeStart=outer(eb),bridgeEnd=inner(ub),depth=bridgeEnd-bridgeStart;
  if(!(depth>0))throw new Error('Stack frame must retain a positive mounting gap');
  // Retain the actual panel front as a contact plane instead of the old 2mm overlap.
  const newBack=Math.max(ub.min.z,panelFront),trimM=newBack-ub.min.z;size.y=2*frameHalf;size.z=ub.max.z-newBack;upright.position.z=(ub.max.z+newBack)/2;
  const centres=STACK_MOUNT_PORTS.map(p=>({y:end.position.y+p.x,z:end.position.z})),ports=centres.map(p=>({x:p.y-upright.position.y,y:p.z-upright.position.z,r:.0045})),old=upright.geometry;
  upright.geometry=generic(portedPlate(size.y,size.z,size.x,ports,{radius:0}),'upright');upright.geometry.userData.stackMount.trimmedOldBackplateOverlapM=trimM;B.geometries.delete(old);old.dispose();B.geometries.add(upright.geometry);end.geometry.userData.stackMount={kind:'endplate',threadPreloadAndForceQualified:false};
  for(const p of centres){
   const bridge=B.mesh(g,generic(portedPlate(.06,.10,depth,[{x:0,y:0,r:.0045}],{radius:0}),'bridge'),B.mats.metal,'Electrolysis endplate to frame bored bridge');bridge.position.set(side*(bridgeStart+bridgeEnd)/2,p.y,p.z);
   const endInner=inner(eb),frameOuter=outer(ub),shaftStart=endInner-.010,shaftEnd=frameOuter+.002,length=shaftEnd-shaftStart,raw=new T.CylinderGeometry(.004,.004,length,32);raw.rotateZ(Math.PI/2);
   B.mesh(g,generic(raw,'unthreaded-shank',{face:false}),B.mats.steel,'Electrolysis frame unthreaded bolt shank').position.set(side*(shaftStart+shaftEnd)/2,p.y,p.z);
   B.mesh(g,washer(),B.mats.steel,'Electrolysis frame outer nominal washer').position.set(side*(frameOuter+.001),p.y,p.z);
   B.mesh(g,hexagon(.006,false),B.mats.steel,'Electrolysis frame nominal bolt head').position.set(side*(frameOuter+.005),p.y,p.z);
   B.mesh(g,washer(),B.mats.steel,'Electrolysis frame inner nominal washer').position.set(side*(endInner-.001),p.y,p.z);
   B.mesh(g,hexagon(.006,true),B.mats.steel,'Electrolysis frame unthreaded nut blank').position.set(side*(endInner-.005),p.y,p.z);
  }
 }
}
