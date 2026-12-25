import {BufferGeometry,BufferAttribute,Matrix4,Vector3} from 'three';
import {MeshBVH,CENTER} from 'three-mesh-bvh';
import {ColliderMotionWindow} from './ColliderMotionWindow.js';
import {ColliderUnionField,colliderUnionFieldCurrentKernel as fieldKernel} from './ColliderUnionField.js';
import {refittableColliderFieldCurrentKernel as refitKernel} from './RefittableColliderUnionField.js';
import {hasOriginalWindowFieldGuards,hasOriginalWindowFieldDataGuards,hasOriginalFieldQueryKernel} from './ProxyWindowGuards.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget} from './ExclusionWorkBudget.js';
import {SurfaceNodeClearanceCache} from './SurfaceNodeClearanceCache.js';
import {SurfaceTriangleClearanceCache} from './SurfaceTriangleClearanceCache.js';
import {SurfaceRootRefinementCache} from './SurfaceRootRefinementCache.js';

const MAX_LOCAL_M=1e6,TRANSFORM_EPS=1e-9;
function morphActive(object){const values=object.morphTargetInfluences;if(values)for(let i=0;i<values.length;i++)if(values[i]!==0)return true;return false;}
function finiteMatrix(m){return m?.elements?.length===16&&m.elements.every(Number.isFinite);}
function rigid(m){
  if(!finiteMatrix(m))return false;const e=m.elements;
  if(Math.abs(e[3])+Math.abs(e[7])+Math.abs(e[11])+Math.abs(e[15]-1)>TRANSFORM_EPS)return false;
  for(let a=0;a<3;a++)for(let b=a;b<3;b++){let dot=0;for(let k=0;k<3;k++)dot+=e[4*a+k]*e[4*b+k];if(Math.abs(dot-(a===b?1:0))>TRANSFORM_EPS)return false;}
  return m.determinant()>0;
}
// Gershgorin bound on the largest eigenvalue of A^T A. Even a rounded rigid
// matrix must not shrink the mathematical bounding radius used for rejection.
function normUpper(e){let largest=0;for(let a=0;a<3;a++){let row=0;for(let b=0;b<3;b++){let dot=0;for(let k=0;k<3;k++)dot+=e[4*a+k]*e[4*b+k];row+=Math.abs(dot);}largest=Math.max(largest,row);}return Math.sqrt(largest)*(1+16*Number.EPSILON);}

function originalQuery(field){const p=Object.getPrototypeOf(field);return field._distance===fieldKernel.distance&&(p===fieldKernel.prototype&&field.query===fieldKernel.query||p===refitKernel.prototype&&field.query===refitKernel.query&&Object.getPrototypeOf(refitKernel.prototype)===fieldKernel.prototype&&fieldKernel.prototype.query===fieldKernel.query);}
function resetResult(owner){const r=owner.result;r.status='unresolved';r.reason='';r.queries=r.nodes=r.triangles=r.subdivisions=0;r.clearanceLowerBoundM=NaN;r.distanceM=NaN;r.point.set(0,0,0);r.normal.set(0,0,0);r.triangle=r.part=-1;return r;}

/** Frozen, all-triangle BODY snapshot, including every instance. Geometry and
 * child transforms must stay fixed; source writes must mark attribute versions.
 * The body root itself may move. Query does not change borrowed render data.
 *
 * field(point,outNormal) MUST be a finite 1-Lipschitz signed solid field in
 * metres (or a minimum of such fields). This component cannot certify an
 * arbitrary callback's Lipschitz constant, solid topology or scene coverage.
 *
 * Clear means ALL snapshot triangles exceed margin with an arithmetic guard.
 * Contact has an actual triangle-point witness. Unresolved is never clear.
 * This is a surface test: an obstacle wholly enclosed without touching the
 * surface needs a separate solid-containment test. No motion/forces/CCD here.
 */
export class RigidSurfaceField{
  #nodeCache=null;#triangleCache=null;#trianglePaths=null;#rootCache=null;#proxyField=null;#proxyBudget=null;#proxyKernel=null;#proxyQuery;#proxyBusy=false;#proxyGeneration=0;
  constructor(root,{maxQueries=100000,maxTriangleDepth=22,paddingM=1e-8,nodeClearanceCache=false,triangleCacheSlots=0,rootRefinementSlots=0,shareProxyFieldGuards=false}={}){
    if(typeof shareProxyFieldGuards!=='boolean'||!Number.isInteger(rootRefinementSlots)||rootRefinementSlots<0||rootRefinementSlots!==0&&(rootRefinementSlots<64||rootRefinementSlots>8192||(rootRefinementSlots&(rootRefinementSlots-1)))||!Number.isInteger(triangleCacheSlots)||triangleCacheSlots<0||triangleCacheSlots!==0&&(triangleCacheSlots<64||triangleCacheSlots>8192||(triangleCacheSlots&(triangleCacheSlots-1)))||typeof nodeClearanceCache!=='boolean'||!root?.isObject3D||!Number.isInteger(maxQueries)||maxQueries<1||!Number.isInteger(maxTriangleDepth)||maxTriangleDepth<0||maxTriangleDepth>40||!Number.isFinite(paddingM)||paddingM<1e-8)throw new TypeError('Invalid rigid surface snapshot or query limits');
    Object.defineProperty(this,'shareProxyFieldGuards',{value:shareProxyFieldGuards,enumerable:true});this.sharedProxyFieldChecks=this.separateProxyFieldChecks=0;
    Object.defineProperty(this,'rootRefinementSlots',{value:rootRefinementSlots,enumerable:true});
    Object.defineProperty(this,'triangleCacheSlots',{value:triangleCacheSlots,enumerable:true});
    Object.defineProperty(this,'nodeClearanceCacheEnabled',{value:nodeClearanceCache,enumerable:true});
    this.root=root;this.maxQueries=maxQueries;this.maxTriangleDepth=maxTriangleDepth;this.paddingM=paddingM;this.disposed=false;
    this.sources=[];this.transforms=[];this.parts=[];root.updateWorldMatrix(true,true);if(!rigid(root.matrixWorld))throw new Error('Body root requires a rigid metre frame');
    const inverse=new Matrix4().copy(root.matrixWorld).invert(),relative=new Matrix4(),instance=new Matrix4(),matrix=new Matrix4(),p=new Vector3(),positions=[],indices=[],partIds=[];
    root.traverse(object=>{
      this.transforms.push({object,parent:object.parent,children:object.children.slice(),matrix:object===root?null:object.matrix.clone()});
      const source=object.geometry,attr=source?.attributes.position;if(!attr)return;
      if(attr.isInterleavedBufferAttribute||!object.isMesh||object.isSkinnedMesh||object.isBatchedMesh||morphActive(object))throw new Error('Surface snapshot requires static rigid mesh hardware');
      const count=object.isInstancedMesh?object.count:1,index=source.index,faces=index?index.count:attr.count;
      if(!Number.isInteger(count)||count<0||faces%3||source.drawRange.start!==0||source.drawRange.count<faces)throw new Error('Surface snapshot requires complete triangles and full draw range');
      this.sources.push({object,source,attr,index,version:attr.version,indexVersion:index?.version,count,instance:object.instanceMatrix,instanceVersion:object.instanceMatrix?.version,morph:object.morphTargetInfluences});
      relative.multiplyMatrices(inverse,object.matrixWorld);
      for(let j=0;j<count;j++){
        if(object.isInstancedMesh){object.getMatrixAt(j,instance);matrix.multiplyMatrices(relative,instance);}else matrix.copy(relative);
        if(!finiteMatrix(matrix)||Math.abs(matrix.determinant())<1e-15)throw new Error('Invalid static hardware transform');
        const start=positions.length/3,part=this.parts.length;this.parts.push({name:object.name||'',instance:object.isInstancedMesh?j:null});
        for(let i=0;i<attr.count;i++){p.fromBufferAttribute(attr,i).applyMatrix4(matrix);if(!Number.isFinite(p.lengthSq())||Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>MAX_LOCAL_M)throw new Error('Invalid or out-of-range hardware vertex');positions.push(p.x,p.y,p.z);}
        for(let i=0;i<faces;i++){const v=index?index.getX(i):i;if(!Number.isInteger(v)||v<0||v>=attr.count)throw new Error('Invalid hardware index');indices.push(start+v);if(i%3===0)partIds.push(part);}
      }
    });
    if(!indices.length)throw new Error('Surface snapshot has no triangles');
    this.position=new Float64Array(positions);this.index=new Uint32Array(indices);this.partIds=new Uint32Array(partIds);
    // Borrow only public BVH topology. Build against owned arrays, never reorder
    // render indices, and derive DOUBLE bounds from the actual copied vertices
    // rather than relying on the library's packed float32 bounds for proof.
    const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(this.position,3));geometry.setIndex(new BufferAttribute(this.index,1));
    const tree=new MeshBVH(geometry,{indirect:true,strategy:CENTER,maxDepth:60,targetLeafSize:8,verbose:false});
    const left=[],right=[],offset=[],counts=[],parents=[],roots=[];let deepest=0;
    for(let r=0;r<MeshBVH.serialize(tree,{cloneBuffers:false}).roots.length;r++)tree.traverse((depth,leaf,_box,start,count)=>{const n=left.length;deepest=Math.max(deepest,depth);left.push(-1);right.push(-1);offset.push(leaf?start:0);counts.push(leaf?count:0);if(!depth)roots.push(n);else{const parent=parents[depth-1];if(left[parent]<0)left[parent]=n;else right[parent]=n;}parents[depth]=n;},r);
    this.left=new Int32Array(left);this.right=new Int32Array(right);this.offset=new Uint32Array(offset);this.counts=new Uint32Array(counts);this.roots=new Uint32Array(roots);
    this.order=new Uint32Array(indices.length/3);for(let i=0;i<this.order.length;i++)this.order[i]=tree.resolveTriangleIndex(i);
    this.bounds=new Float64Array(left.length*6);
    for(let n=left.length-1;n>=0;n--){const b=n*6;for(let k=0;k<3;k++){this.bounds[b+k]=Infinity;this.bounds[b+k+3]=-Infinity;}
      if(left[n]<0){for(let i=offset[n];i<offset[n]+counts[n];i++)for(let j=0;j<3;j++){const v=this.index[this.order[i]*3+j]*3;for(let k=0;k<3;k++){this.bounds[b+k]=Math.min(this.bounds[b+k],this.position[v+k]);this.bounds[b+k+3]=Math.max(this.bounds[b+k+3],this.position[v+k]);}}}
      else for(const child of[left[n],right[n]])for(let k=0;k<3;k++){this.bounds[b+k]=Math.min(this.bounds[b+k],this.bounds[child*6+k]);this.bounds[b+k+3]=Math.max(this.bounds[b+k+3],this.bounds[child*6+k+3]);}
    }
    geometry.dispose();this._nodes=new Int32Array(deepest+roots.length+2);this._tri=new Float64Array((maxTriangleDepth+2)*10);this._point=new Vector3();this._normal=new Vector3();this._matrix=new Matrix4();
    this.result={status:'unresolved',reason:'not-queried',queries:0,nodes:0,triangles:0,subdivisions:0,clearanceLowerBoundM:NaN,distanceM:NaN,point:new Vector3(),normal:new Vector3(),triangle:-1,part:-1};
    if(rootRefinementSlots)this.#rootCache=new SurfaceRootRefinementCache(rootRefinementSlots);
    if(nodeClearanceCache)this.#nodeCache=new SurfaceNodeClearanceCache(left.length);
    if(triangleCacheSlots){this.#triangleCache=new SurfaceTriangleClearanceCache(triangleCacheSlots);this.#trianglePaths=new Float64Array(maxTriangleDepth+2);}
    this.#proxyQuery=(p,n)=>{if(this.#proxyBudget?.innerFieldWork&&(!hasOriginalInnerWorkBudget(this.#proxyBudget)||!hasOriginalFieldQueryKernel(this.#proxyField)))throw new Error('unqualified-inner-work-source');if(this.#proxyBudget&&!this.#proxyBudget.take(0))return NaN;const q=this.#proxyBudget?.innerFieldWork?this.#proxyKernel.call(this.#proxyField,p,this.#proxyBudget):this.#proxyKernel.call(this.#proxyField,p);if(q.status!=='resolved')throw new Error(q.reason);n.copy(q.normal);return q.valueM;};
    this.memoryBytes=[this.position,this.index,this.partIds,this.left,this.right,this.offset,this.counts,this.roots,this.order,this.bounds,this._nodes,this._tri].reduce((s,a)=>s+a.byteLength,0)+(this.#nodeCache?.bytes||0)+(this.#triangleCache?.bytes||0)+(this.#trianglePaths?.byteLength||0)+(this.#rootCache?.bytes||0);
  }
  isCurrent(){
    if(this.disposed)return false;
    this.root.updateWorldMatrix(true,false);if(!rigid(this.root.matrixWorld))return false;
    for(let i=0;i<this.transforms.length;i++){const {object,parent,children,matrix}=this.transforms[i];if((object!==this.root&&object.parent!==parent)||object.children.length!==children.length)return false;for(let j=0;j<children.length;j++)if(object.children[j]!==children[j])return false;if(matrix){if(object.matrixAutoUpdate)object.updateMatrix();for(let k=0;k<16;k++)if(object.matrix.elements[k]!==matrix.elements[k])return false;}}
    for(let i=0;i<this.sources.length;i++){const s=this.sources[i],o=s.object;if(o.geometry!==s.source||s.source.attributes.position!==s.attr||s.attr.version!==s.version||s.source.index!==s.index||s.index?.version!==s.indexVersion||(o.isInstancedMesh?o.count:1)!==s.count||o.instanceMatrix!==s.instance||o.instanceMatrix?.version!==s.instanceVersion||morphActive(o)||s.source.drawRange.start!==0||s.source.drawRange.count<(s.index?s.index.count:s.attr.count))return false;}
    return true;
  }
  _distance(field,x,y,z){
    const r=this.result;if(r.queries>=this.maxQueries){r.status='unresolved';r.reason='query-budget';return NaN;}
    this._point.set(x,y,z);this._normal.set(NaN,NaN,NaN);r.queries++;
    let d;try{d=field(this._point,this._normal);}catch{r.status='invalid';r.reason='field-threw';return NaN;}
    if(!Number.isFinite(d)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z),Math.abs(d))>MAX_LOCAL_M||!Number.isFinite(this._normal.lengthSq())){r.status='invalid';r.reason='nonfinite-or-out-of-range-field';return NaN;}return d;
  }
  _guard(x,y,z,d,radius){return this.paddingM+128*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z)+Math.abs(d)+radius);}
  get nodeCacheStorage(){return this.#nodeCache?.storage??null;}
  writeNodeCacheInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned cache info required');if(this.#nodeCache)return this.#nodeCache.writeInfo(out);out.bytes=0;out.epoch=0;out.ready=false;out.tests=out.hits=out.stores=out.resets=0;return out;}
  get triangleCacheStorage(){return this.#triangleCache?.storage??null;}
  get triangleCachePathStorage(){return this.#trianglePaths;}
  writeTriangleCacheInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned cache info required');if(this.#triangleCache)this.#triangleCache.writeInfo(out);else{out.bytes=out.epoch=out.tests=out.hits=out.stores=out.resets=out.slots=out.probes=out.collisions=0;out.ready=false;}out.pathBytes=this.#trianglePaths?.byteLength||0;out.typedBytes=out.bytes+out.pathBytes;return out;}
  get rootRefinementStorage(){return this.#rootCache?.storage??null;}
  writeRootRefinementInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned cache info required');if(this.#rootCache)return this.#rootCache.writeInfo(out);out.bytes=out.epoch=out.tests=out.hits=out.stores=out.resets=out.slots=out.probes=out.collisions=0;out.ready=false;return out;}
  query(field,bodyToField,marginM=0){
    this.sharedProxyFieldChecks=this.separateProxyFieldChecks=0;
    this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();this.#nodeCache?.resetCounts();this.#triangleCache?.resetCounts();this.#rootCache?.resetCounts();if(this.#proxyBusy)this.#proxyGeneration++;
    return this.#runQuery(field,bodyToField,marginM,false);
  }
  #fieldCurrent(window,field,revision){
    // Eligibility only: the mandatory original window call at this checkpoint
    // performs the actual field check. Preserve a separately captured revision.
    if(this.shareProxyFieldGuards&&hasOriginalWindowFieldDataGuards(window,field)&&field.revision===revision){this.sharedProxyFieldChecks++;return true;}
    this.separateProxyFieldChecks++;return field.isCurrent(revision);
  }
  queryProxyWindow(window,bodyToField,marginM=0,budget=null,revision=window?.revision){
    this.sharedProxyFieldChecks=this.separateProxyFieldChecks=0;
    const r=resetResult(this),generation=++this.#proxyGeneration;this.#nodeCache?.resetCounts();this.#triangleCache?.resetCounts();this.#rootCache?.resetCounts();
    if(this.#proxyBusy){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='invalid';r.reason='reentrant-proxy-surface';r.clearanceLowerBoundM=NaN;return r;}
    this.#proxyBusy=true;let field=null,fieldRevision,fieldGuard,query;
    try{
      field=window?.field;fieldRevision=field?.revision;fieldGuard=field?.arithmeticGuardM;query=field?.query;
      if(!(window instanceof ColliderMotionWindow)||window.revision!==revision||!window.isCurrent(revision)||!(field instanceof ColliderUnionField)||!this.#fieldCurrent(window,field,fieldRevision)||!Number.isFinite(fieldGuard)||fieldGuard<0||typeof query!=='function'||budget!==null&&!(budget instanceof ExclusionWorkBudget)||!Number.isFinite(window.startTimeS)||!Number.isFinite(window.endTimeS)||!(window.endTimeS>window.startTimeS)||window.endTimeS-window.startTimeS>1||window.durationS!==window.endTimeS-window.startTimeS||!Number.isFinite(window.timePaddingS)||window.timePaddingS<0||window.timePaddingS>1e-6){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='invalid';r.reason='invalid-proxy-cache-scope';r.clearanceLowerBoundM=NaN;return r;}
      if(budget?.innerFieldWork&&(!hasOriginalInnerWorkBudget(budget)||!hasOriginalFieldQueryKernel(field))){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='unresolved';r.reason='unqualified-inner-work-source';r.clearanceLowerBoundM=NaN;return r;}
      if(budget&&(budget.frame<0||budget.exhausted)){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;r.clearanceLowerBoundM=NaN;return r;}
      if(generation!==this.#proxyGeneration){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='invalid';r.reason='reentrant-proxy-source';r.clearanceLowerBoundM=NaN;return r;}
      const start=window.startTimeS,end=window.endTimeS,padding=window.timePaddingS,duration=window.durationS,surfacePadding=this.paddingM;
      this.#proxyField=field;this.#proxyKernel=query;this.#proxyBudget=budget;const eligible=!!(this.#nodeCache||this.#triangleCache||this.#rootCache)&&hasOriginalWindowFieldGuards(window,field)&&originalQuery(field);
      if(eligible){this.#nodeCache?.bind(window,revision,field,fieldRevision,fieldGuard,surfacePadding,query);this.#triangleCache?.bind(window,revision,field,fieldRevision,fieldGuard,surfacePadding,query);this.#rootCache?.bind(window,revision,field,fieldRevision,fieldGuard,surfacePadding,query);}else{this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();}
      this.#runQuery(this.#proxyQuery,bodyToField,marginM,eligible);
      if(generation!==this.#proxyGeneration||field!==window.field||!Object.is(field.revision,fieldRevision)||field.query!==query||!Object.is(field.arithmeticGuardM,fieldGuard)||!Object.is(this.paddingM,surfacePadding)||window.revision!==revision||window.startTimeS!==start||window.endTimeS!==end||window.timePaddingS!==padding||window.durationS!==duration||!this.#fieldCurrent(window,field,fieldRevision)||!window.isCurrent(revision)||!this.isCurrent()){r.status='invalid';r.reason='source-changed-during-cached-surface';r.clearanceLowerBoundM=NaN;}
      // Source checkers may read owner accessors. Pin again AFTER those reads,
      // so a late reentrant generic query cannot replace this borrowed result.
      if(generation!==this.#proxyGeneration||field!==window.field||!Object.is(field.revision,fieldRevision)||field.query!==query||!Object.is(field.arithmeticGuardM,fieldGuard)||!Object.is(this.paddingM,surfacePadding)||window.revision!==revision||window.startTimeS!==start||window.endTimeS!==end||window.timePaddingS!==padding||window.durationS!==duration){r.status='invalid';r.reason='source-changed-after-cached-surface-checks';r.clearanceLowerBoundM=NaN;}
      if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;r.clearanceLowerBoundM=NaN;}
      if(r.status!=='clear'){this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();}return r;
    }catch{this.#nodeCache?.invalidate();this.#triangleCache?.invalidate();this.#rootCache?.invalidate();r.status='invalid';r.reason='proxy-surface-threw';r.clearanceLowerBoundM=NaN;return r;}
    finally{this.#proxyBusy=false;this.#proxyField=this.#proxyBudget=this.#proxyKernel=null;}
  }
  #runQuery(field,bodyToField,marginM,allowCache){
    const r=resetResult(this);
    if(typeof field!=='function'||!rigid(bodyToField)||!Number.isFinite(marginM)||marginM<0||marginM>MAX_LOCAL_M||!this.isCurrent()){r.status='invalid';r.reason='invalid-or-stale-snapshot-pose';return r;}
    this._matrix.copy(bodyToField);const e=this._matrix.elements,scale=normUpper(e),b=this.bounds,t=this._tri;let size=0,minimum=Infinity,unresolved=false;
    for(let i=0;i<this.roots.length;i++)this._nodes[size++]=this.roots[i];
    while(size){const n=this._nodes[--size],bi=n*6,cx=(b[bi]+b[bi+3])/2,cy=(b[bi+1]+b[bi+4])/2,cz=(b[bi+2]+b[bi+5])/2;
      const x=e[0]*cx+e[4]*cy+e[8]*cz+e[12],y=e[1]*cx+e[5]*cy+e[9]*cz+e[13],z=e[2]*cx+e[6]*cy+e[10]*cz+e[14],radius=.5*Math.hypot(b[bi+3]-b[bi],b[bi+4]-b[bi+1],b[bi+5]-b[bi+2])*scale;
      if(allowCache&&this.#nodeCache&&this.#nodeCache.tests+(this.#triangleCache?.probes||0)+(this.#rootCache?.probes||0)<this.maxQueries){const cached=this.#nodeCache.clearLower(n,x,y,z,radius,marginM);if(Number.isFinite(cached)){r.nodes++;minimum=Math.min(minimum,cached);continue;}}
      const d=this._distance(field,x,y,z);r.nodes++;if(!Number.isFinite(d))return r;if(allowCache)this.#nodeCache?.store(n,x,y,z,d);const lower=d-radius-this._guard(x,y,z,d,radius);
      if(lower>marginM){minimum=Math.min(minimum,lower);continue;}
      // A negative BOUND centre is not a surface witness: it may lie in a hole.
      if(this.left[n]>=0){this._nodes[size++]=this.left[n];this._nodes[size++]=this.right[n];continue;}
      for(let i=this.offset[n];i<this.offset[n]+this.counts[n];i++){
        const face=this.order[i];r.triangles++;
        for(let j=0;j<3;j++){const v=this.index[face*3+j]*3,px=this.position[v],py=this.position[v+1],pz=this.position[v+2];t[j*3]=e[0]*px+e[4]*py+e[8]*pz+e[12];t[j*3+1]=e[1]*px+e[5]*py+e[9]*pz+e[13];t[j*3+2]=e[2]*px+e[6]*py+e[10]*pz+e[14];}t[9]=0;let pending=1;if(this.#trianglePaths)this.#trianglePaths[0]=1;
        while(pending){const k=(--pending)*10,ax=t[k],ay=t[k+1],az=t[k+2],bx=t[k+3],by=t[k+4],bz=t[k+5],cx=t[k+6],cy=t[k+7],cz=t[k+8],depth=t[k+9],pathCode=this.#trianglePaths?this.#trianglePaths[k/10]:0,x=(ax+bx+cx)/3,y=(ay+by+cy)/3,z=(az+bz+cz)/3;
          const radius=Math.max(Math.hypot(x-ax,y-ay,z-az),Math.hypot(x-bx,y-by,z-bz),Math.hypot(x-cx,y-cy,z-cz));
          if(allowCache&&this.#triangleCache&&depth>0&&(this.#nodeCache?.tests||0)+this.#triangleCache.probes+(this.#rootCache?.probes||0)<this.maxQueries){const cached=this.#triangleCache.clearTriangleLower(face,pathCode,x,y,z,radius,marginM);if(Number.isFinite(cached)){minimum=Math.min(minimum,cached);continue;}}
          const refine=allowCache&&this.#rootCache&&depth===0&&this.maxTriangleDepth>0&&(this.#nodeCache?.tests||0)+(this.#triangleCache?.probes||0)+this.#rootCache.probes<this.maxQueries&&this.#rootCache.mustRefine(face,x,y,z,radius,marginM);
          if(!refine){
            const d=this._distance(field,x,y,z);if(!Number.isFinite(d))return r;if(allowCache&&depth===0)this.#rootCache?.storeRoot(face,x,y,z,d);if(allowCache&&depth>0)this.#triangleCache?.storeTriangle(face,pathCode,x,y,z,d);const guard=this._guard(x,y,z,d,radius),lower=d-radius-guard;
            if(d+guard<=marginM){r.status='contact';r.reason='triangle-point';r.distanceM=d;r.point.copy(this._point);r.normal.copy(this._normal);r.triangle=face;r.part=this.partIds[face];return r;}
            if(lower>marginM){minimum=Math.min(minimum,lower);continue;}
            if(depth>=this.maxTriangleDepth){unresolved=true;continue;}
          }
          // Longest-edge bisection, depth-first, with a constructor-owned stack.
          const ab=(ax-bx)**2+(ay-by)**2+(az-bz)**2,bc=(bx-cx)**2+(by-cy)**2+(bz-cz)**2,ca=(cx-ax)**2+(cy-ay)**2+(cz-az)**2;
          let ux=ax,uy=ay,uz=az,vx=bx,vy=by,vz=bz,wx=cx,wy=cy,wz=cz;
          if(bc>=ab&&bc>=ca){ux=bx;uy=by;uz=bz;vx=cx;vy=cy;vz=cz;wx=ax;wy=ay;wz=az;}else if(ca>=ab&&ca>=bc){ux=cx;uy=cy;uz=cz;vx=ax;vy=ay;vz=az;wx=bx;wy=by;wz=bz;}
          const mx=(ux+vx)/2,my=(uy+vy)/2,mz=(uz+vz)/2,a=pending*10,b=a+10;
          t[a]=ux;t[a+1]=uy;t[a+2]=uz;t[a+3]=mx;t[a+4]=my;t[a+5]=mz;t[a+6]=wx;t[a+7]=wy;t[a+8]=wz;t[a+9]=depth+1;
          t[b]=mx;t[b+1]=my;t[b+2]=mz;t[b+3]=vx;t[b+4]=vy;t[b+5]=vz;t[b+6]=wx;t[b+7]=wy;t[b+8]=wz;t[b+9]=depth+1;if(this.#trianglePaths){this.#trianglePaths[pending]=pathCode*2;this.#trianglePaths[pending+1]=pathCode*2+1;}pending+=2;r.subdivisions++;
        }
      }
    }
    r.status=unresolved?'unresolved':'clear';r.reason=unresolved?'triangle-depth':'all-triangles';if(!unresolved)r.clearanceLowerBoundM=minimum;return r;
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.#proxyGeneration++;this.#nodeCache?.dispose();this.#triangleCache?.dispose();this.#rootCache?.dispose();this.#trianglePaths=null;this.sources.length=this.transforms.length=this.parts.length=0;for(const key of['position','index','partIds','left','right','offset','counts','roots','order','bounds','_nodes','_tri'])this[key]=null;}
}
