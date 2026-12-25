import * as T from 'three';

const cache=new Map();
/** Closed machined screw head with bevels and a blind hex socket, local positive Z is the tool face. */
export function socketHead(radius=.005,depth=.003,{driveRadius=.0018,driveDepth=.0018}={}){
 if(![radius,depth,driveRadius,driveDepth].every(Number.isFinite)||!(radius>driveRadius*1.5&&driveRadius>0&&depth>driveDepth&&driveDepth>0))throw new RangeError('Invalid socket-head dimensions');
 const key=[radius,depth,driveRadius,driveDepth].join('|');if(cache.has(key))return cache.get(key);
 const N=24,bevel=Math.min(radius*.07,depth*.12),positions=[],tri=(a,b,c)=>positions.push(...a,...b,...c),circle=(r,z)=>Array.from({length:N},(_,i)=>[r*Math.cos(i*2*Math.PI/N),r*Math.sin(i*2*Math.PI/N),z]),
  hex=z=>Array.from({length:N},(_,i)=>{const k=Math.floor(i/4),t=i%4/4,a=k*Math.PI/3,b=(k+1)*Math.PI/3;return[driveRadius*((1-t)*Math.cos(a)+t*Math.cos(b)),driveRadius*((1-t)*Math.sin(a)+t*Math.sin(b)),z];}),
  bottom=circle(radius-bevel,-depth/2),lower=circle(radius,-depth/2+bevel),upper=circle(radius,depth/2-bevel),top=circle(radius-bevel,depth/2),mouth=hex(depth/2),floor=hex(depth/2-driveDepth),
  connect=(a,b)=>{for(let i=0;i<N;i++){const j=(i+1)%N;tri(a[i],a[j],b[j]);tri(a[i],b[j],b[i]);}};
 connect(bottom,lower);connect(lower,upper);connect(upper,top);connect(top,mouth);connect(mouth,floor);
 for(let i=0;i<N;i++){const j=(i+1)%N;tri([0,0,-depth/2],bottom[j],bottom[i]);tri([0,0,depth/2-driveDepth],floor[i],floor[j]);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();g.userData.socketHead={radius,depth,driveRadius,driveDepth};cache.set(key,g);return g;
}
