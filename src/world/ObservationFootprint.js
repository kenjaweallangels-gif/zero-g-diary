/** Visible intersection of an optical ray with the spherical map datum, kilometres.
 * Inputs share one render frame; inverseOrientation maps its axes into the texture's body frame.
 * Scalar math and a caller-owned result keep the per-frame path allocation free. */
export function raySurfaceFootprint(origin, direction, centre, inverseOrientation, radius, out) {
  const ox=origin.x-centre.x, oy=origin.y-centre.y, oz=origin.z-centre.z;
  const dx=direction.x,dy=direction.y,dz=direction.z;
  const a=dx*dx+dy*dy+dz*dz;
  if(!(a>1e-20))return false;
  const b=ox*dx+oy*dy+oz*dz;
  const length=Math.hypot(ox,oy,oz), c=(length-radius)*(length+radius);
  const discriminant=b*b-a*c;
  if(discriminant<0)return false;
  const root=Math.sqrt(discriminant);
  let distance=(-b-root)/a;
  if(distance<0)distance=(-b+root)/a;
  if(!(distance>=0&&Number.isFinite(distance)))return false;
  const px=(ox+dx*distance)/radius,py=(oy+dy*distance)/radius,pz=(oz+dz*distance)/radius;
  const q=inverseOrientation;
  // Quaternion-vector rotation, matching THREE.Vector3.applyQuaternion without a temporary vector.
  const tx=2*(q.y*pz-q.z*py),ty=2*(q.z*px-q.x*pz),tz=2*(q.x*py-q.y*px);
  const x=px+q.w*tx+q.y*tz-q.z*ty;
  const y=py+q.w*ty+q.z*tx-q.x*tz;
  const z=pz+q.w*tz+q.x*ty-q.y*tx;
  out.lat=Math.asin(Math.max(-1,Math.min(1,y)))*180/Math.PI;
  out.lon=Math.atan2(-z,x)*180/Math.PI;
  out.rangeKm=distance*Math.sqrt(a);
  out.tileId=surfaceTileId(out.lat,out.lon);
  return true;
}

/** The real source tiles are 5° equirectangular cells, west-to-east and north-to-south. */
export function surfaceTileId(lat,lon) {
  const column=((Math.floor((lon+180)/5)%72)+72)%72;
  const row=Math.max(0,Math.min(35,Math.floor((90-lat)/5)));
  return row*100+column;
}
