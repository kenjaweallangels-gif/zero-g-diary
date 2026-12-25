import * as T from 'three';import {TEX_M} from './Builder.js';

/** Closed annular end plate with independent matched inner/outer polygon loops.
 * Keeps the actual node stub facets and the partner skin's root grid, rather
 * than forcing both to a nominal circle. Authored overlap, no seal/load rating. */
export function radialPartnerCap(node,port,mate,{halfLength=.01,margin=.002}={}){
 const rim=node.skin.boreRims.find(r=>r.id===port.id);if(!rim||!mate.skin||!Number.isFinite(halfLength)||!Number.isFinite(margin)||halfLength<=0||margin<=0||mate.dir.dot(port.n)<1-1e-9)throw Error('Unmatched radial partner cap');
 const axis=port.n,centre=mate.axisPoint(-mate.len/2),u=node.normal(port.theta+Math.PI/2),v=node.dir,offset=centre.clone().sub(node.axisPoint(port.t)),axial=offset.dot(axis);if(offset.clone().addScaledVector(axis,-axial).length()>1e-6)throw Error('Noncoaxial radial partner');
 const outer=mate.skin.endAngles.slice(0,-1).map(a=>{const p=mate.point(-mate.len/2,a,mate.r+margin).sub(centre);return new T.Vector2(p.dot(u),p.dot(v));}).sort((a,b)=>Math.atan2(a.y,a.x)-Math.atan2(b.y,b.x)),inner=rim.angles.slice(0,-1).map(a=>new T.Vector2(port.cutRadius*Math.cos(a),port.cutRadius*Math.sin(a)));
 const loops=[outer,inner],points=outer.concat(inner),triangles=T.ShapeUtils.triangulateShape(outer.map(p=>p.clone()),[inner.map(p=>p.clone())]),positions=[],normals=[],uv=[],indices=[],P=(p,t)=>centre.clone().addScaledVector(u,p.x).addScaledVector(v,p.y).addScaledVector(axis,t),cross=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 const face=(pts,ns,tex)=>{const base=positions.length/3;for(let i=0;i<pts.length;i++){positions.push(...pts[i].toArray());normals.push(...ns[i].toArray());uv.push(...tex[i]);}for(let i=1;i<pts.length-1;i++){cross.crossVectors(a.subVectors(pts[i],pts[0]),b.subVectors(pts[i+1],pts[0]));const t=cross.dot(ns[0])<0?[0,i+1,i]:[0,i,i+1];indices.push(...t.map(j=>base+j));}};
 for(const sign of [-1,1])for(const t of triangles){const ns=t.map(()=>axis.clone().multiplyScalar(sign));face(t.map(i=>P(points[i],sign*halfLength)),ns,t.map(i=>[points[i].x/TEX_M,points[i].y/TEX_M]));}
 for(let k=0;k<loops.length;k++){const loop=loops[k];for(let i=0;i<loop.length;i++){const x=loop[i],y=loop[(i+1)%loop.length],dx=y.x-x.x,dy=y.y-x.y,sign=k===0?1:-1,n=u.clone().multiplyScalar(dy*sign).addScaledVector(v,-dx*sign).normalize();face([P(x,-halfLength),P(y,-halfLength),P(y,halfLength),P(x,halfLength)],[n,n,n,n],[[0,0],[x.distanceTo(y)/TEX_M,0],[x.distanceTo(y)/TEX_M,2*halfLength/TEX_M],[0,2*halfLength/TEX_M]]);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();g.userData.radialPartnerCap={owner:mate.name,node:node.name,portId:port.id,centre:centre.toArray(),halfLengthM:halfLength,outerMarginM:margin,innerRadiusM:port.cutRadius,outerNominalRadiusM:mate.r,outerVertices:outer.length,innerVertices:inner.length,authored:true,physicalBondQualified:false,pressureQualified:false,structuralQualified:false};return g;
}


/** Read the actual faceted root; CylinderGeometry uses sin/cos phase and LOD can
 * produce odd counts, so a nominal cos/sin N-gon is not the same boundary. */
export function cylinderRootAngles(geometry,hull,end){
 if(![-1,1].includes(end))throw Error('Invalid cylinder root end');
 const inverse=hull.frame.clone().invert(),p=new T.Vector3(),values=[],tau=2*Math.PI;
 for(let i=0;i<geometry.attributes.position.count;i++){
  p.fromBufferAttribute(geometry.attributes.position,i).applyMatrix4(inverse);
  if(Math.abs(p.y-end*hull.len/2)>1e-5||Math.abs(Math.hypot(p.x,p.z)-hull.r)>1e-5)continue;
  const a=Math.atan2(p.z,p.x);values.push(a-tau*Math.floor(a/tau));
 }
 const angles=values.sort((a,b)=>a-b).filter((a,i,x)=>!i||a-x[i-1]>1e-8);
 if(angles.length>1&&tau-angles.at(-1)+angles[0]<1e-8)angles.pop();
 if(angles.length<3)throw Error('Cylinder root has no valid outer ring');
 return[...angles,angles[0]+tau];
}
