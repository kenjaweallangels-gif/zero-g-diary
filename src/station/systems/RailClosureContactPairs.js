import * as T from 'three';

/** Named cold-analysis seats. Mesh references stay out of serializable userData.
 * Full cap coverage is required only where actual bearing geometry supports it. */
export function railClosureContactPairs(root){
 const meshes=[];root.traverse(m=>{if(m.isMesh&&m.geometry.userData.railAnchor)meshes.push(m);});const heads=meshes.filter(m=>m.geometry.userData.railAnchor.kind==='bolt-head');if(heads.length!==4||new Set(heads.map(m=>{const a=m.geometry.userData.railAnchor;if(!Number.isFinite(a.frameX)||![-1,1].includes(a.side))throw new Error('Invalid closure anchor identity');return a.frameX+':'+a.side;})).size!==4)throw new Error('Four actual closure heads required');const pairs=[];
 for(const head of heads){const anchor=head.geometry.userData.railAnchor,same=m=>m.geometry.userData.railAnchor.frameX===anchor.frameX&&m.geometry.userData.railAnchor.side===anchor.side,group=meshes.filter(same),nuts=group.filter(m=>m.geometry.userData.railAnchor.kind==='unthreaded-nut-blank'),washers=group.filter(m=>m.geometry.userData.railAnchor.kind==='washer').sort((a,b)=>a.position.z-b.position.z),ears=group.filter(m=>m.geometry.userData.railAnchor.kind==='ear').sort((a,b)=>a.position.z-b.position.z);if(nuts.length!==1||washers.length!==2||ears.length!==2)throw new Error('Unique closure nut/washers/ears required');
  const add=(role,a,b,sign,requireFullA)=>{a.geometry.computeBoundingBox();const bounds=a.geometry.boundingBox,id=`rail:${anchor.frameX}:${anchor.side}:${role}`;pairs.push({id,role,a,b,normalA:new T.Vector3(0,0,sign),offsetA:sign*(sign>0?bounds.max.z:bounds.min.z),requireFullA});};
  add('nut-rear-washer',nuts[0],washers[0],1,true);add('rear-washer-ear',washers[0],ears[0],1,true);add('front-washer-ear',washers[1],ears[1],-1,true);add('head-front-washer',head,washers[1],-1,false);
 }return pairs;
}
