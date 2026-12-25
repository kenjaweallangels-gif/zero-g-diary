const TAU=2*Math.PI;
const validPoint=p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
const segmentDistance=(x,y,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);};

/** Cold rectangular annular sector, with explicit VERTEX radii and an integer
 * number of polygon facets. All side quads and both radial cut quads must have
 * complete source coverage. The missing angular sector stays outside material.
 * No assumption about gas connectivity, original winding or physical strength. */
export class PilotFacetedSectorMaterial{
 #registration;#polygon;#profile;#triangles=[];#band;#zMin;#zMax;
 constructor({id,innerRadiusM,outerRadiusM,zMinM,zMaxM,facets,startVertex=0,sectorFacets,vertexPhaseRad=0,vertexToleranceM,geometry}={}){
  if(typeof id!=='string'||!id||![innerRadiusM,outerRadiusM,zMinM,zMaxM,vertexPhaseRad,vertexToleranceM].every(Number.isFinite)||!Number.isInteger(facets)||facets<3||facets>256||!Number.isInteger(startVertex)||startVertex<0||startVertex>=facets||!Number.isInteger(sectorFacets)||sectorFacets<1||sectorFacets>=facets||Math.abs(vertexPhaseRad)>TAU||vertexToleranceM<=0||vertexToleranceM>1e-3)throw new RangeError('Explicit bounded faceted sector required');
  const scale=Math.max(1,outerRadiusM,Math.abs(zMinM),Math.abs(zMaxM));
  if(scale>1e6||vertexToleranceM<128*Number.EPSILON*scale||innerRadiusM<=2*vertexToleranceM||outerRadiusM-innerRadiusM<=2*vertexToleranceM||zMaxM-zMinM<=2*vertexToleranceM||2*innerRadiusM*Math.sin(Math.PI/facets)<=2*vertexToleranceM)throw new RangeError('Resolved finite sector dimensions required');
  const p=geometry?.getAttribute?.('position'),ix=geometry?.index,count=ix?.count??p?.count,quads=4*sectorFacets+2,range=geometry?.drawRange;
  if(!geometry?.isBufferGeometry||!p||p.itemSize!==3||p.normalized||p.isInterleavedBufferAttribute||!Number.isInteger(p.count)||ix&&(ix.itemSize!==1||ix.normalized)||Object.keys(geometry.morphAttributes).length||count!==quads*6||range?.start!==0||!(range.count===Infinity||Number.isInteger(range.count)&&range.count>=count))throw new RangeError('Complete sector sides and cut-face coverage required');
  const profile=[[innerRadiusM,zMinM],[outerRadiusM,zMinM],[outerRadiusM,zMaxM],[innerRadiusM,zMaxM]],vertices=[],polygonOuter=[],polygonInner=[],buckets=new Map(),cell=v=>v.map(x=>Math.floor(x/vertexToleranceM)),key=v=>v.join(',');
  for(let j=0;j<=sectorFacets;j++){
   const a=vertexPhaseRad+(startVertex+j)*TAU/facets,c=Math.cos(a),s=Math.sin(a);polygonOuter.push([outerRadiusM*c,outerRadiusM*s]);polygonInner.push([innerRadiusM*c,innerRadiusM*s]);
   for(const[r,z]of profile){const v=[r*c,r*s,z],id=vertices.length,k=key(cell(v));vertices.push(v);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(id);}
  }
  const faces=[],vertexFaces=vertices.map(()=>[]),add=(corners,description)=>{const id=faces.length;faces.push({corners,masks:[],...description});for(const v of corners)vertexFaces[v].push(id);};
  for(let j=0;j<sectorFacets;j++)for(let k=0;k<4;k++)add([4*j+k,4*(j+1)+k,4*(j+1)+(k+1)%4,4*j+(k+1)%4],{facet:j,profileEdge:k});
  add([0,1,2,3],{cut:'start'});const end=4*sectorFacets;add([end,end+1,end+2,end+3],{cut:'end'});
  const mapped=new Map();let maximumVertexErrorM=0;
  const mapVertex=i=>{
   if(mapped.has(i))return mapped.get(i);if(!Number.isInteger(i)||i<0||i>=p.count)throw new RangeError('Invalid sector triangle index');
   const v=[p.getX(i),p.getY(i),p.getZ(i)];if(!validPoint(v))throw new RangeError('Invalid sector source vertex');const c=cell(v),matches=[];
   for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(const k of buckets.get(key([c[0]+x,c[1]+y,c[2]+z]))||[]){const d=Math.hypot(...v.map((a,j)=>a-vertices[k][j]));if(d<=vertexToleranceM)matches.push([k,d]);}
   if(matches.length!==1)throw new RangeError('Missing or ambiguous sector canonical vertex');mapped.set(i,matches[0][0]);maximumVertexErrorM=Math.max(maximumVertexErrorM,matches[0][1]);return matches[0][0];
  };
  for(let t=0;t<count;t+=3){
   const indices=[0,1,2].map(j=>ix?ix.getX(t+j):t+j),ids=indices.map(mapVertex);if(new Set(ids).size!==3)throw new RangeError('Degenerate registered sector triangle');
   const matches=vertexFaces[ids[0]].filter(f=>ids.every(i=>faces[f].corners.includes(i)));if(matches.length!==1)throw new RangeError('Sector triangle crosses canonical faces');
   const f=faces[matches[0]],mask=ids.reduce((m,i)=>m|(1<<f.corners.indexOf(i)),0);f.masks.push(mask);
   this.#triangles.push({sourceTriangle:t/3,...(f.cut?{cut:f.cut}:{facet:f.facet,profileEdge:f.profileEdge}),vertices:indices.map(i=>[p.getX(i),p.getY(i),p.getZ(i)])});
  }
  for(const f of faces){const m=f.masks;if(m.length!==2||(m[0]|m[1])!==15||![5,10].includes(m[0]&m[1]))throw new RangeError('Duplicate or missing sector face coverage');}
  this.#polygon=[...polygonOuter,...polygonInner.reverse()];this.#profile=profile;this.#band=vertexToleranceM;this.#zMin=zMinM;this.#zMax=zMaxM;
  this.#registration=Object.freeze({id,model:'registered-faceted-annular-sector',facets,startVertex,sectorFacets,vertexPhaseRad,innerRadiusM,outerRadiusM,zMinM,zMaxM,profileRadiusKind:'vertex',triangles:count/3,registeredQuads:quads,radialCutTriangles:4,maximumVertexErrorM,vertexToleranceM,physicalQualified:false,gasDomainQualified:false});
 }
 get registration(){return this.#registration;}
 writeSnapshot(){return{registration:this.#registration,profile:this.#profile.map(p=>[...p]),polygonXY:this.#polygon.map(p=>[...p]),triangles:this.#triangles.map(t=>({...t,vertices:t.vertices.map(v=>[...v])}))};}
 classify(point){
  if(!validPoint(point))throw new RangeError('Finite supported sector point required');const[x,y,z]=point,p=this.#polygon;let insideXY=false,dxy=Infinity;
  for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i];dxy=Math.min(dxy,segmentDistance(x,y,a,b));if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])insideXY=!insideXY;}
  const insideZ=z>this.#zMin&&z<this.#zMax,dz=insideZ?Math.min(z-this.#zMin,this.#zMax-z):Math.max(this.#zMin-z,z-this.#zMax),distance=insideXY?(insideZ?Math.min(dxy,dz):dz):(insideZ?dxy:Math.hypot(dxy,dz));
  return{id:this.#registration.id,classification:distance<=this.#band?'boundary-band':insideXY&&insideZ?'material':'outside',canonicalBoundaryDistanceLowerM:distance,uncertaintyM:this.#band,gasQualified:false};
 }
}
