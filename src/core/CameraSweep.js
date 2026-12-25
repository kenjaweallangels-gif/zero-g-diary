import * as THREE from 'three';
import {colliderDistance} from '../player/Collision.js';

const direction=new THREE.Vector3(),point=new THREE.Vector3(),normal=new THREE.Vector3();
const remaining=new THREE.Vector3(),target=new THREE.Vector3();
const hit={t:1,normal:new THREE.Vector3(),limited:false};
const SKIN=1e-7,MAX_QUERIES=96,MAX_SLIDES=4;
const convex=new Set(['sphere','capsule','box','cyl','prism']);

/** Conservative sphere sweep against the existing analytic proxies, not render triangles.
 * Distances are 1-Lipschitz outside these solids. Exhaustion keeps the checked prefix.
 * A supporting plane permits tangential/outward motion past a convex obstacle;
 * the same shortcut is invalid for a nonconvex compound. No frame allocations. */
export function castCameraSphere(from,to,radius,solids,out){
 direction.subVectors(to,from);const length=direction.length();
 out.t=1;out.limited=false;out.normal.set(0,0,0);
 if(length<1e-12)return false;
 for(const solid of solids){
  let t=0,queries=0;
  while(t<out.t&&queries++<MAX_QUERIES){
   point.copy(from).addScaledVector(direction,t);
   const clearance=colliderDistance(solid,point,normal)-radius;
   if(clearance===Infinity)break;
   if(!Number.isFinite(clearance)||!Number.isFinite(normal.x+normal.y+normal.z)){out.t=t;out.limited=true;out.normal.set(0,0,0);break;}
   const movingOut=normal.dot(direction)>=-1e-12;
   // Retain escape from an authored overlapping view, but still test other solids.
   if(convex.has(solid.type)&&movingOut)break;
   if(clearance<=SKIN){out.t=t;out.normal.copy(normal);break;}
   const next=t+clearance/length;
   if(next===t){out.t=t;out.limited=true;out.normal.copy(normal);break;}
   t=next;
  }
  if(queries>MAX_QUERIES&&t<out.t){out.t=t;out.limited=true;out.normal.copy(normal);}
 }
 return out.t<1;
}

/** Moves a kinematic camera along checked straight/sliding segments only. */
export function slideCameraSphere(from,to,radius,solids,out){
 target.copy(to);to.copy(from);out.contact=false;out.limited=false;
 for(let slide=0;slide<MAX_SLIDES;slide++){
  if(!castCameraSphere(to,target,radius,solids,hit)){to.copy(target);return;}
  out.contact=true;out.limited||=hit.limited;
  remaining.subVectors(target,to);
  to.addScaledVector(remaining,hit.t);remaining.multiplyScalar(1-hit.t);
  if(hit.limited)return;
  const inward=remaining.dot(hit.normal);
  if(inward<0)remaining.addScaledVector(hit.normal,-inward);
  if(remaining.lengthSq()<1e-16)return;
  target.copy(to).add(remaining);
 }
 out.limited=true;
}
