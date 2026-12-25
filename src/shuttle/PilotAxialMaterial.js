const TAU=2*Math.PI;
const distance2=(x,y,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);};
const pointValid=p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);

/** Cold canonical solid whose positive radial profile ends on its own Z axis.
 * All physical cap wedges/quads must be covered exactly once. A complete set
 * of optional collapsed lathe pole stitches is separately retained, never
 * mistaken for material faces or silently used to close an arbitrary mesh.
 * The implicit axis segment closes the2D fill rule; it is NOT a3D boundary.
 * Explicit coordinate bands remain unknown. No load/contact/gas authority. */
export class PilotAxialMaterial{
 #id;#profile;#center;#normals;#band;#registration;#triangles=[];
 constructor({id,profile,facets,phaseRad=0,center=[0,0,0],vertexToleranceM,geometry}={}){
  if(typeof id!=='string'||!id||!Array.isArray(profile)||profile.length<3||profile.length>128||!Number.isInteger(facets)||facets<3||facets>256||!Number.isFinite(phaseRad)||Math.abs(phaseRad)>TAU||!pointValid(center)||!Number.isFinite(vertexToleranceM)||vertexToleranceM<=0||vertexToleranceM>1e-3)throw new RangeError('Explicit bounded axial profile/frame and registration tolerance required');
  const p=profile.map(v=>{if(!Array.isArray(v)||v.length!==2||v.some(x=>!Number.isFinite(x)))throw new RangeError('Finite apothem/axial profile required');return [...v];}),n=p.length,cos=Math.cos(Math.PI/facets);
  if(p[0][0]!==0||p.at(-1)[0]!==0||p.slice(1,-1).some(v=>v[0]<=2*vertexToleranceM)||p.at(-1)[1]-p[0][1]<=2*vertexToleranceM)throw new RangeError('Two axis endpoints and positive resolved interior radii required');
  for(let k=1;k<n;k++)if(p[k][1]<p[k-1][1]||k>1&&k<n-1&&p[k][1]===p[k-1][1]||Math.hypot(p[k][0]-p[k-1][0],p[k][1]-p[k-1][1])<=2*vertexToleranceM)throw new RangeError('Resolved axially monotone profile required');
  const scale=Math.max(1,...center.map(Math.abs),...p.map(([r,z])=>Math.max(Math.abs(center[0])+r/cos,Math.abs(center[1])+r/cos,Math.abs(center[2]+z))));
  if(scale>1e6||vertexToleranceM<128*Number.EPSILON*scale)throw new RangeError('Unrepresentable axial registration tolerance');
  const position=geometry?.getAttribute?.('position'),index=geometry?.index,count=index?.count??position?.count,minTriangles=2*facets*(n-2);
  const range=geometry?.drawRange;
  if(!geometry?.isBufferGeometry||!position||position.itemSize!==3||!Number.isInteger(position.count)||position.normalized||position.isInterleavedBufferAttribute||index&&(index.itemSize!==1||index.normalized)||Object.keys(geometry.morphAttributes).length||!Number.isInteger(count)||count%3||count/3<minTriangles||count/3>minTriangles+2*facets||range?.start!==0||!(range.count===Infinity||Number.isInteger(range.count)&&range.count>=count))throw new RangeError('Complete axial surface coverage required');
  const vertices=[],vertexLevels=[],rings=[],buckets=new Map(),cell=v=>v.map(x=>Math.floor(x/vertexToleranceM)),key=v=>v.join(',');
  const add=(v,k)=>{const id=vertices.length;vertices.push(v);vertexLevels.push(k);const h=key(cell(v));if(!buckets.has(h))buckets.set(h,[]);buckets.get(h).push(id);return id;};
  for(let k=0;k<n;k++){
   const [r,z]=p[k];if(r===0){rings.push([add([center[0],center[1],center[2]+z],k)]);continue;}
   rings.push(Array.from({length:facets},(_,j)=>{const a=(j+.5)*TAU/facets+phaseRad;return add([center[0]+r/cos*Math.cos(a),center[1]+r/cos*Math.sin(a),center[2]+z],k);}));
  }
  const at=(k,j)=>rings[k][rings[k].length===1?0:j%facets],faces=[],vertexFaces=vertices.map(()=>[]);
  for(let k=0;k<n-1;k++)for(let j=0;j<facets;j++){
   const corners=[...new Set([at(k,j),at(k,j+1),at(k+1,j+1),at(k+1,j)])],face=faces.length;faces.push({corners,facet:j,profileEdge:k,masks:[]});for(const v of corners)vertexFaces[v].push(face);
  }
  const mapped=new Map(),stitches=[new Set(),new Set()];let maximumVertexErrorM=0,collapsedTriangles=0;
  const mapVertex=i=>{
   if(mapped.has(i))return mapped.get(i);if(!Number.isInteger(i)||i<0||i>=position.count)throw new RangeError('Invalid axial triangle index');
   const v=[position.getX(i),position.getY(i),position.getZ(i)];if(!pointValid(v))throw new RangeError('Invalid axial source vertex');const c=cell(v),matches=[];
   for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(const id of buckets.get(key([c[0]+x,c[1]+y,c[2]+z]))||[]){const d=Math.hypot(...v.map((a,k)=>a-vertices[id][k]));if(d<=vertexToleranceM)matches.push([id,d]);}
   if(matches.length!==1)throw new RangeError('Missing or ambiguous axial canonical vertex');mapped.set(i,matches[0][0]);maximumVertexErrorM=Math.max(maximumVertexErrorM,matches[0][1]);return matches[0][0];
  };
  for(let t=0;t<count;t+=3){
   const source=[0,1,2].map(k=>index?index.getX(t+k):t+k),ids=source.map(mapVertex),unique=[...new Set(ids)],actual=source.map(i=>[position.getX(i),position.getY(i),position.getZ(i)]);
   if(unique.length!==3){
    const pole=unique.find(i=>vertexLevels[i]===0||vertexLevels[i]===n-1),ring=unique.find(i=>i!==pole),side=vertexLevels[pole]===0?0:1;
    if(unique.length!==2||pole===undefined||ids.filter(i=>i===pole).length!==2||vertexLevels[ring]!== (side===0?1:n-2)||stitches[side].has(ring))throw new RangeError('Unqualified collapsed axial triangle');
    stitches[side].add(ring);collapsedTriangles++;this.#triangles.push({sourceTriangle:t/3,canonicalCollapsed:true,pole:side,vertices:actual});continue;
   }
   const matches=vertexFaces[ids[0]].filter(f=>ids.every(i=>faces[f].corners.includes(i)));if(matches.length!==1)throw new RangeError('Axial triangle crosses canonical faces');
   const f=faces[matches[0]],mask=ids.reduce((m,i)=>m|(1<<f.corners.indexOf(i)),0);f.masks.push(mask);
   this.#triangles.push({sourceTriangle:t/3,canonicalCollapsed:false,facet:f.facet,profileEdge:f.profileEdge,vertices:actual});
  }
  for(const f of faces){const m=f.masks;if(f.corners.length===3?m.length!==1||m[0]!==7:m.length!==2||(m[0]|m[1])!==15||![5,10].includes(m[0]&m[1]))throw new RangeError('Duplicate or missing axial face coverage');}
  if(stitches.some(s=>s.size!==0&&s.size!==facets))throw new RangeError('Incomplete collapsed pole stitching');
  this.#id=id;this.#profile=p;this.#center=[...center];this.#band=vertexToleranceM;this.#normals=Array.from({length:facets},(_,j)=>[Math.cos(j*TAU/facets+phaseRad),Math.sin(j*TAU/facets+phaseRad)]);
  this.#registration=Object.freeze({id,model:'registered-axis-ending-faceted-material',facets,phaseRad,profileEdges:n-1,center:Object.freeze([...center]),triangles:count/3,physicalTriangles:minTriangles,collapsedTriangles,registeredFaces:faces.length,maximumVertexErrorM,vertexToleranceM,physicalQualified:false,gasDomainQualified:false});
 }
 get registration(){return this.#registration;}
 writeSnapshot(){return{registration:this.#registration,profile:this.#profile.map(v=>[...v]),triangles:this.#triangles.map(t=>({...t,vertices:t.vertices.map(v=>[...v])}))};}
 classify(point){
  if(!pointValid(point))throw new RangeError('Finite port-frame point required');const x=point[0]-this.#center[0],y=point[1]-this.#center[1],z=point[2]-this.#center[2],r=Math.max(0,...this.#normals.map(n=>n[0]*x+n[1]*y)),p=this.#profile;let distance=Infinity,inside=false;
  // The radial axis is interior between the two physical end faces, not a
  // crack/bore. Include its segment only in the fill rule, never in distance.
  for(let i=0,j=p.length-1;i<p.length;j=i++){
   const a=p[j],b=p[i];if(i>0)distance=Math.min(distance,distance2(r,z,a,b));
   if((a[1]>z)!==(b[1]>z)&&r<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return{id:this.#id,classification:distance<=this.#band?'boundary-band':inside?'material':'outside',canonicalBoundaryDistanceLowerM:distance,uncertaintyM:this.#band,gasQualified:false};
 }
}
