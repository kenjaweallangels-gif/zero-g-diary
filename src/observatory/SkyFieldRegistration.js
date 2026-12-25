import * as T from 'three';
import {fieldOffsets} from './DsoProjection.js';
const D=Math.PI/180;

/** Load-time homogeneous TAN image basis: bottom-left UV -> an unnormalised ICRF ray.
 * Published AVM offsets retain their rotation, asymmetric bounds and reference pixel.
 * Ordinary square plates are north-up/east-left. This does not infer missing WCS. */
export function skyFieldBasis(record){
 if(!Number.isFinite(record.ra)||!Number.isFinite(record.dec)||Math.abs(record.dec)>90)throw new RangeError('Invalid sky field centre');
 const ra=record.ra*D,dec=record.dec*D,c=new T.Vector3(Math.cos(dec)*Math.cos(ra),Math.cos(dec)*Math.sin(ra),Math.sin(dec)),
  east=new T.Vector3(-Math.sin(ra),Math.cos(ra),0),north=new T.Vector3().crossVectors(c,east);
 let offsets=fieldOffsets(record);
 if(!offsets){
  if(!Number.isFinite(record.size_arcmin)||record.size_arcmin<=0||record.size_arcmin>=10800)throw new RangeError('Invalid TAN field width');
  const e=Math.tan(record.size_arcmin*D/120);offsets=[[e,-e],[-e,-e],[-e,e],[e,e]];
 }
 if(offsets.flat().some(v=>!Number.isFinite(v)))throw new RangeError('Invalid sky field plate');
 const origin=c.clone().addScaledVector(east,offsets[0][0]).addScaledVector(north,offsets[0][1]),
  u=east.clone().multiplyScalar(offsets[1][0]-offsets[0][0]).addScaledVector(north,offsets[1][1]-offsets[0][1]),
  v=east.clone().multiplyScalar(offsets[3][0]-offsets[0][0]).addScaledVector(north,offsets[3][1]-offsets[0][1]),
  basis=new T.Matrix3().set(u.x,v.x,origin.x,u.y,v.y,origin.y,u.z,v.z,origin.z);
 if(Math.abs(basis.determinant())<1e-20)throw new RangeError('Degenerate sky field plate');return basis;
}

/** Exact projective registration, including different centres/rotations/extent.
 * Allocate once when a field pair loads, never every render frame. */
export function registeredSkyFieldTransform(from,to){
 return skyFieldBasis(to).invert().multiply(skyFieldBasis(from));
}
