import {Vector3,Triangle} from 'three';
import {RigidSurfaceField} from './RigidSurfaceField.js';
import {ExclusionWorkBudget} from './ExclusionWorkBudget.js';

// Unnormalised integer support directions; the fourth value is their L1 norm.
// L1*guard bounds projection of the Euclidean boundary/pose band conservatively.
const SUPPORT_AXES=Object.freeze([[1,1,0,2],[1,-1,0,2],[1,0,1,2],[1,0,-1,2],[0,1,1,2],[0,1,-1,2],[1,1,1,3],[1,1,-1,3],[1,-1,1,3],[-1,1,1,3]].map(Object.freeze));
const SUPPORT_STRIDE=SUPPORT_AXES.length*2;

/** Point membership in per-part NONZERO-WINDING material of a frozen surface.
 * Oriented welded CHAIN closure is checked; original triangles are not moved.
 * This is an explicit numerical fill rule, not a self-intersection/material
 * qualification. Closed cavity surfaces keep their signed winding. Different
 * mesh/instance parts are unioned, never allowed to cancel each other.
 * Open/ill-conditioned parts cannot report outside within their bounds.
 * The source snapshot must outlive this classifier; queries reuse its owned
 * frozen arrays. isCurrent() is required around a complete assessment. */
export class RigidSolidClassifier{
  constructor(surface,{weldToleranceM=1e-8,boundaryGuardM=1e-7,windingTolerance=1e-5,maxTriangleTests=300000,projectionBounds=false}={}){
    if(typeof projectionBounds!=='boolean'||!(surface instanceof RigidSurfaceField)||!surface.isCurrent()||!Number.isFinite(weldToleranceM)||weldToleranceM<1e-12||weldToleranceM>1e-6||!Number.isFinite(boundaryGuardM)||boundaryGuardM<8*weldToleranceM||!Number.isFinite(windingTolerance)||windingTolerance<1e-10||windingTolerance>1e-3||!Number.isInteger(maxTriangleTests)||maxTriangleTests<1)throw new RangeError('Invalid solid classifier snapshot or budgets');
    this.surface=surface;this._position=surface.position;this._index=surface.index;this._partIds=surface.partIds;this._disposed=false;this.boundaryGuardM=Math.max(boundaryGuardM,surface.paddingM);this.windingTolerance=windingTolerance;this.maxTriangleTests=maxTriangleTests;
    const positions=this._position,indices=this._index,groups=Array.from(surface.parts,()=>[]),parts=[],order=[];for(let t=0;t<indices.length/3;t++)groups[surface.partIds[t]].push(t);
    this._projections=projectionBounds?new Float64Array(groups.length*SUPPORT_STRIDE):null;this._projectionEligible=projectionBounds?new Uint8Array(groups.length):null;this.projectionRejects=0;let projectionParts=0;
    let qualified=0,open=0,nonManifoldClosedParts=0,maximumWeldShiftM=0,ignoredDegenerateTriangles=0;
    for(let part=0;part<groups.length;part++){
      const faces=groups[part],box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity],grid=new Map(),vertexIds=new Map(),canonical=[],edges=new Map(),valid=[];let weldShift=0,degenerate=0;
      const weld=vertex=>{
        if(vertexIds.has(vertex))return vertexIds.get(vertex);const at=vertex*3,x=positions[at],y=positions[at+1],z=positions[at+2],ix=Math.floor(x/weldToleranceM),iy=Math.floor(y/weldToleranceM),iz=Math.floor(z/weldToleranceM);let found=-1;
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){const bin=grid.get((ix+a)+','+(iy+b)+','+(iz+c));if(bin)for(const id of bin){const p=canonical[id],d=Math.hypot(x-p[0],y-p[1],z-p[2]);if(d<=weldToleranceM&&(found<0||id<found)){found=id;weldShift=Math.max(weldShift,d);}}}
        if(found<0){found=canonical.length;canonical.push([x,y,z]);const key=ix+','+iy+','+iz;let bin=grid.get(key);if(!bin){bin=[];grid.set(key,bin);}bin.push(found);}vertexIds.set(vertex,found);return found;
      };
      const edge=(a,b)=>{const key=Math.min(a,b)+','+Math.max(a,b);let e=edges.get(key);if(!e){e={count:0,balance:0};edges.set(key,e);}e.count++;e.balance+=a<b?1:-1;};
      for(const t of faces){
        const a=indices[t*3],b=indices[t*3+1],c=indices[t*3+2];for(const v of[a,b,c])for(let axis=0;axis<3;axis++){const value=positions[v*3+axis];box[axis]=Math.min(box[axis],value);box[axis+3]=Math.max(box[axis+3],value);}
        const wa=weld(a),wb=weld(b),wc=weld(c);if(wa===wb||wb===wc||wc===wa){degenerate++;continue;}
        const ax=positions[b*3]-positions[a*3],ay=positions[b*3+1]-positions[a*3+1],az=positions[b*3+2]-positions[a*3+2],bx=positions[c*3]-positions[a*3],by=positions[c*3+1]-positions[a*3+1],bz=positions[c*3+2]-positions[a*3+2];
        if(Math.hypot(ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx)===0){degenerate++;continue;}valid.push(t);edge(wa,wb);edge(wb,wc);edge(wc,wa);
      }
      let boundaryEdges=0,nonManifoldEdges=0,orientationEdges=0;for(const e of edges.values()){if(e.count===1)boundaryEdges++;else if(e.count!==2)nonManifoldEdges++;if(e.balance!==0)orientationEdges++;}
      const ox=(box[0]+box[3])*.5,oy=(box[1]+box[4])*.5,oz=(box[2]+box[5])*.5;let volume=0,volumeComp=0;
      for(const t of valid){const a=indices[t*3]*3,b=indices[t*3+1]*3,c=indices[t*3+2]*3,ax=positions[a]-ox,ay=positions[a+1]-oy,az=positions[a+2]-oz,bx=positions[b]-ox,by=positions[b+1]-oy,bz=positions[b+2]-oz,cx=positions[c]-ox,cy=positions[c+1]-oy,cz=positions[c+2]-oz,term=(ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx))/6-volumeComp,sum=volume+term;volumeComp=(sum-volume)-term;volume=sum;}
      // Touching closed pieces may share four or more balanced edge incidences
      // in a merged draw mesh. Winding requires a closed oriented triangle CHAIN,
      // not an exposed two-manifold boundary or a qualified contact manifold.
      const scale=Math.max(box[3]-box[0],box[4]-box[1],box[5]-box[2]),volumeGuard=2048*Number.EPSILON*(1+scale**3),closed=valid.length>=4&&!boundaryEdges&&!orientationEdges&&Math.abs(volume)>volumeGuard;
      // Exact original-coordinate closure only. A tolerance-welded chain can
      // have residual open solid angles, so it must retain the old winding path.
      if(projectionBounds&&closed&&weldShift===0&&degenerate===0){
        const bounds=this._projections,offset=part*SUPPORT_STRIDE;
        for(let n=0;n<SUPPORT_AXES.length;n++){bounds[offset+n*2]=Infinity;bounds[offset+n*2+1]=-Infinity;}
        for(const vertex of vertexIds.keys()){
          const at=vertex*3,x=positions[at],y=positions[at+1],z=positions[at+2],error=16*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z));
          for(let n=0;n<SUPPORT_AXES.length;n++){const axis=SUPPORT_AXES[n],value=axis[0]*x+axis[1]*y+axis[2]*z,k=offset+n*2;bounds[k]=Math.min(bounds[k],value-error);bounds[k+1]=Math.max(bounds[k+1],value+error);}
        }
        this._projectionEligible[part]=1;projectionParts++;
      }
      const start=order.length;for(const t of valid)order.push(t);parts.push(Object.freeze({part,name:surface.parts[part].name,start,count:valid.length,box:Object.freeze(box),topologyQualified:closed,boundaryEdges,nonManifoldEdges,orientationEdges,signedVolumeM3:volume,weldShiftM:weldShift,ignoredDegenerateTriangles:degenerate}));if(closed){qualified++;if(nonManifoldEdges)nonManifoldClosedParts++;}else open++;maximumWeldShiftM=Math.max(maximumWeldShiftM,weldShift);ignoredDegenerateTriangles+=degenerate;
    }
    // The whole-body box only rejects points outside every part. It never
    // establishes material membership; cavities and open parts still use the
    // original per-part rule and identical guard below.
    const bodyBox=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(let i=0;i<parts.length;i++)for(let a=0;a<3;a++){bodyBox[a]=Math.min(bodyBox[a],parts[i].box[a]);bodyBox[a+3]=Math.max(bodyBox[a+3],parts[i].box[a+3]);}
    this._lengths=new Float64Array(positions.length/3);this._lengthMarks=new Uint32Array(positions.length/3);this._lengthEpoch=0;
    this._bodyBox=Object.freeze(bodyBox);this.parts=Object.freeze(parts);this._order=Uint32Array.from(order);this._point=new Vector3();this._closest=new Vector3();this._triangle=new Triangle();
    this.result={status:'invalid',reason:'not-queried',part:-1,winding:NaN,boundaryDistanceM:NaN,triangleTests:0,unqualifiedParts:0};
    this.stats=Object.freeze({parts:parts.length,topologyQualifiedParts:qualified,unqualifiedParts:open,nonManifoldClosedParts,maximumWeldShiftM,ignoredDegenerateTriangles,orderBytes:this._order.byteLength,lengthCacheBytes:this._lengths.byteLength+this._lengthMarks.byteLength,projectionBounds,projectionParts,projectionAxes:projectionBounds?SUPPORT_AXES.length:0,projectionBytes:(this._projections?.byteLength||0)+(this._projectionEligible?.byteLength||0),fillRule:'per-part-nonzero-winding',selfIntersectionsChecked:false,contactManifoldQualified:false});
  }
  isCurrent(){return !this._disposed&&this.surface.position===this._position&&this.surface.index===this._index&&this.surface.partIds===this._partIds&&this.surface.isCurrent();}
  overlapsUnqualifiedBounds(point,radiusM){
    if(this._disposed||!Number.isFinite(radiusM)||radiusM<0||!Number.isFinite(point?.x)||!Number.isFinite(point?.y)||!Number.isFinite(point?.z))return true;
    if(this.stats.unqualifiedParts===0)return false;
    const radius=radiusM+this.boundaryGuardM;
    for(let i=0;i<this.parts.length;i++){const part=this.parts[i];if(part.topologyQualified)continue;const b=part.box,dx=Math.max(b[0]-point.x,0,point.x-b[3]),dy=Math.max(b[1]-point.y,0,point.y-b[4]),dz=Math.max(b[2]-point.z,0,point.z-b[5]);if(Math.hypot(dx,dy,dz)<=radius)return true;}return false;
  }
  _outsideProjection(part,x,y,z,guard){
    const offset=part*SUPPORT_STRIDE,bounds=this._projections,error=16*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z));
    for(let n=0;n<SUPPORT_AXES.length;n++){const axis=SUPPORT_AXES[n],value=axis[0]*x+axis[1]*y+axis[2]*z,pad=axis[3]*guard+error,k=offset+n*2;if(value<bounds[k]-pad||value>bounds[k+1]+pad)return true;}return false;
  }
  classifyPoint(point,additionalGuardM=0,budget=null){
    const x=point?.x,y=point?.y,z=point?.z,r=this.result;r.status='invalid';r.reason='point-domain-or-disposed';r.part=-1;r.winding=r.boundaryDistanceM=NaN;r.triangleTests=r.unqualifiedParts=0;this.projectionRejects=0;
    if(this._disposed||this.surface.disposed||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>1e6||!Number.isFinite(additionalGuardM)||additionalGuardM<0||additionalGuardM>1e3||budget!==null&&!(budget instanceof ExclusionWorkBudget))return r;
    if(budget&&(budget.frame<0||budget.exhausted)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
    const guard=this.boundaryGuardM+additionalGuardM+2048*Number.EPSILON*(1+Math.max(Math.abs(x),Math.abs(y),Math.abs(z))),p=this._position,index=this._index;let unknown=false;
    const body=this._bodyBox;
    if(x<body[0]-guard||x>body[3]+guard||y<body[1]-guard||y>body[4]+guard||z<body[2]-guard||z>body[5]+guard){r.status='outside';r.reason='outside-each-bounded-part';return r;}
    this._point.set(x,y,z);
    // Shared indexed vertices repeat across many triangles. Keep exactly the
    // same hypot evaluation once per vertex/point, without changing winding
    // order, rounding, boundary tests or the charged triangle-work budget.
    if(this._lengthEpoch===0xffffffff){this._lengthMarks.fill(0);this._lengthEpoch=0;}
    const epoch=++this._lengthEpoch,lengths=this._lengths,marks=this._lengthMarks;
    for(let i=0;i<this.parts.length;i++){const part=this.parts[i],b=part.box;if(x<b[0]-guard||x>b[3]+guard||y<b[1]-guard||y>b[4]+guard||z<b[2]-guard||z>b[5]+guard)continue;
      if(!part.topologyQualified){unknown=true;r.unqualifiedParts++;continue;}
      if(this._projectionEligible?.[i]&&this._outsideProjection(i,x,y,z,guard)){this.projectionRejects++;continue;}let total=0,comp=0,minimum=Infinity,near=false;
      for(let k=part.start;k<part.start+part.count;k++){
        if(r.triangleTests>=this.maxTriangleTests){r.status='unresolved';r.reason='triangle-budget';return r;}if(budget&&!budget.take(2)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}const t=this._order[k],a=index[t*3]*3,b=index[t*3+1]*3,c=index[t*3+2]*3;r.triangleTests++;
        const tri=this._triangle;tri.a.fromArray(p,a);tri.b.fromArray(p,b);tri.c.fromArray(p,c);tri.closestPointToPoint(this._point,this._closest);const distance=this._point.distanceTo(this._closest);minimum=Math.min(minimum,distance);if(distance<=guard){near=true;break;}
        const ax=p[a]-x,ay=p[a+1]-y,az=p[a+2]-z,bx=p[b]-x,by=p[b+1]-y,bz=p[b+2]-z,cx=p[c]-x,cy=p[c+1]-y,cz=p[c+2]-z,la=marks[a/3]===epoch?lengths[a/3]:(marks[a/3]=epoch,lengths[a/3]=Math.hypot(ax,ay,az)),lb=marks[b/3]===epoch?lengths[b/3]:(marks[b/3]=epoch,lengths[b/3]=Math.hypot(bx,by,bz)),lc=marks[c/3]===epoch?lengths[c/3]:(marks[c/3]=epoch,lengths[c/3]=Math.hypot(cx,cy,cz)),det=ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx),den=la*lb*lc+(ax*bx+ay*by+az*bz)*lc+(bx*cx+by*cy+bz*cz)*la+(cx*ax+cy*ay+cz*az)*lb,term=2*Math.atan2(det,den)-comp,sum=total+term;comp=(sum-total)-term;total=sum;
      }
      if(near){unknown=true;continue;}const winding=total/(4*Math.PI),integer=Math.round(winding);if(!Number.isFinite(winding)||Math.abs(winding-integer)>this.windingTolerance){unknown=true;continue;}
      if(integer!==0){r.status='inside';r.reason='nonzero-qualified-part-winding';r.part=part.part;r.winding=winding;r.boundaryDistanceM=minimum;return r;}
    }
    r.status=unknown?'unresolved':'outside';r.reason=unknown?'open-boundary-or-winding-band':'outside-each-bounded-part';return r;
  }
  dispose(){if(this._disposed)return;this._disposed=true;this._bodyBox=this._order=this._lengths=this._lengthMarks=this._projections=this._projectionEligible=null;this._position=this._index=this._partIds=null;this.parts=[];}
}
