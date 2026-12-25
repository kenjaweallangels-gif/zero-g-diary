import {Triangle,Vector3} from 'three';
import {CoaxialMaterialBoundary} from './CoaxialMaterialBoundary.js';

/** Component-local signed Euclidean distance to a compiled material union.
 * A cold, copied Float64 triangle BVH avoids query-time callbacks/allocations.
 * Winding supplies the sign; the nearest point supplies the SAME field gradient.
 * A second traversal detects competing nearest points at medial sets. Neither
 * such ties nor the roundoff surface band provide a force normal. Component
 * closures can still be buried inside other craft/station parts: no App or
 * globally exposed contact/pressure/CCD qualification is implied here. */
export class CoaxialSurfaceDistance{
  constructor(boundary,{leafSize=8,maxNodeVisits=65536}={}){
    if(!(boundary instanceof CoaxialMaterialBoundary)||boundary.faceCount>32768||!Number.isInteger(leafSize)||leafSize<1||leafSize>64||!Number.isInteger(maxNodeVisits)||maxNodeVisits<1||maxNodeVisits>262144)throw new RangeError('Invalid component distance field or budgets');
    this.facets=boundary.facets;this.phaseRad=boundary.phaseRad;this.leafSize=leafSize;this.maxNodeVisits=maxNodeVisits;this.componentOnly=true;
    this._normalPhase=this.phaseRad+Math.PI/this.facets;this._step=2*Math.PI/this.facets;this._nodes=boundary.nodes;this._segments=boundary.segments;this.profiles=boundary.profiles;
    this._profileNormals=new Float64Array(this._segments.length*2);for(let i=0;i<this._segments.length;i++){const e=this._segments[i],a=this._nodes[e.from],b=this._nodes[e.to],dr=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dr,dz);this._profileNormals[i*2]=dz/length;this._profileNormals[i*2+1]=-dr/length;}
    this._directions=Float64Array.from(boundary.facetDirections);this._vertices=Float64Array.from(boundary.vertices);this._triangles=new Uint32Array(boundary.faceCount*6);
    const vertices=this._vertices,triangles=this._triangles,quads=boundary.quadIndices,triangleCount=boundary.faceCount*2,centres=new Float64Array(triangleCount*3),order=new Uint32Array(triangleCount),tri=new Triangle(),cross=new Vector3(),edge=new Vector3();let magnitude=1;
    if(vertices.length!==this._nodes.length*this.facets*3||quads.length!==boundary.faceCount*4||this._directions.length!==this.facets*2)throw new RangeError('Inconsistent compiled boundary buffers');
    // Check the compiler's mutable typed buffers against its frozen meridian
    // topology before copying is accepted as one coherent signed field.
    const halfAngle=Math.PI/this.facets,cosHalf=Math.cos(halfAngle),sourceGuard=boundary.roundoffM;
    for(let facet=0;facet<this.facets;facet++){const angle=this.phaseRad+facet*2*Math.PI/this.facets;if(Math.abs(this._directions[facet*2]-Math.cos(angle+halfAngle))>512*Number.EPSILON||Math.abs(this._directions[facet*2+1]-Math.sin(angle+halfAngle))>512*Number.EPSILON||!Number.isFinite(this._directions[facet*2])||!Number.isFinite(this._directions[facet*2+1]))throw new RangeError('Changed boundary facet directions');for(let node=0;node<this._nodes.length;node++){const p=this._nodes[node],at=(node*this.facets+facet)*3;if(Math.abs(vertices[at]-p[0]/cosHalf*Math.cos(angle))>sourceGuard||Math.abs(vertices[at+1]-p[0]/cosHalf*Math.sin(angle))>sourceGuard||Math.abs(vertices[at+2]-p[1])>sourceGuard)throw new RangeError('Changed boundary vertex');}}
    for(let segment=0;segment<this._segments.length;segment++)for(let facet=0;facet<this.facets;facet++){const e=this._segments[segment],next=(facet+1)%this.facets,at=(segment*this.facets+facet)*4;if(quads[at]!==e.from*this.facets+facet||quads[at+1]!==e.from*this.facets+next||quads[at+2]!==e.to*this.facets+next||quads[at+3]!==e.to*this.facets+facet)throw new RangeError('Changed boundary topology');}
    for(let i=0;i<vertices.length;i++){if(!Number.isFinite(vertices[i])||Math.abs(vertices[i])>2e4)throw new RangeError('Invalid boundary vertex');magnitude=Math.max(magnitude,Math.abs(vertices[i]));}
    for(let i=0;i<boundary.faceCount;i++){const q=i*4,t=i*6;triangles[t]=quads[q];triangles[t+1]=quads[q+1];triangles[t+2]=quads[q+2];triangles[t+3]=quads[q];triangles[t+4]=quads[q+2];triangles[t+5]=quads[q+3];}
    // Read-only source buffers are a compiler contract. Copying them also keeps
    // later caller mutations from changing this field's geometry or sign.
    for(let i=0;i<triangleCount;i++){
      order[i]=i;const t=i*3,a=triangles[t]*3,b=triangles[t+1]*3,c=triangles[t+2]*3;if(Math.max(a,b,c)+2>=vertices.length)throw new RangeError('Invalid boundary index');
      tri.a.fromArray(vertices,a);tri.b.fromArray(vertices,b);tri.c.fromArray(vertices,c);cross.subVectors(tri.b,tri.a);edge.subVectors(tri.c,tri.a);const scale=cross.lengthSq()*edge.lengthSq();
      if(!(cross.cross(edge).lengthSq()>64*Number.EPSILON*scale))throw new RangeError('Unresolved thin boundary triangle');
      centres[t]=(tri.a.x+tri.b.x+tri.c.x)/3;centres[t+1]=(tri.a.y+tri.b.y+tri.c.y)/3;centres[t+2]=(tri.a.z+tri.b.z+tri.c.z)/3;
    }
    const nodes=[];
    const build=(start,count)=>{
      const index=nodes.length,node={start,count,left:-1,right:-1,box:[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]},lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];nodes.push(node);
      for(let j=start;j<start+count;j++){const id=order[j];for(let axis=0;axis<3;axis++){lo[axis]=Math.min(lo[axis],centres[id*3+axis]);hi[axis]=Math.max(hi[axis],centres[id*3+axis]);}for(let v=0;v<3;v++){const at=triangles[id*3+v]*3;for(let axis=0;axis<3;axis++){node.box[axis]=Math.min(node.box[axis],vertices[at+axis]);node.box[axis+3]=Math.max(node.box[axis+3],vertices[at+axis]);}}}
      if(count>leafSize){let axis=0;for(let j=1;j<3;j++)if(hi[j]-lo[j]>hi[axis]-lo[axis])axis=j;order.subarray(start,start+count).sort((a,b)=>centres[a*3+axis]-centres[b*3+axis]||a-b);const half=Math.floor(count/2);node.left=build(start,half);node.right=build(start+half,count-half);node.count=0;}
      return index;
    };build(0,triangleCount);
    this._order=order;this._boxes=new Float64Array(nodes.length*6);this._children=new Int32Array(nodes.length*2);this._ranges=new Uint32Array(nodes.length*2);this._stack=new Int32Array(nodes.length);
    for(let i=0;i<nodes.length;i++){const n=nodes[i];this._boxes.set(n.box,i*6);this._children[i*2]=n.left;this._children[i*2+1]=n.right;this._ranges[i*2]=n.start;this._ranges[i*2+1]=n.count;}
    this.roundoffM=boundary.roundoffM;this.baseGuardM=boundary.roundoffM*8+512*Number.EPSILON*(1+magnitude);
    this._triangle=new Triangle();this._point=new Vector3();this._candidate=new Vector3();this._state={bestSq:Infinity,pruneSq:Infinity,guard:0,phase:0,tied:false,planarFoot:false,footResidualSq:Infinity,nx:0,ny:0,nz:0,plane:0};
    this.result={status:'unresolved',reason:'not-queried',classification:'invalid',distanceM:NaN,signedDistanceM:NaN,arithmeticGuardM:NaN,closestPoint:new Vector3(NaN,NaN,NaN),gradient:new Vector3(NaN,NaN,NaN),triangleIndex:-1,ownerIndex:-1,ownerUnique:false,nodeVisits:0,distanceNodeVisits:0,triangleTests:0};
    this.stats=Object.freeze({triangles:triangleCount,bvhNodes:nodes.length,leafSize,typedArrayBytes:this._vertices.byteLength+triangles.byteLength+order.byteLength+this._boxes.byteLength+this._children.byteLength+this._ranges.byteLength+this._stack.byteLength+this._directions.byteLength+this._profileNormals.byteLength});
    Object.freeze(this);
  }
  _boxDistanceSq(index){
    const b=this._boxes,k=index*6,p=this._point;let d=0;for(let axis=0;axis<3;axis++){const x=axis===0?p.x:axis===1?p.y:p.z,delta=Math.max(b[k+axis]-x,0,x-b[k+axis+3]);d+=delta*delta;}return d;
  }
  _walk(){
    const s=this._state,r=this.result,stack=this._stack;let size=1;stack[0]=0;
    while(size){const node=stack[--size];if(++r.nodeVisits>this.maxNodeVisits)return false;if(this._boxDistanceSq(node)>s.pruneSq)continue;const count=this._ranges[node*2+1];
      if(!count){const a=this._children[node*2],b=this._children[node*2+1];if(this._boxDistanceSq(a)<=this._boxDistanceSq(b)){stack[size++]=b;stack[size++]=a;}else{stack[size++]=a;stack[size++]=b;}continue;}
      const start=this._ranges[node*2];for(let j=start;j<start+count;j++){
        const id=this._order[j],at=id*3,t=this._triangle,vertices=this._vertices;t.a.fromArray(vertices,this._triangles[at]*3);t.b.fromArray(vertices,this._triangles[at+1]*3);t.c.fromArray(vertices,this._triangles[at+2]*3);t.closestPointToPoint(this._point,this._candidate);r.triangleTests++;const ds=this._point.distanceToSquared(this._candidate);if(!Number.isFinite(ds))return false;
        const owner=this._segments[Math.floor(id/(this.facets*2))].owner;
        if(!s.phase){if(ds<s.bestSq||(r.triangleIndex>=0&&ds<=s.pruneSq&&this._samePlane(id)&&this._tangentResidualSq(this._candidate)<s.footResidualSq)){s.bestSq=ds;const limit=Math.sqrt(ds)+s.guard;s.pruneSq=limit*limit;r.closestPoint.copy(this._candidate);r.triangleIndex=id;r.ownerIndex=owner;this._preparePlanarMinimum();}}
        else if(ds<=s.pruneSq){if(this._candidate.distanceToSquared(r.closestPoint)>64*s.guard*s.guard&&Math.floor(id/2)!==Math.floor(r.triangleIndex/2)&&!(s.planarFoot&&this._samePlane(id)))s.tied=true;if(owner!==r.ownerIndex)r.ownerUnique=false;}
      }
    }return true;
  }
  _preparePlanarMinimum(){
    const s=this._state,r=this.result,segment=Math.floor(r.triangleIndex/(2*this.facets)),facet=Math.floor(r.triangleIndex/2)%this.facets,nr=this._profileNormals[segment*2],nz=this._profileNormals[segment*2+1],a=this._nodes[this._segments[segment].from];s.nx=nr*this._directions[facet*2];s.ny=nr*this._directions[facet*2+1];s.nz=nz;s.plane=nr*a[0]+nz*a[1];s.footResidualSq=this._tangentResidualSq(r.closestPoint);s.planarFoot=s.footResidualSq<=64*s.guard*s.guard;
  }
  _tangentResidualSq(point){const s=this._state,dx=this._point.x-point.x,dy=this._point.y-point.y,dz=this._point.z-point.z,d=dx*s.nx+dy*s.ny+dz*s.nz,tx=dx-d*s.nx,ty=dy-d*s.ny,tz=dz-d*s.nz;return tx*tx+ty*ty+tz*tz;}
  _samePlane(triangle){
    const s=this._state,segment=Math.floor(triangle/(2*this.facets)),facet=Math.floor(triangle/2)%this.facets,nr=this._profileNormals[segment*2],nz=this._profileNormals[segment*2+1],nx=nr*this._directions[facet*2],ny=nr*this._directions[facet*2+1],sign=nx*s.nx+ny*s.ny+nz*s.nz<0?-1:1,dx=s.nx-sign*nx,dy=s.ny-sign*ny,dz=s.nz-sign*nz,a=this._nodes[this._segments[segment].from];
    // A convex quad has one closest point even across its triangulation seam.
    // Coplanar patches also share a unique minimum WHEN the retained witness is
    // the perpendicular plane projection. Disconnected patches whose projection
    // falls into a gap must still report a genuine competing-witness tie.
    return dx*dx+dy*dy+dz*dz<=(512*Number.EPSILON)**2&&Math.abs(s.plane-sign*(nr*a[0]+nz*a[1]))<=2*s.guard;
  }
  _classify(){
    const p=this._point;let facet=Math.round((Math.atan2(p.y,p.x)-this._normalPhase)/this._step)%this.facets;if(facet<0)facet+=this.facets;const radial=p.x*this._directions[facet*2]+p.y*this._directions[facet*2+1],z=p.z,g=this.roundoffM;let winding=0;
    for(let i=0;i<this._segments.length;i++){const e=this._segments[i],a=this._nodes[e.from],b=this._nodes[e.to],dr=b[0]-a[0],dz=b[1]-a[1],crossing=dr*(z-a[1])-dz*(radial-a[0]),lenSq=dr*dr+dz*dz,t=Math.max(0,Math.min(1,((radial-a[0])*dr+(z-a[1])*dz)/lenSq)),er=radial-a[0]-t*dr,ez=z-a[1]-t*dz;if(er*er+ez*ez<=g*g)return'boundary';if(a[1]<=z){if(b[1]>z&&crossing>0)winding++;}else if(b[1]<=z&&crossing<0)winding--;}
    return winding?'inside':'outside';
  }
  _rejectTraversal(){const r=this.result;r.status='unresolved';r.reason='traversal-budget-or-arithmetic';r.classification='invalid';r.distanceM=r.signedDistanceM=NaN;r.closestPoint.set(NaN,NaN,NaN);r.gradient.set(NaN,NaN,NaN);r.triangleIndex=r.ownerIndex=-1;r.ownerUnique=false;return r;}
  query(point){
    // Capture input coordinates before poisoning reused output vectors, allowing
    // a caller to query a previously returned witness without accidental aliasing.
    const x=point?.x,y=point?.y,z=point?.z,r=this.result,s=this._state;r.status='invalid';r.reason='point-domain';r.classification='invalid';r.distanceM=r.signedDistanceM=r.arithmeticGuardM=NaN;r.closestPoint.set(NaN,NaN,NaN);r.gradient.set(NaN,NaN,NaN);r.triangleIndex=r.ownerIndex=-1;r.ownerUnique=false;r.nodeVisits=r.distanceNodeVisits=r.triangleTests=0;
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.hypot(x,y)>2e4||Math.abs(z)>2e4)return r;
    this._point.set(x,y,z);s.guard=this.baseGuardM+1024*Number.EPSILON*(1+Math.max(Math.abs(x),Math.abs(y),Math.abs(z)));s.bestSq=s.pruneSq=Infinity;s.phase=0;s.tied=false;r.arithmeticGuardM=s.guard;
    if(!this._walk())return this._rejectTraversal();r.distanceNodeVisits=r.nodeVisits;
    r.distanceM=Math.sqrt(s.bestSq);r.classification=this._classify();r.status='unresolved';r.reason='surface-roundoff-band';if(r.distanceM<=s.guard||r.classification==='boundary')return r;
    const sign=r.classification==='inside'?-1:1;r.signedDistanceM=sign*r.distanceM;const limit=r.distanceM+s.guard;s.pruneSq=limit*limit;s.phase=1;r.ownerUnique=true;this._preparePlanarMinimum();
    if(!this._walk())return this._rejectTraversal();
    if(s.tied){r.status='ambiguous';r.reason='competing-nearest-points';return r;}
    r.gradient.subVectors(this._point,r.closestPoint).multiplyScalar(sign/r.distanceM);r.status='resolved';r.reason='nearest-union-boundary';return r;
  }
}
