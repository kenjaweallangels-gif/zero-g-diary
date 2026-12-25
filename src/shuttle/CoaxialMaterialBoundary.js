const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const area=p=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1];},0)*.5;
const moment=p=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+(b[1]-a[1])*(a[0]*a[0]+a[0]*b[0]+b[0]*b[0]);},0)/3;

/** COLD boundary compiler for disjoint convex meridian material profiles using
 * one coaxial polygon phase. Split shared edges at every source vertex, then
 * cancel opposite interior segments. No union hull that would fill the bore.
 * Profiles with positive interior overlap/nonmanifold joins are rejected.
 * Roundoff snapping is declared; this is not a universal exact-predicate proof.
 * The compiled boundary belongs ONLY to the supplied components in isolation,
 * not an entire vessel/station or qualified exposed contact/pressure manifold. */
export class CoaxialMaterialBoundary{
  constructor({profiles,facets=64,phaseRad=-Math.PI/facets,maxFaces=32768}={}){
    if(!Array.isArray(profiles)||!profiles.length||profiles.length>64||!Number.isInteger(facets)||facets<3||facets>1024||!Number.isFinite(phaseRad)||Math.abs(phaseRad)>2*Math.PI||!Number.isInteger(maxFaces)||maxFaces<1)throw new RangeError('Invalid coaxial boundary inputs');
    this.facets=facets;this.phaseRad=phaseRad;this._step=2*Math.PI/facets;this._normalPhase=phaseRad+Math.PI/facets;let magnitude=1,totalVertices=0;
    const ids=new Set();this.profiles=profiles.map(p=>{
      if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||(p.material!=null&&typeof p.material!=='string')||!Array.isArray(p.points)||p.points.length<3||p.points.length>64)throw new RangeError('Invalid/duplicate convex material profile');ids.add(p.id);
      const points=p.points.map(v=>{if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)||v[0]<=0||Math.max(Math.abs(v[0]),Math.abs(v[1]))>1e4)throw new RangeError('Invalid positive-apothem metre profile');magnitude=Math.max(magnitude,Math.abs(v[0]),Math.abs(v[1]));return [...v];});totalVertices+=points.length;
      if(area(points)<0)points.reverse();return{id:p.id,material:p.material??null,points};
    });
    if(totalVertices>512)throw new RangeError('Coaxial profile vertex budget');
    this.roundoffM=512*Number.EPSILON*(1+magnitude/Math.cos(Math.PI/facets));const guard=this.roundoffM;
    let sourceArea=0,sourceMoment=0,perimeter=0;
    for(const p of this.profiles){if(!(area(p.points)>guard*guard*64))throw new RangeError('Degenerate material profile');sourceArea+=area(p.points);sourceMoment+=moment(p.points);
      for(let i=0;i<p.points.length;i++){const a=p.points[i],b=p.points[(i+1)%p.points.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<=guard)throw new RangeError('Profile must have resolved edges');for(const q of p.points)if(cross(a,b,q)<-guard*length)throw new RangeError('Profile must be globally convex');perimeter+=length;}
    }
    // In2D all convex polygon edge normals form a complete separating-axis set.
    // Near-zero overlap is only accepted within this declared arithmetic guard.
    for(let i=0;i<this.profiles.length;i++)for(let j=i+1;j<this.profiles.length;j++){
      const a=this.profiles[i].points,b=this.profiles[j].points;let disjoint=false;
      for(const p of[a,b]){for(let k=0;k<p.length;k++){const u=p[k],v=p[(k+1)%p.length],length=Math.hypot(v[0]-u[0],v[1]-u[1]),nx=(v[1]-u[1])/length,nz=(u[0]-v[0])/length;let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
        for(const q of a){const d=nx*q[0]+nz*q[1];amin=Math.min(amin,d);amax=Math.max(amax,d);}for(const q of b){const d=nx*q[0]+nz*q[1];bmin=Math.min(bmin,d);bmax=Math.max(bmax,d);}
        if(Math.min(amax-bmin,bmax-amin)<=guard){disjoint=true;break;}}
        if(disjoint)break;
      }
      if(!disjoint)throw new RangeError('Positive material profile overlap: '+this.profiles[i].id+'/'+this.profiles[j].id);
    }
    const allPoints=this.profiles.flatMap(p=>p.points),nodes=[],directed=new Map();let removedPairs=0,maxSnap=0,subsegments=0;
    const node=(r,z)=>{let selected=-1;for(let i=0;i<nodes.length;i++){const d=Math.hypot(nodes[i][0]-r,nodes[i][1]-z);if(d<=guard){if(selected>=0)throw new RangeError('Ambiguous roundoff node');selected=i;maxSnap=Math.max(maxSnap,d);}}if(selected>=0)return selected;nodes.push([r,z]);return nodes.length-1;};
    for(let owner=0;owner<this.profiles.length;owner++){
      const p=this.profiles[owner].points;
      for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],dr=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dr,dz),length2=length*length,cuts=[0,1];
        // Convex nonoverlap means every shared partial edge ends at a source
        // vertex; a proper interior edge crossing would create positive area.
        for(const q of allPoints){const t=((q[0]-a[0])*dr+(q[1]-a[1])*dz)/length2;if(t>0&&t<1&&Math.abs(cross(a,b,q))/length<=guard)cuts.push(t);}
        cuts.sort((x,y)=>x-y);const unique=cuts.filter((t,k)=>!k||(t-cuts[k-1])*length>guard);
        for(let k=1;k<unique.length;k++){const t0=unique[k-1],t1=unique[k],from=node(a[0]+t0*dr,a[1]+t0*dz),to=node(a[0]+t1*dr,a[1]+t1*dz);if(from===to)throw new RangeError('Unresolved short material edge');const key=from+','+to,reverse=to+','+from;
          if(directed.has(key))throw new RangeError('Duplicate same-side material boundary');if(directed.has(reverse)){directed.delete(reverse);removedPairs++;}else directed.set(key,{from,to,owner});subsegments++;if(subsegments>4096)throw new RangeError('Material arrangement budget');
        }
      }
    }
    const edges=[...directed.values()],outgoing=new Map(),incoming=new Map(),active=new Set();
    for(let i=0;i<edges.length;i++){const e=edges[i];if(outgoing.has(e.from)||incoming.has(e.to))throw new RangeError('Nonmanifold material boundary join');outgoing.set(e.from,i);incoming.set(e.to,i);active.add(e.from);active.add(e.to);}
    for(const id of active)if(!outgoing.has(id)||!incoming.has(id))throw new RangeError('Open material boundary');
    const remap=new Map([...active].map((id,i)=>[id,i]));this.nodes=Object.freeze([...active].map(id=>Object.freeze(nodes[id])));this.segments=Object.freeze(edges.map(e=>Object.freeze({from:remap.get(e.from),to:remap.get(e.to),owner:e.owner})));
    const visited=new Set();this.loops=[];for(let start=0;start<edges.length;start++)if(!visited.has(start)){const loop=[];let at=start;do{if(visited.has(at))throw new RangeError('Broken material loop');visited.add(at);loop.push(remap.get(edges[at].from));at=outgoing.get(edges[at].to);}while(at!==start);this.loops.push(Object.freeze(loop));}Object.freeze(this.loops);
    let boundaryArea=0,boundaryMoment=0;
    this.segmentNormals=new Float64Array(edges.length*2);this.segmentAreasM2=new Float64Array(edges.length);this.facetDirections=new Float64Array(facets*2);const half=Math.PI/facets,tan=Math.tan(half),cos=Math.cos(half);
    for(let i=0;i<edges.length;i++){const e=this.segments[i],a=this.nodes[e.from],b=this.nodes[e.to],dr=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dr,dz);boundaryArea+=(a[0]*b[1]-b[0]*a[1])*.5;boundaryMoment+=dz*(a[0]*a[0]+a[0]*b[0]+b[0]*b[0])/3;this.segmentNormals[i*2]=dz/length;this.segmentNormals[i*2+1]=-dr/length;this.segmentAreasM2[i]=(a[0]+b[0])*tan*length;}
    const areaGuard=guard*Math.max(1,perimeter)*64;this.volumeM3=facets*tan*boundaryMoment;
    if(Math.abs(boundaryArea-sourceArea)>areaGuard||Math.abs(this.volumeM3-facets*tan*sourceMoment)>areaGuard*magnitude*2*facets*tan||!(this.volumeM3>0))throw new RangeError('Material boundary area/volume conservation failed');
    this.faceCount=edges.length*facets;if(this.faceCount>maxFaces)throw new RangeError('Material surface face budget');
    this.vertices=new Float64Array(this.nodes.length*facets*3);this.quadIndices=new Uint32Array(this.faceCount*4);
    for(let j=0;j<facets;j++){const a=phaseRad+j*2*Math.PI/facets;this.facetDirections[j*2]=Math.cos(a+half);this.facetDirections[j*2+1]=Math.sin(a+half);for(let i=0;i<this.nodes.length;i++){const p=this.nodes[i],at=(i*facets+j)*3;this.vertices[at]=p[0]/cos*Math.cos(a);this.vertices[at+1]=p[0]/cos*Math.sin(a);this.vertices[at+2]=p[1];}}
    for(let i=0;i<edges.length;i++)for(let j=0;j<facets;j++){const e=this.segments[i],next=(j+1)%facets,at=(i*facets+j)*4;this.quadIndices[at]=e.from*facets+j;this.quadIndices[at+1]=e.from*facets+next;this.quadIndices[at+2]=e.to*facets+next;this.quadIndices[at+3]=e.to*facets+j;}
    this.stats=Object.freeze({sourceProfiles:profiles.length,sourceEdges:totalVertices,subsegments,removedInteriorPairs:removedPairs,boundarySegments:edges.length,loops:this.loops.length,maxEndpointSnapM:maxSnap,sourceAreaM2:sourceArea,boundaryAreaM2:boundaryArea,typedArrayBytes:this.vertices.byteLength+this.quadIndices.byteLength+this.segmentNormals.byteLength+this.segmentAreasM2.byteLength+this.facetDirections.byteLength});
    for(const p of this.profiles){for(const q of p.points)Object.freeze(q);Object.freeze(p.points);Object.freeze(p);}Object.freeze(this.profiles);
    // Public typed buffers are owned/read-only; freezing references/configuration
    // prevents an implicit change of the field. No query mutates this instance.
    Object.freeze(this);
  }
  /** Union winding handles removed internal interfaces as INSIDE, not boundary. */
  classifyProfilePoint(r,z){
    if(!Number.isFinite(r)||!Number.isFinite(z)||r<0||Math.max(r,Math.abs(z))>2e4)return'invalid';let winding=0;const g=this.roundoffM;
    for(let i=0;i<this.segments.length;i++){const e=this.segments[i],a=this.nodes[e.from],b=this.nodes[e.to],dr=b[0]-a[0],dz=b[1]-a[1],crossing=dr*(z-a[1])-dz*(r-a[0]),length2=dr*dr+dz*dz,t=Math.max(0,Math.min(1,((r-a[0])*dr+(z-a[1])*dz)/length2)),er=r-a[0]-t*dr,ez=z-a[1]-t*dz;if(er*er+ez*ez<=g*g)return'boundary';if(a[1]<=z){if(b[1]>z&&crossing>0)winding++;}else if(b[1]<=z&&crossing<0)winding--;}
    return winding?'inside':'outside';
  }
  classifyPoint(p){
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z)||Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>2e4)return'invalid';let facet=Math.round((Math.atan2(p.y,p.x)-this._normalPhase)/this._step)%this.facets;if(facet<0)facet+=this.facets;const r=p.x*this.facetDirections[facet*2]+p.y*this.facetDirections[facet*2+1];return this.classifyProfilePoint(r,p.z);
  }
  writeFaceNormal(index,out){if(!Number.isInteger(index)||index<0||index>=this.faceCount)throw new RangeError('Invalid material face');const segment=Math.floor(index/this.facets),facet=index%this.facets,nr=this.segmentNormals[segment*2];return out.set(nr*this.facetDirections[facet*2],nr*this.facetDirections[facet*2+1],this.segmentNormals[segment*2+1]);}
}
