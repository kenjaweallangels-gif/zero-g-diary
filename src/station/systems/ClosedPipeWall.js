import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Add an actual inner material face and closed annular ends to an already
 * sampled outer sweep. Same path/rings/frames; no fluid/pressure/seal acceptance. */
export function closedPipeWall(outer,innerRadius){
 const p=outer.parameters;if(!outer.userData.admissiblePipe||!Number.isFinite(innerRadius)||!(innerRadius>0&&innerRadius<p.radius))throw new RangeError('Closed wall requires a regular sampled outer pipe and positive wall');
 const Tube=T.ExactTubeGeometry||T.TubeGeometry,inner=new Tube(p.path,p.tubularSegments,innerRadius,p.radialSegments,false),idx=inner.index;
 for(let i=0;i<idx.count;i+=3){const b=idx.getX(i+1);idx.setX(i+1,idx.getX(i+2));idx.setX(i+2,b);}for(let i=0;i<inner.attributes.normal.count;i++)for(const k of['X','Y','Z'])inner.attributes.normal['set'+k](i,-inner.attributes.normal['get'+k](i));
 inner.setAttribute('uv',outer.attributes.uv.clone());const positions=[],normals=[],uv=[],b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
 for(const end of[0,1]){const offset=end*p.tubularSegments*(p.radialSegments+1),tangent=p.path.getTangentAt(end).multiplyScalar(end?1:-1);for(let j=0;j<p.radialSegments;j++){
  const points=[new T.Vector3().fromBufferAttribute(outer.attributes.position,offset+j),new T.Vector3().fromBufferAttribute(outer.attributes.position,offset+j+1),new T.Vector3().fromBufferAttribute(inner.attributes.position,offset+j),new T.Vector3().fromBufferAttribute(inner.attributes.position,offset+j+1)];
  for(const tri of[[points[0],points[1],points[2]],[points[3],points[2],points[1]]]){normal.crossVectors(b.subVectors(tri[1],tri[0]),c.subVectors(tri[2],tri[0]));if(normal.dot(tangent)<0)[tri[1],tri[2]]=[tri[2],tri[1]];for(const v of tri){positions.push(v.x,v.y,v.z);normals.push(tangent.x,tangent.y,tangent.z);uv.push(0,0);}}
 }}
 const caps=new T.BufferGeometry();caps.setAttribute('position',new T.Float32BufferAttribute(positions,3));caps.setAttribute('normal',new T.Float32BufferAttribute(normals,3));caps.setAttribute('uv',new T.Float32BufferAttribute(uv,2));caps.setIndex(Array.from({length:positions.length/3},(_,i)=>i));const geometry=mergeGeometries([outer,inner,caps]);inner.dispose();caps.dispose();if(!geometry)throw new Error('Cannot close sampled pipe material');geometry.parameters={...p};geometry.userData={...outer.userData,closedPipeWall:{innerRadiusM:innerRadius,nominalThicknessM:p.radius-innerRadius,pressureAndHoldUpQualified:false,sealsQualified:false}};return geometry;
}
