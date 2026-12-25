/** Cold convex half-plane clipping. Input triangles must be finite CCW 2D
 * polygons. No geometric inflation: returned fragments follow original edges. */
export function planarTriangleOverlap(a,b){
 let polygon=a.map(p=>[p[0],p[1]]);
 for(let edge=0;edge<3&&polygon.length;edge++){
  const p=b[edge],q=b[(edge+1)%3],side=v=>(q[0]-p[0])*(v[1]-p[1])-(q[1]-p[1])*(v[0]-p[0]),next=[];let u=polygon.at(-1),du=side(u);
  for(const v of polygon){const dv=side(v);if((du>=0)!==(dv>=0)){const t=du/(du-dv);if(!Number.isFinite(t))throw new RangeError('Unresolved planar clipping');next.push([u[0]+t*(v[0]-u[0]),u[1]+t*(v[1]-u[1])]);}if(dv>=0)next.push([v[0],v[1]]);u=v;du=dv;}polygon=next;
 }return polygon;
}
export function planarPolygonArea(polygon){if(polygon.length<3)return 0;const o=polygon[0];let sum=0;for(let i=1;i+1<polygon.length;i++)sum+=((polygon[i][0]-o[0])*(polygon[i+1][1]-o[1])-(polygon[i][1]-o[1])*(polygon[i+1][0]-o[0]))/2;return sum;}
