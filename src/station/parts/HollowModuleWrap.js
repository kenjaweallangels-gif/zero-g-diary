import * as T from 'three';
import {tubeAt,TEX_M} from './Builder.js';

/** Retain the exact authored outer cylinder/frustum, but close only its material rim.
 * A capped solid cylinder puts an opaque disc across the whole cabin. Default4mm
 * jacket or explicit film thickness is authored geometry, not a thermal/strength
 * model. The optional UV flag retains printed band coordinates without rescaling. */
export function hollowModuleWrap(c,dir,radius,length,segments=48,{thickness=.004,rTop=radius,owner=null,kind='blanket',uv:uvScale=true}={}){
 if(![...c.toArray(),...dir.toArray(),radius,rTop,length,thickness].every(Number.isFinite)||dir.lengthSq()<1e-12||Math.min(radius,rTop)<=thickness||thickness<=0||length<=0||!Number.isInteger(segments)||segments<3)throw Error('Invalid hollow module wrap');
 const outer=tubeAt(c,dir,radius,length,segments,{rTop,open:true,uv:uvScale}),p=outer.attributes.position,n=outer.attributes.normal,tex=outer.attributes.uv,count=p.count,N=outer.parameters.radialSegments,pos=[...p.array],norm=[...n.array],uv=[...tex.array],indices=[...outer.index.array],axis=dir.clone().normalize(),radialOffset=thickness/Math.hypot(1,(rTop-radius)/length);
 const point=new T.Vector3(),normal=new T.Vector3(),u=new T.Vector3().crossVectors(axis,Math.abs(axis.y)<.9?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize(),v=new T.Vector3().crossVectors(axis,u);
 for(let i=0;i<count;i++){point.fromBufferAttribute(p,i);normal.fromBufferAttribute(n,i);point.addScaledVector(normal,-thickness);pos.push(...point.toArray());norm.push(-normal.x,-normal.y,-normal.z);const ri=i<=N?rTop:radius;uv.push(tex.getX(i)*(ri-radialOffset)/ri,tex.getY(i));}
 for(let i=0;i<outer.index.count;i+=3)indices.push(count+outer.index.getX(i),count+outer.index.getX(i+2),count+outer.index.getX(i+1));
 const cross=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 for(const [row,sign]of [[0,1],[N+1,-1]])for(let i=0;i<N;i++){
  const ids=[row+i,row+i+1,count+row+i+1,count+row+i],base=pos.length/3;
  for(const id of ids){point.fromArray(pos,id*3);pos.push(...point.toArray());norm.push(axis.x*sign,axis.y*sign,axis.z*sign);point.sub(c);uv.push(point.dot(u)/TEX_M,point.dot(v)/TEX_M);}
  // A normal-offset cone has oblique material rims. Keep the exact old cylinder
  // normals, but give tapered rim faces their own actual geometric normal.
  if(rTop!==radius){point.fromArray(pos,base*3);a.fromArray(pos,(base+1)*3).sub(point);b.fromArray(pos,(base+2)*3).sub(point);normal.crossVectors(a,b).normalize();if(normal.dot(axis)*sign<0)normal.negate();for(let j=0;j<4;j++)norm.splice((base+j)*3,3,...normal.toArray());}
  for(const tri of [[0,1,2],[0,2,3]]){point.fromArray(pos,(base+tri[0])*3);a.fromArray(pos,(base+tri[1])*3).sub(point);b.fromArray(pos,(base+tri[2])*3).sub(point);cross.crossVectors(a,b);const ids=cross.dot(axis)*sign<0?[tri[0],tri[2],tri[1]]:tri;indices.push(...ids.map(j=>base+j));}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();g.userData.hollowWrap={owner,kind,centre:c.toArray(),axis:axis.toArray(),radiusM:radius,radiusTopM:rTop,lengthM:length,radialThicknessM:radialOffset,normalOffsetM:thickness,outerVertexCount:count,outerIndexCount:outer.index.count,segments:N,authored:true,thermalQualified:false,structuralQualified:false};outer.dispose();return g;
}
