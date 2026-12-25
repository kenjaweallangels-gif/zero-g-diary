/** Nearest positive sphere intersection along the actual optical ray; all lengths are kilometres.
 * Terrain and cloud top heights are not resolved here. A catalogue target does not determine focus range. */
function surfaceDistance(origin,direction,centre,radius) {
  const x=origin.x-centre.x,y=origin.y-centre.y,z=origin.z-centre.z;
  const b=x*direction.x+y*direction.y+z*direction.z,c=x*x+y*y+z*z-radius*radius;
  const disc=b*b-c;if(disc<0)return Infinity;
  const root=Math.sqrt(disc),near=-b-root,far=-b+root;
  return near>1e-6?near:far>1e-6?far:Infinity;
}
export function opticalSurfaceRange(origin,direction,earthCentre,moonCentre) {
  return Math.min(surfaceDistance(origin,direction,earthCentre,6371),surfaceDistance(origin,direction,moonCentre,1737.4));
}
