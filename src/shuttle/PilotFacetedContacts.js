const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];

/** Interval where A+t(B-A) enters a closed2D segment capsule. A rectangle and
 * its endpoint disks cover the capsule; taking the outer interval also keeps
 * tiny roundoff cracks between those pieces withheld. Lengths are metres. */
function capsuleRange(a,b,c,d,radius,guard){
 const step=sub(b,a),length=Math.hypot(...step),axis=sub(d,c),edgeLength=Math.hypot(...axis),unit=axis.map(v=>v/edgeLength),offset=sub(a,c),ranges=[];
 let lo=0,hi=1;
 for(const [origin,slope,min,max]of[[dot(offset,unit),dot(step,unit),0,edgeLength],[cross(unit,offset),cross(unit,step),-radius,radius]]){
  if(slope===0){if(origin<min||origin>max){hi=-1;break;}}
  else{const x=(min-origin)/slope,y=(max-origin)/slope;lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));}
 }
 if(lo<=hi)ranges.push([lo,hi]);
 for(const centre of[c,d]){
  const delta=sub(centre,a),distance=Math.abs(cross(step,delta))/length;
  if(distance>radius)continue;
  const mid=dot(delta,step)/(length*length),half=Math.sqrt(Math.max(0,(radius-distance)*(radius+distance)))/length,l=Math.max(0,mid-half),h=Math.min(1,mid+half);
  if(l<=h)ranges.push([l,h]);
 }
 if(!ranges.length)return null;
 return[Math.max(0,Math.min(...ranges.map(r=>r[0]))-guard/length),Math.min(1,Math.max(...ranges.map(r=>r[1]))+guard/length)];
}
const area=([a,b,c])=>{const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;};
function clip(polygon,bound,above){
 const result=[];if(!polygon.length)return result;
 let a=polygon.at(-1),insideA=above?a[3]>=bound:a[3]<=bound;
 for(const b of polygon){
  const insideB=above?b[3]>=bound:b[3]<=bound;
  if(insideA!==insideB){const t=(bound-a[3])/(b[3]-a[3]);result.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2]),bound]);}
  if(insideB)result.push([...b]);a=b;insideA=insideB;
 }
 return result;
}

/** Cold partition of every registered surface against coaxial same-phase
 * faceted material profiles. Boundary capsules include BOTH registration bands
 * plus roundoff allowance. An outside interval is an exposed CANDIDATE only;
 * touching/near-contact strips stay withheld, with no gas/pressure authority.
 * Exact design contacts are not silently promoted to physically sealed faces. */
export function buildFacetedContactPatches(materials,{maxPatches=1000000}={}){
 if(!Array.isArray(materials)||materials.length<1||materials.length>128||!Number.isInteger(maxPatches)||maxPatches<1||maxPatches>1e7)throw new RangeError('Bounded registered material set and patch budget required');
 const snapshots=materials.map(m=>m.writeSnapshot()),ids=snapshots.map(s=>s.registration.id),facets=snapshots[0].registration.facets,phaseRad=snapshots[0].registration.phaseRad;
 if(snapshots.some(s=>s.registration.model!=='registered-authored-faceted-material'))throw new RangeError('Only coaxial complete annular material profiles support this contact partition');
 if(new Set(ids).size!==ids.length||!Number.isFinite(phaseRad)||snapshots.some(s=>s.registration.facets!==facets||s.registration.phaseRad!==phaseRad))throw new RangeError('Unique identities and matching coaxial facet phase/count required');
 const result={model:'registered-faceted-contact-partition',gasQualified:false,pressureAuthority:false,physicalQualified:false,facets,phaseRad,components:[],patches:[],guardedFallbackIntervals:0};
 let emittedTriangles=0;
 for(let source=0;source<snapshots.length;source++){
  const s=snapshots[source],edgeIntervals=[],band=s.registration.vertexToleranceM;
  for(let edge=0;edge<s.profile.length;edge++){
   const a=s.profile[edge],b=s.profile[(edge+1)%s.profile.length],ranges=[],cuts=[0,1];
   for(let other=0;other<snapshots.length;other++){
    const o=snapshots[other];
    for(let k=0;k<o.profile.length;k++){
     if(other===source&&k===edge)continue;
     const c=o.profile[k],d=o.profile[(k+1)%o.profile.length],scale=Math.max(1,...[...a,...b,...c,...d].map(Math.abs)),guard=64*Number.EPSILON*scale,range=capsuleRange(a,b,c,d,band+o.registration.vertexToleranceM+guard,guard);
     if(range){ranges.push({other,edge:k,lo:range[0],hi:range[1]});cuts.push(...range);}
    }
   }
   const sorted=[...new Set(cuts)].sort((a,b)=>a-b),intervals=[];
   for(let i=1;i<sorted.length;i++){
    const lo=sorted[i-1],hi=sorted[i];if(!(hi>lo))continue;
    const mid=lo+(hi-lo)/2,radial=a[0]+mid*(b[0]-a[0]),p=[radial*Math.cos(phaseRad),radial*Math.sin(phaseRad),a[1]+mid*(b[1]-a[1])],active=new Set(ranges.filter(r=>mid>=r.lo&&mid<=r.hi).map(r=>r.other)),covering=[],uncertain=[...active],fallbackReasons=[];let fallback=mid===lo||mid===hi;
    if(fallback)fallbackReasons.push('unrepresentable-midpoint');
    for(let other=0;other<materials.length;other++){
     if(other===source||active.has(other))continue;
     const c=materials[other].classify(p);
     if(c.classification==='material')covering.push(other);
     else if(c.classification==='boundary-band'){uncertain.push(other);fallback=true;fallbackReasons.push('uncovered-boundary-band');}
    }
    if(fallback){result.guardedFallbackIntervals++;uncertain.push(source);}
    const classification=fallback?'contact-uncertainty':covering.length?'covered-by-selected-material':uncertain.length?'contact-uncertainty':'exposed-candidate';
    intervals.push({lo,hi,classification,coveringIds:covering.map(i=>ids[i]),uncertainIds:[...new Set(uncertain)].map(i=>ids[i]),guardedFallback:fallback,guardedFallbackReasons:fallbackReasons});
   }
   edgeIntervals.push(intervals);
  }
  const summary={id:ids[source],registration:s.registration,sourceTriangles:s.triangles.length,sourceAreaM2:0,areaM2:{'exposed-candidate':0,'covered-by-selected-material':0,'contact-uncertainty':0},patches:0,edgeIntervals};
  for(const t of s.triangles){
   const sourceArea=area(t.vertices);if(!Number.isFinite(sourceArea)||sourceArea<=0)throw new RangeError('Degenerate actual contact triangle');let total=0;summary.sourceAreaM2+=sourceArea;
   const polygon=t.vertices.map((v,i)=>[...v,t.parameter[i]]);
   for(const interval of edgeIntervals[t.profileEdge]){
    const p=clip(clip(polygon,interval.lo,true),interval.hi,false),triangles=[];let patchArea=0;
    for(let i=1;i+1<p.length;i++){
     const tri=[p[0],p[i],p[i+1]].map(v=>v.slice(0,3)),size=area(tri);if(size>0){triangles.push(tri);patchArea+=size;emittedTriangles++;}
    }
    if(!patchArea)continue;
    if(result.patches.length>=maxPatches||emittedTriangles>3*maxPatches)throw new RangeError('Contact patch budget exhausted');
    result.patches.push({surfaceId:ids[source],sourceTriangle:t.sourceTriangle,facet:t.facet,profileEdge:t.profileEdge,...interval,areaM2:patchArea,triangles});summary.patches++;summary.areaM2[interval.classification]+=patchArea;total+=patchArea;
   }
   if(!Number.isFinite(total)||Math.abs(total-sourceArea)>1e-10*sourceArea)throw new RangeError('Contact partition did not conserve actual triangle area');
  }
  summary.areaResidualM2=Object.values(summary.areaM2).reduce((a,b)=>a+b,0)-summary.sourceAreaM2;result.components.push(summary);
 }
 return result;
}
