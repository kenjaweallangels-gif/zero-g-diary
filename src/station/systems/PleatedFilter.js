import * as T from 'three';

/** Closed ideal pleated sheet cut to a circular cartridge. Actual sheet thickness
 * and continuous pleats, rather than a flat photograph of a filter. Not fibre CFD. */
export function pleatedFilter(radius=.138,depth=.018,sheet=.0006,pleats=18){
 if(!(radius>0&&depth>sheet&&sheet>0&&Number.isInteger(pleats)&&pleats>=3))throw new RangeError('Invalid pleated filter');
 const points=[],positions=[],uv=[],count=pleats*2;
 for(let i=0;i<=count;i++){
  const x=-radius+2*radius*i/count,y=Math.sqrt(Math.max(0,radius*radius-x*x)),z=(i%2?1:-1)*depth/2;
  points.push([[x,-y,z],[x,y,z]]);
 }
 const tri=(a,b,c)=>{const cross=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a));if(cross.lengthSq()<1e-20)return;for(const p of [a,b,c]){positions.push(...p.toArray());uv.push(p.x/(2*radius)+.5,p.y/(2*radius)+.5);}};
 const point=(p,offset)=>new T.Vector3(p[0],p[1],p[2]+offset);
 for(let i=0;i<count;i++){
  const [a,b]=points[i],[c,d]=points[i+1];
  for(const side of [-1,1]){
   const A=point(a,side*sheet/2),B=point(b,side*sheet/2),C=point(c,side*sheet/2),D=point(d,side*sheet/2);
   if(side>0){tri(A,C,D);tri(A,D,B);}else{tri(A,D,C);tri(A,B,D);}
  }
  for(const [p,q]of [[a,c],[d,b]]){
   const A=point(p,-sheet/2),B=point(q,-sheet/2),C=point(q,sheet/2),D=point(p,sheet/2);tri(A,B,C);tri(A,C,D);
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();g.userData.pleatedFilter={radius,depth,sheet,pleats};return g;
}
