import * as T from 'three';
const D=Math.PI/180;

/** Actual AVM TAN camera plate. Fractional image coordinates use bottom-left
 * origin; published reference dimensions/pixels are preserved through simple LOD resizing. */
export function fieldOffsets(record){
 if(!record.avm)return null;
 const a=record.avm,c=Math.cos(a.rotationDeg*D),s=Math.sin(a.rotationDeg*D),result=[];
 for(const [u,v]of [[0,0],[1,0],[1,1],[0,1]]){
  const x=u*a.referenceDimensions[0]-a.referencePixel[0],y=v*a.referenceDimensions[1]-a.referencePixel[1],
   east=(a.scaleDegPerPixel[0]*c*x-a.scaleDegPerPixel[1]*s*y)*D,
   north=(a.scaleDegPerPixel[0]*s*x+a.scaleDegPerPixel[1]*c*y)*D;
  result.push([east,north]);
 }
 return result;
}

export function archiveFieldGeometry(record){
 const offsets=fieldOffsets(record);if(!offsets)return new T.PlaneGeometry(1,1);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(offsets.flatMap(([e,n])=>[-e,n,0]),3));
 g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g;
}
