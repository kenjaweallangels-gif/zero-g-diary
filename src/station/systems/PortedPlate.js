import * as T from 'three';

/** Closed pad/plate volume with actual through bores, local XY and centred in Z. */
export function portedPlate(width,height,depth,ports,{radius=.003,curveSegments=16}={}){
 if(![width,height,depth,radius].every(Number.isFinite)||!(depth>0&&radius>=0&&width>2*radius&&height>2*radius)||!Number.isInteger(curveSegments)||curveSegments<3)throw new RangeError('Invalid plate envelope');
 const shape=new T.Shape(),x=width/2,y=height/2,r=radius;
 if(r===0){shape.moveTo(-x,-y);shape.lineTo(x,-y);shape.lineTo(x,y);shape.lineTo(-x,y);shape.closePath();}
 else{shape.moveTo(-x+r,-y);shape.lineTo(x-r,-y);shape.quadraticCurveTo(x,-y,x,-y+r);shape.lineTo(x,y-r);shape.quadraticCurveTo(x,y,x-r,y);shape.lineTo(-x+r,y);shape.quadraticCurveTo(-x,y,-x,y-r);shape.lineTo(-x,-y+r);shape.quadraticCurveTo(-x,-y,-x+r,-y);}
 for(let i=0;i<ports.length;i++){const p=ports[i];if(![p.x,p.y,p.r].every(Number.isFinite)||!(p.r>0&&Math.abs(p.x)+p.r<x-r&&Math.abs(p.y)+p.r<y-r))throw new RangeError('Port needs retained plate edges');for(let j=0;j<i;j++)if(Math.hypot(p.x-ports[j].x,p.y-ports[j].y)<=p.r+ports[j].r)throw new RangeError('Plate bores must stay separate');const hole=new T.Path();hole.absarc(p.x,p.y,p.r,0,Math.PI*2,true);shape.holes.push(hole);}
 const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments});geometry.translate(0,0,-depth/2);geometry.userData.portedPlate={width,height,depth,ports:ports.map(p=>({...p}))};return geometry;
}
