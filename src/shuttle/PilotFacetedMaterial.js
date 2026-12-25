const TAU=2*Math.PI;
const distance2=(x,y,a,b)=>{
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
 return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
};
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const between=(a,b,c)=>Math.min(a,b)<=c&&c<=Math.max(a,b);
function intersect(a,b,c,d){
 const x=cross(a,b,c),y=cross(a,b,d),u=cross(c,d,a),v=cross(c,d,b);
 return (x*y<0&&u*v<0)||[[x,a,b,c],[y,a,b,d],[u,c,d,a],[v,c,d,b]].some(([z,p,q,r])=>z===0&&between(p[0],q[0],r[0])&&between(p[1],q[1],r[1]));
}

/** Cold authored-material classification for a coaxial faceted closed profile.
 * The supplied triangle snapshot must cover every canonical quad exactly once
 * with either diagonal, with each vertex inside an explicit uncertainty ball.
 * The uncertainty band is never called void/material. This does not classify
 * other objects, connected gas, physical coatings, deformation or live seals.
 * Arrays/maps allocated here belong only in CPU authoring/QA tools. */
export class PilotFacetedMaterial{
 #profile;#normals;#shift;#band;#id;#registration;#triangles=[];
 constructor({id,profile,facets,phaseRad=0,shiftZ=0,vertexToleranceM,geometry}={}){
  if(typeof id!=='string'||!id||!Array.isArray(profile)||profile.length<3||profile.length>256||!Number.isInteger(facets)||facets<3||facets>256||!Number.isFinite(phaseRad)||Math.abs(phaseRad)>TAU||!Number.isFinite(shiftZ)||!Number.isFinite(vertexToleranceM)||vertexToleranceM<=0||vertexToleranceM>1e-3)throw new RangeError('Explicit closed faceted profile, finite phase and registration tolerance required');
  const p=profile.map(v=>{if(!Array.isArray(v)||v.length!==2||v.some(x=>!Number.isFinite(x))||v[0]<=0)throw new RangeError('Positive finite apothems and finite axial coordinates required');return [...v];});
  if(p[0][0]===p.at(-1)[0]&&p[0][1]===p.at(-1)[1])p.pop();
  const n=p.length;
  if(n<3)throw new RangeError('Degenerate profile');
  const scale=Math.max(1,Math.abs(shiftZ),...p.flat().map(Math.abs),...p.map(([r,z])=>Math.max(r/Math.cos(Math.PI/facets),Math.abs(z+shiftZ))));
  if(scale>1e6||vertexToleranceM<64*Number.EPSILON*scale)throw new RangeError('Unrepresentable registration tolerance');
  if(Math.abs(p.reduce((sum,a,i)=>{const b=p[(i+1)%n];return sum+a[0]*b[1]-a[1]*b[0];},0))<=2*vertexToleranceM**2)throw new RangeError('Degenerate profile area');
  for(let i=0;i<n;i++){
   if(Math.hypot(p[i][0]-p[(i+1)%n][0],p[i][1]-p[(i+1)%n][1])<=2*vertexToleranceM)throw new RangeError('Unresolved profile edge');
   for(let j=i+1;j<n;j++)if(j!==i+1&&!(i===0&&j===n-1)&&intersect(p[i],p[(i+1)%n],p[j],p[(j+1)%n]))throw new RangeError('Self-intersecting profile');
  }
  this.#id=id;this.#profile=p;this.#shift=shiftZ;this.#band=vertexToleranceM;
  this.#normals=Array.from({length:facets},(_,i)=>[Math.cos(i*TAU/facets+phaseRad),Math.sin(i*TAU/facets+phaseRad)]);
  const position=geometry?.getAttribute?.('position'),index=geometry?.index,count=index?.count??position?.count;
  if(!position||position.itemSize!==3||count!==6*facets*n||geometry.drawRange.start!==0||geometry.drawRange.count<count)throw new RangeError('Complete canonical face coverage required');
  const vertices=[],buckets=new Map(),cell=v=>v.map(x=>Math.floor(x/vertexToleranceM)),key=v=>v.join(',');
  for(let j=0;j<facets;j++)for(const [r,z]of p){
   const angle=(j+.5)*TAU/facets+phaseRad,radius=r/Math.cos(Math.PI/facets),v=[radius*Math.cos(angle),radius*Math.sin(angle),z+shiftZ],id=vertices.length,k=key(cell(v));
   vertices.push(v);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(id);
  }
  const mapped=new Map(),faces=Array.from({length:facets*n},()=>[]);let maximumVertexErrorM=0;
  const mapVertex=i=>{
   if(mapped.has(i))return mapped.get(i);
   if(!Number.isInteger(i)||i<0||i>=position.count)throw new RangeError('Invalid triangle index');
   const v=[position.getX(i),position.getY(i),position.getZ(i)];if(v.some(x=>!Number.isFinite(x)))throw new RangeError('Nonfinite vertex');
   const c=cell(v),found=[];
   for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(const k of buckets.get(key([c[0]+x,c[1]+y,c[2]+z]))||[]){
    const d=Math.hypot(...v.map((a,i)=>a-vertices[k][i]));if(d<=vertexToleranceM)found.push([k,d]);
   }
   if(found.length!==1)throw new RangeError('Missing or ambiguous canonical vertex');
   maximumVertexErrorM=Math.max(maximumVertexErrorM,found[0][1]);mapped.set(i,found[0][0]);return found[0][0];
  };
  for(let t=0;t<count;t+=3){
   const ids=[0,1,2].map(k=>mapVertex(index?index.getX(t+k):t+k));if(new Set(ids).size!==3)throw new RangeError('Degenerate registered triangle');
   const j0=Math.floor(ids[0]/n),k0=ids[0]%n,matches=[];
   for(const j of[j0,(j0+facets-1)%facets])for(const k of[k0,(k0+n-1)%n]){
    const quad=[j*n+k,((j+1)%facets)*n+k,((j+1)%facets)*n+(k+1)%n,j*n+(k+1)%n];
    if(ids.every(i=>quad.includes(i)))matches.push({face:j*n+k,mask:ids.reduce((mask,i)=>mask|(1<<quad.indexOf(i)),0)});
   }
   if(matches.length!==1)throw new RangeError('Triangle crosses canonical faces');
   faces[matches[0].face].push(matches[0].mask);
   const face=matches[0].face,edge=face%n;
   this.#triangles.push({sourceTriangle:t/3,facet:Math.floor(face/n),profileEdge:edge,parameter:ids.map(id=>id%n===edge?0:1),vertices:[0,1,2].map(k=>{const i=index?index.getX(t+k):t+k;return[position.getX(i),position.getY(i),position.getZ(i)];})});
  }
  for(const pair of faces)if(pair.length!==2||(pair[0]|pair[1])!==15||![5,10].includes(pair[0]&pair[1]))throw new RangeError('Duplicate or missing canonical face triangle');
  this.#registration=Object.freeze({id,facets,phaseRad,profileEdges:n,triangles:count/3,registeredQuads:faces.length,maximumVertexErrorM,vertexToleranceM,model:'registered-authored-faceted-material',physicalQualified:false});
 }
 get registration(){return this.#registration;}
 /** Cold copied authoring data; edits cannot change this registered snapshot. */
 writeSnapshot(){return{registration:this.#registration,profile:this.#profile.map(([r,z])=>[r,z+this.#shift]),triangles:this.#triangles.map(t=>({...t,parameter:[...t.parameter],vertices:t.vertices.map(v=>[...v])}))};}
 classify(point){
  if(!Array.isArray(point)||point.length!==3||point.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))throw new RangeError('Finite port-frame point within the supported coordinate range required');
  const [x,y,z]=point,radial=Math.max(...this.#normals.map(([a,b])=>a*x+b*y)),axial=z-this.#shift,p=this.#profile;let distance=Infinity,inside=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
   const a=p[j],b=p[i];distance=Math.min(distance,distance2(radial,axial,a,b));
   if((a[1]>axial)!==(b[1]>axial)&&radial<(b[0]-a[0])*(axial-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return{id:this.#id,classification:distance<=this.#band?'boundary-band':inside?'material':'outside',canonicalBoundaryDistanceLowerM:distance,uncertaintyM:this.#band};
 }
}

/** Outside the supplied union never implies connected gas or domain closure. */
export function classifyMaterialUnion(materials,point){
 const classifications=materials.map(m=>m.classify(point)),material=classifications.filter(c=>c.classification==='material').map(c=>c.id),boundary=classifications.filter(c=>c.classification==='boundary-band').map(c=>c.id);
 return{classification:material.length?'material':boundary.length?'boundary-band':'outside-selected-materials',material,boundary,gasQualified:false};
}

const triangleArea=([a,b,c])=>{
 const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
 return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
};
/** Partition an actual triangle at an axial contact uncertainty band. The
 * output is geometry only: the caller must qualify the meaning of each side.
 * It never edits the source mesh or treats the middle band as an open area. */
export function splitMaterialTriangleAtZ(vertices,lowerM,upperM){
 if(!Array.isArray(vertices)||vertices.length!==3||vertices.some(v=>!Array.isArray(v)||v.length!==3||v.some(x=>!Number.isFinite(x)))||!Number.isFinite(lowerM)||!Number.isFinite(upperM)||!(lowerM<upperM))throw new RangeError('Finite triangle and nonempty axial uncertainty band required');
 const source=vertices.map(v=>[...v]),sourceAreaM2=triangleArea(source);
 if(!Number.isFinite(sourceAreaM2)||sourceAreaM2<=0)throw new RangeError('Nondegenerate finite triangle required');
 const clip=(polygon,z,above)=>{
  const result=[];if(!polygon.length)return result;
  let prev=polygon.at(-1),prevIn=above?prev[2]>=z:prev[2]<=z;
  for(const next of polygon){
   const nextIn=above?next[2]>=z:next[2]<=z;
   if(nextIn!==prevIn){const t=(z-prev[2])/(next[2]-prev[2]);result.push([prev[0]+t*(next[0]-prev[0]),prev[1]+t*(next[1]-prev[1]),z]);}
   if(nextIn)result.push([...next]);prev=next;prevIn=nextIn;
  }
  return result;
 };
 const polygons={below:[],band:[],above:[]};
 if(source.every(v=>v[2]===source[0][2]))polygons[source[0][2]<lowerM?'below':source[0][2]>upperM?'above':'band']=source;
 else{polygons.below=clip(source,lowerM,false);polygons.band=clip(clip(source,lowerM,true),upperM,false);polygons.above=clip(source,upperM,true);}
 const regions={};let sum=0;
 for(const[name,p]of Object.entries(polygons)){
  const triangles=[];let areaM2=0;
  for(let i=1;i+1<p.length;i++){const triangle=[p[0],p[i],p[i+1]],area=triangleArea(triangle);if(area>0){triangles.push(triangle);areaM2+=area;}}
  regions[name]={triangles,areaM2};sum+=areaM2;
 }
 const residualM2=sum-sourceAreaM2;
 if(!Number.isFinite(sum)||Math.abs(residualM2)>1e-10*sourceAreaM2)throw new RangeError('Unrepresentable triangle partition');
 return{sourceAreaM2,lowerM,upperM,regions,areaResidualM2:residualM2,gasQualified:false};
}
