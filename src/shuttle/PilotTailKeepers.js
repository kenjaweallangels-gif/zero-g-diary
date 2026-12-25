import {PILOT_SEAT_CAM_OFFSET_M} from './PilotSeatFeedMounts.js';
import * as T from 'three';import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const PILOT_TAIL_KEEPER=Object.freeze({endY:-.420,stepY:-.120,mouthFromClampM:-.022,innerHalfWidthM:.021,outerHalfWidthM:.024,roofInsideZ:-.0062,roofOutsideZ:-.0082,capM:.001,slotWidthM:.026,slotLengthM:.020,slotCornerM:.002});
function rectangle(x0,x1,y0,y1){return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];}
function rounded(w,h,r,x=0,y=0){const points=[];for(let corner=0;corner<4;corner++){const angle=corner*Math.PI/2,cx=x+(corner===0||corner===3?1:-1)*(w/2-r),cy=y+(corner<2?1:-1)*(h/2-r);for(let i=0;i<=8;i++){const a=angle+i*Math.PI/16;points.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}}return points;}
function plate(points,holes,depth){const outer=points.map(p=>new T.Vector2(...p));if(!T.ShapeUtils.isClockWise(outer))outer.reverse();const shape=new T.Shape(outer);for(const h of holes){const hole=h.map(p=>new T.Vector2(...p));if(T.ShapeUtils.isClockWise(hole))hole.reverse();shape.holes.push(new T.Path(hole));}return new T.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:false});}

/** Static non-load-bearing tail guides for the alternate CLOSED seat fixture.
 * Slotted covers, stepped sidewalls and far caps cover the laid-out tails.
 * Integral-layout mounting wings meet existing metal clip faces, while the far
 * walls/cap meet actual seat faces. No fictitious screws through cushions.
 * Contacts do NOT qualify welds/bonds, strength, friction, cloth folding through
 * a slot, dynamic retention, keepers opening or donning. No App installation. */
export function createPilotTailKeepers(mounts,{batch=true}={}){
 if(!mounts?.closedSnapshotOnly||!mounts.material||!Array.isArray(mounts.anchors)||mounts.anchors.length!==10||!mounts.layout?.solids)throw new TypeError('The alternate ten-anchor closed seat fixture is required');
 const d=PILOT_TAIL_KEEPER,anchorSet=new Set(),plans=mounts.anchors.map(a=>{
  if(anchorSet.has(a.id)||!a.matrix?.isMatrix4||!a.matrix.elements.every(Number.isFinite)||!['shoulder','lap','sub'].includes(a.kind)||a.clampY!==(a.kind==='shoulder'?PILOT_SEAT_CAM_OFFSET_M.shoulder:PILOT_SEAT_CAM_OFFSET_M.pan))throw new RangeError('Unsupported keeper anchor frame');anchorSet.add(a.id);
  const e=a.matrix.elements,x=V(e[0],e[1],e[2]),y=V(e[4],e[5],e[6]),z=V(e[8],e[9],e[10]);if(Math.abs(x.lengthSq()-1)>1e-8||Math.abs(y.lengthSq()-1)>1e-8||Math.abs(z.lengthSq()-1)>1e-8||Math.abs(x.dot(y))>1e-8||Math.abs(x.dot(z))>1e-8||Math.abs(y.dot(z))>1e-8||Math.abs(x.clone().cross(y).dot(z)-1)>1e-8||Math.max(Math.abs(e[3]),Math.abs(e[7]),Math.abs(e[11]),Math.abs(e[15]-1))>1e-8)throw new RangeError('Keeper frame must be proper rigid metres');
  const slab=mounts.layout.solids.find(p=>p.name===a.seatPart),mouthY=a.clampY+d.mouthFromClampM,finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite);
  if(!slab||slab.type!=='box'||!finite(slab.center)||!finite(slab.halfSize)||Math.min(slab.halfSize.x,slab.halfSize.y,slab.halfSize.z)<=0||!slab.quaternion?.isQuaternion||!Number.isFinite(slab.quaternion.lengthSq())||Math.abs(slab.quaternion.lengthSq()-1)>1e-9||Math.abs(slab.quaternion.w)<1-1e-9)throw new RangeError('Keeper backing must be the finite supported unrotated seat slab');
  const axes=a.kind==='shoulder'?[1,0,0,0,1,0,0,0,1]:[-1,0,0,0,0,-1,0,-1,0],actual=[...e.slice(0,3),...e.slice(4,7),...e.slice(8,11)];if(actual.some((v,i)=>Math.abs(v-axes[i])>1e-8)||Math.abs(e[13]-slab.center.y-slab.halfSize.y)>1e-8||Math.abs(e[14]-slab.center.z+slab.halfSize.z)>1e-8||Math.abs(e[12]-slab.center.x)+d.outerHalfWidthM>slab.halfSize.x)throw new RangeError('Keeper frame must meet its actual unrotated slab edge');
  const capPoint=V(0,d.endY-d.capM,0).applyMatrix4(a.matrix);if(a.kind==='shoulder'?capPoint.y<slab.center.y-slab.halfSize.y:capPoint.z>slab.center.z+slab.halfSize.z)throw new RangeError('Keeper far cap exceeds its actual backing face');
  const slots=[];for(let y=-.390;y+d.slotLengthM/2<mouthY-.014;y+=.040)slots.push({x:0,y,widthM:d.slotWidthM,lengthM:d.slotLengthM,cornerM:d.slotCornerM});return{anchor:a,mouthY,endY:d.endY,slots};
 });
 const group=new T.Group(),partRoot=new T.Group(),parts=[],geometries=[],material=mounts.material;group.name=partRoot.name='ClosedSeatTailKeepers';
 const add=(plan,role,geometry,order)=>{geometry.applyMatrix4(plan.anchor.matrix);geometries.push(geometry);const mesh=new T.Mesh(geometry,material);mesh.name=plan.anchor.id+':keeper:'+role;mesh.renderOrder=order;partRoot.add(mesh);parts.push({name:mesh.name,role,anchor:plan.anchor.id,mesh});};
 for(const plan of plans){const {anchor:a,mouthY,slots}=plan;
  const roof=plate(rectangle(-d.outerHalfWidthM,d.outerHalfWidthM,d.endY,mouthY),slots.map(s=>rounded(s.widthM,s.lengthM,s.cornerM,s.x,s.y)),d.roofInsideZ-d.roofOutsideZ);roof.translate(0,0,d.roofOutsideZ);add(plan,'slotted-cover',roof,9);
  // The side profile steps from the seat surface to the metal clip's4mm face.
  // Its entire long top is one actual roof-supporting surface.
  const profile=[[d.endY,0],[d.stepY,0],[d.stepY,-.004],[mouthY,-.004],[mouthY,d.roofInsideZ],[d.endY,d.roofInsideZ]];
  for(const side of [-1,1]){const wall=plate(profile,[],.003);wall.translate(0,0,-.0015);wall.applyMatrix4(new T.Matrix4().makeBasis(V(0,1,0),V(0,0,1),V(1,0,0)));wall.translate(side*.0225,0,0);add(plan,'stepped-wall:'+side,wall,8);const wing=new T.BoxGeometry(.011,.016,.001);wing.translate(side*.0295,a.clampY-.030,-.0045);add(plan,'clip-wing:'+side,wing,9);}
  const cap=new T.BoxGeometry(.048,d.capM,-d.roofOutsideZ);cap.translate(0,d.endY-d.capM/2,d.roofOutsideZ/2);add(plan,'far-cap',cap,10);
 }
 if(batch){for(const order of [8,9,10]){const selected=parts.filter(p=>p.mesh.renderOrder===order),clones=selected.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),geometry=mergeGeometries(clones,false);let start=0;geometry.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.push(geometry);const mesh=new T.Mesh(geometry,material);mesh.name='tail-keepers:'+order;mesh.renderOrder=order;group.add(mesh);}}else group.add(partRoot);
 let disposed=false;return{group,partRoot,parts,plans,spec:d,closedSnapshotOnly:true,dynamicRetentionAccepted:false,dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();geometries.forEach(g=>g.dispose());}};
}
