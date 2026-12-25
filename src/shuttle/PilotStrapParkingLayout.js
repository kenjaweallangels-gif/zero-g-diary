import * as T from 'three';
import {PILOT_RETURN_SECTION as R} from './PilotRestraintWebbing.js';
import {PILOT_MAIN_STRIP_CUTS_M} from './PilotStockedRestraint.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const append=(points,p)=>{if(points.at(-1).distanceToSquared(p)>1e-18)points.push(p);};
function cubic(points,end,t0,t1){const start=points.at(-1),h=Math.min(.040,start.distanceTo(end)*.4),a=start.clone().addScaledVector(t0,h),b=end.clone().addScaledVector(t1,-h);for(let i=1;i<=40;i++){const u=i/40,v=1-u;append(points,start.clone().multiplyScalar(v**3).addScaledVector(a,3*v*v*u).addScaledVector(b,3*v*u*u).addScaledVector(end,u**3));}}
function fillet(points,a,b,c,r=.035){const u=b.clone().sub(a).normalize(),v=c.clone().sub(b).normalize(),angle=Math.acos(Math.max(-1,Math.min(1,u.dot(v)))),cut=r*Math.tan(angle/2);if(cut>=Math.min(a.distanceTo(b),b.distanceTo(c))*.45)throw new RangeError('Parking land is too short for its physical bend radius');const start=b.clone().addScaledVector(u,-cut),axis=new T.Vector3().crossVectors(u,v).normalize(),inside=v.clone().addScaledVector(u,-u.dot(v)).normalize(),centre=start.clone().addScaledVector(inside,r),radial=start.clone().sub(centre),turn=new T.Quaternion();append(points,start);for(let i=1;i<=16;i++)append(points,radial.clone().applyQuaternion(turn.setFromAxisAngle(axis,angle*i/16)).add(centre));}

/** Authored STATIC parked pose, not a hand/cloth-dynamics procedure. Shoulders
 * form35mm-radius returns on the back; lap/sub lands lie over the seat pan.
 * These choices keep the same finite stock on its existing tail guides. The
 * path to this parked pose needs a separate moving/hand qualification. */
export function createPilotStrapParkingLayout(mounts,seat){
 const anchors=mounts?.anchors?.filter(a=>a.seat===seat?.id).sort((a,b)=>a.index-b.index);if(!mounts?.closedSnapshotOnly||anchors?.length!==5||mounts.layout.seats.find(s=>s.id===seat.id)!==seat)throw new TypeError('The actual supported seat/cam layout is required');
 const back=mounts.layout.solids.find(s=>s.name===seat.id+':back'),pan=mounts.layout.solids.find(s=>s.name===seat.id+':pan');if(back.center.z-back.halfSize.z!==-.89||Math.abs(pan.center.y+pan.halfSize.y+.51)>1e-8)throw new RangeError('Parking is authored for the qualified prototype backing faces');
 const centre=seat.eye.clone().addScaledVector(seat.bodyBack,.62),shoulderBasis=new T.Matrix4().makeBasis(V(0,-1,0),V(-1,0,0),V(0,0,-1)),panBasis=new T.Matrix4().makeBasis(V(0,0,-1),V(-1,0,0),V(0,1,0)),plans=[];
 // The sub land also clears the full9mm pull-tab stroke; a captured-only fit
 // at65mm lateral offset let the moving handle enter the suited torso.
 for(const anchor of anchors){const shoulder=anchor.index<2,side=anchor.index===0||anchor.index===4?-1:1,x=seat.eye.x+(shoulder?side*.40:anchor.index===3?.120:side*.41),position=shoulder?V(x,.133,-.905):V(x,anchor.index===3?-.500:-.465,(anchor.index===3?-1.32:-1.24)+.083),matrix=(shoulder?shoulderBasis:panBasis).clone().setPosition(position),quaternion=new T.Quaternion().setFromRotationMatrix(matrix),guide=V(.110,0,R.centreM).applyMatrix4(matrix),end=V(.083,0,R.centreM).applyMatrix4(matrix),points=anchor.prefix.map(p=>p.clone()),start=points.at(-1),t0=start.clone().sub(points.at(-2)).normalize(),t1=end.clone().sub(guide).normalize();
  if(shoulder){const q=V(anchor.origin.x,.30,-.908),b=V(anchor.origin.x,-.18,-.908),c=V(x,-.18,-.908);cubic(points,q,t0,V(0,-1,0));fillet(points,q,b,c);fillet(points,b,c,guide);append(points,guide);}
  else if(anchor.index===3){const low=V(x,-.505,-1.415);cubic(points,V(seat.eye.x,-.460,-1.56),t0,V(0,0,1));cubic(points,low,V(0,0,1),V(0,0,1));cubic(points,guide,V(0,0,1),t1);}else cubic(points,guide,t0,t1);append(points,end);
  let workingM=0;for(let i=1;i<points.length;i++)workingM+=points[i].distanceTo(points[i-1]);const cutM=PILOT_MAIN_STRIP_CUTS_M[anchor.index],extraTailM=cutM-workingM,free=points[0].clone().addScaledVector(anchor.tailDirection,extraTailM),freeLocal=free.clone().applyMatrix4(anchor.matrix.clone().invert());if(extraTailM<.100||freeLocal.y<-.419)throw new RangeError('Parked route cannot retain the same cut inside its actual tail channel');points.unshift(free);const supportPoint=shoulder?V(position.x,position.y,back.center.z-back.halfSize.z):V(position.x,pan.center.y+pan.halfSize.y,position.z),backingZ=supportPoint.sub(position).applyQuaternion(quaternion.clone().invert()).z;if(!(backingZ<-.004))throw new RangeError('Parked receiver needs actual positive backing support');plans.push({anchor,index:anchor.index,matrix,quaternion,position,guide,end,endWidth:V(0,1,0).applyQuaternion(quaternion),points,cutM,workingM,extraTailM,freeLocalY:freeLocal.y,backingZ,seatPart:(shoulder?back:pan).name});
 }
 return{seat:seat.id,plans,centre,mainStockM:PILOT_MAIN_STRIP_CUTS_M.reduce((a,b)=>a+b,0),bucklePosition:V(seat.eye.x,-.50,-1.65),buckleQuaternion:new T.Quaternion().setFromAxisAngle(V(0,1,0),Math.PI),staticParkedPoseOnly:true,dynamicParkingAccepted:false};
}
