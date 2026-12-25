import * as T from 'three';
import {bvToLinearRgb} from './StarColor.js';
export const STAR_DISTANCE_KM=1.5e6;

/** Packed catalogue directions, preserving the accepted base order and float maths.
 * An unmeasured B-V is neutral display white, never an invented colour index. */
export function starGeometry(buffer,limitMagnitude=Infinity){
 const view=new DataView(buffer),total=view.getUint32(0,true);
 if(total>200000||buffer.byteLength!==4+16*total)throw new RangeError('Invalid star catalogue payload');
 const all=new Float32Array(buffer,4,total*4);let count=total;
 if(Number.isFinite(limitMagnitude)){count=0;while(count<total&&all[count*4+2]<=limitMagnitude)count++;}
 const pos=new Float32Array(count*3),mag=new Float32Array(count),col=new Float32Array(count*3),rgb=[0,0,0],D=Math.PI/180;
 for(let i=0;i<count;i++){
  const ra=all[i*4]*D,dec=all[i*4+1]*D,bv=all[i*4+3];
  if(!Number.isFinite(ra)||!Number.isFinite(dec)||Math.abs(dec)>Math.PI/2+1e-7||!Number.isFinite(all[i*4+2]))throw new RangeError('Invalid star coordinates or magnitude');
  const cd=Math.cos(dec);pos[i*3]=cd*Math.cos(ra)*STAR_DISTANCE_KM;pos[i*3+1]=cd*Math.sin(ra)*STAR_DISTANCE_KM;pos[i*3+2]=Math.sin(dec)*STAR_DISTANCE_KM;mag[i]=all[i*4+2];
  if(Number.isFinite(bv))bvToLinearRgb(bv,rgb);else rgb[0]=rgb[1]=rgb[2]=1;
  col[i*3]=rgb[0];col[i*3+1]=rgb[1];col[i*3+2]=rgb[2];
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(pos,3));geometry.setAttribute('aMag',new T.BufferAttribute(mag,1));geometry.setAttribute('aColor',new T.BufferAttribute(col,3));geometry.boundingSphere=new T.Sphere(new T.Vector3(),STAR_DISTANCE_KM*1.01);
 return{geometry,count};
}

/** Read the actual draw viewport, including cube reflections and detector targets.
 * Shared by both catalogue materials; no per-frame vector allocation. */
export function updateStarViewport(renderer){
 renderer.getCurrentViewport(this.uniforms.uViewport.value);
 this.uniformsNeedUpdate=true;
}
