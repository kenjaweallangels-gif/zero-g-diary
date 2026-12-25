import * as T from 'three';

/** Closed metal volume of an open-backed formed cover, not a solid equipment block.
 * Metres. The front sheet, bend, return walls and their exposed rear edges form one shell.
 * Gauge/radii are authored future hardware; no structural/manufacturing qualification. */
export function formedCover(width,height,depth,{sheet=.002,radius=.012,ports=[],cutouts=[]}={}){
 if(![width,height,depth,sheet,radius].every(Number.isFinite)||!(sheet>0&&width>2*radius&&height>2*radius&&radius>sheet&&depth>sheet))throw new RangeError('Invalid formed cover envelope');
 for(const p of ports)if(![p.x,p.y,p.r].every(Number.isFinite)||p.r<=0||Math.abs(p.x)+p.r>=width/2-radius||Math.abs(p.y)+p.r>=height/2-radius)throw new RangeError('Port must clear the cover bend');
 for(let i=0;i<ports.length;i++)for(let j=0;j<i;j++)if(Math.hypot(ports[i].x-ports[j].x,ports[i].y-ports[j].y)<=ports[i].r+ports[j].r+sheet)throw new RangeError('Ports need a retained sheet ligament');
 for(let i=0;i<cutouts.length;i++){
  const c=cutouts[i];if(![c.x,c.y,c.width,c.height,c.radius].every(Number.isFinite)||c.radius<=0||c.width<=2*c.radius||c.height<=2*c.radius||Math.abs(c.x)+c.width/2>=width/2-radius||Math.abs(c.y)+c.height/2>=height/2-radius)throw new RangeError('Rounded cutout must clear the cover bend');
  for(const p of ports){const x=Math.abs(p.x-c.x)-(c.width/2-c.radius),y=Math.abs(p.y-c.y)-(c.height/2-c.radius),distance=Math.hypot(Math.max(x,0),Math.max(y,0))+Math.min(Math.max(x,y),0)-c.radius;if(distance<=p.r+sheet)throw new RangeError('Cutout and bore need a retained sheet ligament');}
  for(let j=0;j<i;j++){const d=cutouts[j];if(Math.abs(c.x-d.x)<(c.width+d.width)/2+sheet&&Math.abs(c.y-d.y)<(c.height+d.height)/2+sheet)throw new RangeError('Cutouts need a retained sheet ligament');}
 }
 const positions=[],normals=[],bevel=Math.min(.0006,sheet/4),front=depth/2,back=-depth/2;
 const loop=(w,h,r,z)=>{
  const points=[];for(let corner=0;corner<4;corner++){
   const cx=(corner===0||corner===3?1:-1)*(w/2-r),cy=(corner<2?1:-1)*(h/2-r);
   for(let step=0;step<=8;step++){const a=corner*Math.PI/2+step*Math.PI/16;points.push([cx+r*Math.cos(a),cy+r*Math.sin(a),z]);}
  }return points;
 };
 const outerFront=loop(width-2*bevel,height-2*bevel,radius-bevel,front),outerBend=loop(width,height,radius,front-bevel),outerBack=loop(width,height,radius,back),
  innerBack=loop(width-2*sheet,height-2*sheet,radius-sheet,back),innerFront=loop(width-2*sheet,height-2*sheet,radius-sheet,front-sheet);
 const triangle=(a,b,c,na,nb=na,nc=na)=>{
  positions.push(...a,...b,...c);
  if(na){normals.push(...na,...nb,...nc);return;}
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],
   nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,length=Math.hypot(nx,ny,nz);
  for(let i=0;i<3;i++)normals.push(nx/length,ny/length,nz/length);
 };
 // Smooth the intended circular wall, not the flat sheet or a physical flange edge.
 // Non-indexed face normals otherwise make every corner/port segment flash as a separate facet.
 const wall=outerBack.map((_,i)=>{const a=Math.floor(i/9)*Math.PI/2+i%9*Math.PI/16;return[Math.cos(a),Math.sin(a),0];}),
  chamfer=wall.map(n=>[n[0]*Math.SQRT1_2,n[1]*Math.SQRT1_2,Math.SQRT1_2]),inner=wall.map(n=>[-n[0],-n[1],0]);
 const join=(a,b,N=null)=>{for(let i=0;i<a.length;i++){const j=(i+1)%a.length,ni=N?.[i],nj=N?.[j];triangle(a[i],b[i],b[j],ni,ni,nj);triangle(a[i],b[j],a[j],ni,nj,nj);}};
 if(ports.length||cutouts.length){
  const holes=ports.map(p=>Array.from({length:32},(_,i)=>{const a=-i*Math.PI/16;return[p.x+p.r*Math.cos(a),p.y+p.r*Math.sin(a),front];}));
  const holeNormals=holes.map(()=>Array.from({length:32},(_,i)=>[-Math.cos(-i*Math.PI/16),-Math.sin(-i*Math.PI/16),0]));
  for(const c of cutouts){holes.push(loop(c.width,c.height,c.radius,front).map(p=>[p[0]+c.x,p[1]+c.y,p[2]]).reverse());holeNormals.push(loop(c.width,c.height,c.radius,front).map((_,i)=>{const a=Math.floor(i/9)*Math.PI/2+i%9*Math.PI/16;return[-Math.cos(a),-Math.sin(a),0];}).reverse());}
  const face=(outer,z,sign)=>{
   const contour=outer.map(p=>new T.Vector2(p[0],p[1])),cuts=holes.map(h=>h.map(p=>new T.Vector2(p[0],p[1]))),points=[...contour,...cuts.flat()];
   for(const indices of T.ShapeUtils.triangulateShape(contour,cuts)){let[a,b,c]=indices.map(i=>[points[i].x,points[i].y,z]);if(((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*sign<0)[b,c]=[c,b];triangle(a,b,c);}
  };
  face(outerFront,front,1);face(innerFront,front-sheet,-1);
  for(let i=0;i<holes.length;i++){const hole=holes[i];join(hole,hole.map(p=>[p[0],p[1],front-sheet]),holeNormals[i]);}
 }else for(let i=0;i<outerFront.length;i++){const j=(i+1)%outerFront.length;triangle([0,0,front],outerFront[i],outerFront[j]);triangle([0,0,front-sheet],innerFront[j],innerFront[i]);}
 join(outerFront,outerBend,chamfer);join(outerBend,outerBack,wall);join(outerBack,innerBack);join(innerBack,innerFront,inner);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(positions.flatMap((_,i)=>i%3===0?[positions[i]/width+.5,positions[i+1]/height+.5]:[]),2));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geometry.userData.formedCover={width,height,depth,sheet,radius,edgeBevel:bevel,ports:ports.map(p=>({...p})),...(cutouts.length?{cutouts:cutouts.map(c=>({...c}))}:{}),normalModel:'Smooth circular walls/ports; flat sheet and hard chamfer/rear edges'};return geometry;
}
