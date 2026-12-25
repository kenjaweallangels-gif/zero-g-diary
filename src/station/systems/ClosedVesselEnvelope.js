import * as T from 'three';

/** Closed external envelope only: no inner wall, shell thickness or pressure
 * rating. Preserve existing rendered profile/UVs; canonical poles remove only
 * collapsed faces and unused terminal vertices, never a positive-area face. */
export function closedVesselEnvelope(radius,length){
 if(!Number.isFinite(radius)||!Number.isFinite(length)||radius<=0||length<=0)throw new RangeError('Vessel envelope requires positive finite dimensions');
 const profile=[new T.Vector2(0,-length/2-radius)];for(let i=1;i<=8;i++){const a=-Math.PI/2+i*Math.PI/16;profile.push(new T.Vector2(radius*Math.cos(a),-length/2+radius*Math.sin(a)));}profile.push(new T.Vector2(radius,length/2));
 for(let i=1;i<=8;i++){const a=i*Math.PI/16;profile.push(new T.Vector2(i===8?0:radius*Math.cos(a),length/2+radius*Math.sin(a)));}profile.push(new T.Vector2(0,length/2+radius));
 const g=new T.LatheGeometry(profile,40),segments=g.parameters.segments,rows=profile.length,p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv;
 if(!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)){g.dispose();throw new RangeError('Vessel dimensions exceed finite render coordinates');}
 // Equal seam coordinates retain separate UV endpoints without a microscopic gap.
 for(let j=0;j<rows;j++)p.setXYZ(segments*rows+j,p.getX(j),p.getY(j),p.getZ(j));
 g.normalizeNormals();for(let i=0;i<p.count;i++){const j=i%rows;if(profile[j].x===0)n.setXYZ(i,0,j===0?-1:1,0);}
 const keep=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();let collapsed=0;
 for(let i=0;i<g.index.count;i+=3){const ia=g.index.getX(i),ib=g.index.getX(i+1),ic=g.index.getX(i+2);a.fromBufferAttribute(p,ia);b.fromBufferAttribute(p,ib).sub(a);c.fromBufferAttribute(p,ic).sub(a);if(b.cross(c).lengthSq()===0){collapsed++;continue;}keep.push(ia,ib,ic);}
 if(!keep.length){g.dispose();throw new RangeError('Vessel dimensions collapse in render coordinates');}
 const remap=new Map(),positions=[],normals=[],uvs=[],indices=[];for(const old of keep){if(!remap.has(old)){remap.set(old,remap.size);positions.push(p.getX(old),p.getY(old),p.getZ(old));normals.push(n.getX(old),n.getY(old),n.getZ(old));uvs.push(uv.getX(old),uv.getY(old));}indices.push(remap.get(old));}
 const unused=p.count-remap.size,result=new T.BufferGeometry();result.setAttribute('position',new T.Float32BufferAttribute(positions,3));result.setAttribute('normal',new T.Float32BufferAttribute(normals,3));result.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));result.setIndex(indices);
 // Export the corrected buffers, rather than regenerating a primitive's bad poles.
 result.userData.vesselEnvelope={radiusM:radius,cylinderLengthM:length,radialSegments:segments,profileRows:rows,collapsedTrianglesRemoved:collapsed,unusedVerticesRemoved:unused,canonicalPoles:true,wallAndPressureQualified:false};g.dispose();return result;
}
