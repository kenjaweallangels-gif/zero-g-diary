import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
/** Return both angular cut faces of a partial revolved closed section. */
export function closedLathe(profile,segments,start=0,length=Math.PI*2){
  const g=new THREE.LatheGeometry(profile,segments,start,length);if(length>=Math.PI*2-1e-8)return g;
  const parts=[g],shape=new THREE.Shape(profile);
  for(const [angle,reverse]of [[start,false],[start+length,true]]){
    const cap=new THREE.ShapeGeometry(shape),p=cap.attributes.position;
    for(let i=0;i<p.count;i++){const r=p.getX(i),y=p.getY(i);p.setXYZ(i,r*Math.sin(angle),y,r*Math.cos(angle));}
    if(reverse){const idx=cap.index.array;for(let i=0;i<idx.length;i+=3){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t;}}
    cap.computeVertexNormals();parts.push(cap);
  }
  const result=mergeGeometries(parts);for(const part of parts)part.dispose();return result;
}
