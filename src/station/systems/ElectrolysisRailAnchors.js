import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {MOUNTING_RAIL} from '../interior/MountingRailProfile.js';

// Proposed near-edge C anchors. Frame welds, threads, preload/friction and forces remain open.
const bore=.0017,shaftRadius=.0015,bridgeThickness=.007;
const face=()=>new T.Matrix4().makeBasis(new T.Vector3(1,0,0),new T.Vector3(0,0,1),new T.Vector3(0,-1,0));
function generic(raw,kind,anchor,{rotate=false}={}){if(rotate)raw.applyMatrix4(face());raw.normalizeNormals();const g=new T.BufferGeometry().copy(raw);raw.dispose();g.userData.railAnchor={kind,...anchor,boreRadiusM:bore,threadWeldPreloadAndForceQualified:false};return g;}
function extruded(shape,depth,kind,anchor){const raw=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:16});raw.translate(0,0,-depth/2);return generic(raw,kind,anchor);}
function washer(anchor){const s=new T.Shape(),h=new T.Path();s.absarc(0,0,.0032,0,2*Math.PI,false);h.absarc(0,0,bore,0,2*Math.PI,true);s.holes.push(h);return extruded(s,.0005,'washer',anchor);}
function hex(anchor,bored){const s=new T.Shape(),r=.0055/Math.sqrt(3);for(let i=0;i<6;i++){const a=i*Math.PI/3,x=r*Math.cos(a),y=r*Math.sin(a);if(i)s.lineTo(x,y);else s.moveTo(x,y);}s.closePath();if(bored){const h=new T.Path();h.absarc(0,0,bore,0,2*Math.PI,true);s.holes.push(h);}return extruded(s,.002,bored?'unthreaded-nut-blank':'bolt-head',anchor);}
export function buildElectrolysisRailAnchors(B,g){
 const uprights=g.children.filter(m=>m.geometry?.userData.stackMount?.kind==='upright');if(uprights.length!==2)throw new Error('Rail anchors require fitted stack frame');
 const centreY=1.12-.3-.02,railNear=centreY-MOUNTING_RAIL.width/2,railBack=-.29,railFront=railBack+MOUNTING_RAIL.depth,centreZ=(railBack+railFront)/2,outerDepth=MOUNTING_RAIL.depth+2*bridgeThickness;
 for(const upright of uprights){upright.geometry.computeBoundingBox();upright.updateMatrix();const bounds=upright.geometry.boundingBox.clone().applyMatrix4(upright.matrix),x=upright.position.x,sx=Math.sign(x),boltX=x+sx*.032;
  for(const side of[-1,1]){
   const near=side<0?-bounds.min.y:bounds.max.y,thickness=railNear-near;if(!(thickness>.0009&&thickness<.0011))throw new Error('Actual frame cap must retain its qualified rail gap');
   const anchor={frameX:x,side},earY=near-.005;
   B.mesh(g,generic(portedPlate(.08,outerDepth,thickness,[],{radius:0}),'near-plate',anchor,{rotate:true}),B.mats.metal,'Rail C-anchor near plate with proposed frame weld').position.set(x,side*(near+railNear)/2,centreZ);
   for(const z of[railBack-bridgeThickness/2,railFront+bridgeThickness/2]){
    B.mesh(g,generic(new T.BoxGeometry(.08,centreY-railNear,bridgeThickness),'bridge',anchor),B.mats.metal,'Rail C-anchor leg against accessible rail edge').position.set(x,side*(railNear+centreY)/2,z);
    B.mesh(g,generic(portedPlate(.013,.010,bridgeThickness,[{x:0,y:0,r:bore}],{radius:0}),'ear',anchor),B.mats.metal,'Rail C-anchor bored closure ear outside actual frame').position.set(boltX,side*earY,z);
   }
   const start=railBack-bridgeThickness-.003,end=railFront+bridgeThickness+.0005,raw=new T.CylinderGeometry(shaftRadius,shaftRadius,end-start,32);raw.rotateX(Math.PI/2);
   B.mesh(g,generic(raw,'unthreaded-shank',anchor),B.mats.steel,'Rail C-anchor unthreaded closure shank').position.set(boltX,side*earY,(start+end)/2);
   for(const z of[railBack-bridgeThickness-.00025,railFront+bridgeThickness+.00025])B.mesh(g,washer(anchor),B.mats.steel,'Rail C-anchor closure washer').position.set(boltX,side*earY,z);
   B.mesh(g,hex(anchor,false),B.mats.steel,'Rail C-anchor nominal closure head').position.set(boltX,side*earY,railFront+bridgeThickness+.0015);
   B.mesh(g,hex(anchor,true),B.mats.steel,'Rail C-anchor unthreaded closure nut blank').position.set(boltX,side*earY,railBack-bridgeThickness-.0015);
  }
 }
}
