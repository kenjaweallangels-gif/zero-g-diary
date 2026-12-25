import * as T from 'three';

const bounds=m=>{m.updateMatrix();m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);};

/** Selected sheet edges meet actual frame faces and clear existing corner shoes.
 * Ordinary callers retain their old rectangular plate and interfaces. */
export function fittedBayBackplateOutline(g,ports){
 const named=name=>g.children.filter(m=>m.name===name).map(bounds),uprights=named('Returned load frame upright'),cross=named('Closed cross-frame section'),shoes=named('Frame attachment shoe');
 if(uprights.length!==2||cross.length!==2||shoes.length!==4)throw new Error('Fitted sheet requires its actual complete frame');
 const right=Math.max(...uprights.map(b=>b.min.x)),left=Math.min(...uprights.map(b=>b.max.x)),top=Math.max(...cross.map(b=>b.min.y)),bottom=Math.min(...cross.map(b=>b.max.y)),cutR=Math.min(...shoes.filter(b=>b.min.x>0).map(b=>b.min.x)),cutL=Math.max(...shoes.filter(b=>b.max.x<0).map(b=>b.max.x)),cutT=Math.min(...shoes.filter(b=>b.min.y>0).map(b=>b.min.y)),cutB=Math.max(...shoes.filter(b=>b.max.y<0).map(b=>b.max.y));
 if(!(left<cutL&&cutL<cutR&&cutR<right&&bottom<cutB&&cutB<cutT&&cutT<top))throw new Error('Invalid actual mounting-sheet clearances');
 for(const p of ports){if(!(p.x-p.r>left&&p.x+p.r<right&&p.y-p.r>bottom&&p.y+p.r<top))throw new Error('Port exceeds fitted mounting-sheet edge');for(const[x,y]of[[cutL,cutB],[cutL,cutT],[cutR,cutB],[cutR,cutT]]){const dx=x<0?Math.max(p.x-x,0):Math.max(x-p.x,0),dy=y<0?Math.max(p.y-y,0):Math.max(y-p.y,0);if(Math.hypot(dx,dy)<=p.r)throw new Error('Port intersects a retained mounting-shoe clearance');}}
 return[[cutL,bottom],[cutR,bottom],[cutR,cutB],[right,cutB],[right,cutT],[cutR,cutT],[cutR,top],[cutL,top],[cutL,cutT],[left,cutT],[left,cutB],[cutL,cutB]];
}

/** Remove old plenum material outside the actual duct cell or inside its backing
 * sheet; retain its front and inner-opening planes. No force/seal qualification. */
export function fittedFanPlenumBox(g,p,size){
 const old=new T.Box3(new T.Vector3(...p).addScaledVector(new T.Vector3(...size),-.5),new T.Vector3(...p).addScaledVector(new T.Vector3(...size),.5)),named=name=>g.children.filter(m=>m.name===name).map(bounds),sides=named('Duct plenum closed side wall'),headers=named('Duct plenum returned header wall'),plate=g.userData.backplate;
 if(sides.length!==2||headers.length!==2||!plate)throw new Error('Fitted plenum requires actual closed duct/frame material');
 const minX=Math.min(...sides.map(b=>b.max.x)),maxX=Math.max(...sides.map(b=>b.min.x)),minY=Math.min(...headers.map(b=>b.max.y)),maxY=Math.max(...headers.map(b=>b.min.y));old.min.x=Math.max(old.min.x,minX);old.max.x=Math.min(old.max.x,maxX);old.min.y=Math.max(old.min.y,minY);old.max.y=Math.min(old.max.y,maxY);old.min.z=Math.max(old.min.z,bounds(plate).max.z);if(old.isEmpty())throw new Error('Fitted plenum has no retained material');return{position:old.getCenter(new T.Vector3()).toArray(),size:old.getSize(new T.Vector3()).toArray()};
}
