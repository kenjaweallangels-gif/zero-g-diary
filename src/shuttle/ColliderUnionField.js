import {Vector3,Quaternion,Matrix4} from 'three';
import {colliderDistance} from '../player/Collision.js';
import {isImmutablePrismProperty} from '../core/ImmutablePrismShape.js';
import {compileGuardRuns,guardRunsCurrent,releaseGuardRuns} from './GuardRuns.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget,takeExclusionFieldNode,exclusionBudgetKernel} from './ExclusionWorkBudget.js';

const lookupGetter=Object.prototype.__lookupGetter__;
const LIMIT=1e6;
const vector=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=LIMIT;
const quaternion=q=>q?.isQuaternion&&[q.x,q.y,q.z,q.w].every(Number.isFinite)&&Math.abs(q.lengthSq()-1)<=1e-12;

/** Frozen instantaneous field of an EXPLICIT collider list, in its metre frame.
 * Flattened compound leaves are copied; borrowed compound scratch/bounds are
 * never used. The minimum of primitive signed distances is1-Lipschitz. Outside
 * the union it is its distance; inside overlaps it is not the exposed-union exit
 * distance and its selected normal is NOT qualified for forces.
 *
 * These are game proxies, not a certificate of render coverage/containment or
 * future moving geometry. isCurrent() must be checked around an assessment;
 * query() intentionally remains a query of the immutable historical snapshot.
 * No collider is silently skipped, and no field is installed in the App. */
export class ColliderUnionField{
  #candidate=-1;
  constructor(colliders,{leafSize=8,maxLeaves=32768,maxDepth=12,maxNodeVisits=65536,paddingM=1e-8,rootPaddingM=null,prismBounds=false,boxBounds=false,nodeIntervals=false,boxKernel=false,prismKernel=false,nearestCandidate=false}={}){
    if(typeof nearestCandidate!=='boolean'||typeof prismKernel!=='boolean'||prismKernel&&!prismBounds||typeof boxKernel!=='boolean'||typeof nodeIntervals!=='boolean'||typeof boxBounds!=='boolean'||typeof prismBounds!=='boolean'||!Array.isArray(colliders)||!colliders.length||!Number.isInteger(leafSize)||leafSize<1||leafSize>64||!Number.isInteger(maxLeaves)||maxLeaves<1||maxLeaves>131072||!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>32||!Number.isInteger(maxNodeVisits)||maxNodeVisits<1||maxNodeVisits>1048576||!Number.isFinite(paddingM)||paddingM<1e-8)throw new RangeError('Invalid collider field source or budgets');
    Object.defineProperty(this,'nearestCandidate',{value:nearestCandidate,enumerable:true});this.candidateTests=0;
    Object.defineProperty(this,'prismKernel',{value:prismKernel,enumerable:true});
    Object.defineProperty(this,'boxKernel',{value:boxKernel,enumerable:true});this._boxPoint=boxKernel?new Vector3():null;
    Object.defineProperty(this,'nodeIntervals',{value:nodeIntervals,enumerable:true});this._nodeLower=this._nodeUpper=0;this.nodeIntervalTests=this.nodeBoundFallbacks=0;
    Object.defineProperty(this,'boxBounds',{value:boxBounds,enumerable:true});this.boxLowerTests=this.boxPrunes=0;
    Object.defineProperty(this,'prismBounds',{value:prismBounds,enumerable:true});this._prismPoint=prismBounds?new Vector3():null;this._prismQuaternion=prismBounds?new Quaternion():null;this._preparedPrism=null;this._prismMaximum=this._prismNx=this._prismNy=0;this.prismLowerTests=this.prismPrunes=this.prismPlaneTests=0;
    this._checks=[];this._leaves=[];this._disposed=false;this.maxNodeVisits=maxNodeVisits;this.paddingM=paddingM;
    const checks=this._checks,leaves=this._leaves,path=new Set(),bounds=[],parentQ=new Quaternion(),parentP=new Vector3(),matrix=new Matrix4(),p=new Vector3();let magnitude=1,normalizationError=0,compounds=0;
    const watch=(object,key)=>{if(!isImmutablePrismProperty(object,key))checks.push({object,key,value:object[key]});return object[key];};
    const watchVector=(object,key)=>{const v=watch(object,key);if(!vector(v))throw new RangeError('Invalid collider vector: '+key);for(const k of['x','y','z'])watch(v,k);return v;};
    const watchQuaternion=(object,key)=>{const q=watch(object,key);if(!quaternion(q))throw new RangeError('Invalid/nonunit collider quaternion');for(const k of['x','y','z','w'])watch(q,k);normalizationError=Math.max(normalizationError,Math.abs(q.lengthSq()-1));return q;};
    const positive=(object,key)=>{const n=watch(object,key);if(!Number.isFinite(n)||n<=0||n>LIMIT)throw new RangeError('Invalid collider extent: '+key);return n;};
    const list=(a)=>{if(!Array.isArray(a)&&!ArrayBuffer.isView(a))throw new RangeError('Invalid collider list/buffer');watch(a,'length');for(let i=0;i<a.length;i++)watch(a,i);};
    list(colliders);
    if(rootPaddingM!==null){if(!(rootPaddingM instanceof Float64Array)||rootPaddingM.length!==colliders.length)throw new RangeError('One copied finite motion padding per collider root required');list(rootPaddingM);for(const p of rootPaddingM)if(!Number.isFinite(p)||p<0||p>1e3)throw new RangeError('Invalid collider root motion padding');}
    const visit=(c,position,rotation,depth,rootIndex)=>{
      if(!c||typeof c!=='object'||path.has(c)||depth>maxDepth)throw new RangeError('Cyclic or over-depth collider compound');path.add(c);const type=watch(c,'type'),name=typeof c.name==='string'?c.name:'';
      if(type==='compound'){
        compounds++;const center=watchVector(c,'center'),q=watchQuaternion(c,'quaternion'),children=watch(c,'children');list(children);if(!children.length)throw new RangeError('Empty collider compound');
        const nextP=center.clone().applyQuaternion(rotation).add(position),nextQ=rotation.clone().multiply(q).normalize();for(let i=0;i<children.length;i++)visit(children[i],nextP,nextQ,depth+1,rootIndex);
      }else{
        if(leaves.length>=maxLeaves)throw new RangeError('Collider leaf budget exceeded');let leaf;
        if(type==='sphere')leaf={type,center:watchVector(c,'center').clone().applyQuaternion(rotation).add(position),radius:positive(c,'radius')};
        else if(type==='capsule'||type==='cyl'){
          const a=watchVector(c,'a').clone().applyQuaternion(rotation).add(position),b=watchVector(c,'b').clone().applyQuaternion(rotation).add(position),radius=positive(c,type==='cyl'?'r':'radius');
          if(type==='cyl'&&a.distanceToSquared(b)<=1e-20)throw new RangeError('Degenerate finite cylinder');leaf={type,a,b,radius,r:radius};
        }else if(type==='box'||type==='prism'){
          const center=watchVector(c,'center').clone().applyQuaternion(rotation).add(position),q=rotation.clone().multiply(watchQuaternion(c,'quaternion')).normalize();
          if(type==='box'){const halfSize=watchVector(c,'halfSize').clone();if(Math.min(halfSize.x,halfSize.y,halfSize.z)<=0)throw new RangeError('Nonpositive box half size');leaf={type,center,quaternion:q,halfSize};if(boxKernel)leaf.boxInverse=q.clone().invert();}
          else{
            const shape=watch(c,'shape'),points=watch(shape,'points'),planes=watch(shape,'planes'),halfDepth=positive(shape,'halfDepth');list(points);list(planes);
            if(points.length<6||points.length%2||planes.length!==points.length*1.5)throw new RangeError('Invalid convex prism shape');
            // Existing pressure hatches use CW points with outward planes;
            // H1/material wedges use CCW. Winding alone must not reject a solid.
            let area=0;for(let i=0;i<points.length;i+=2){const j=(i+2)%points.length;area+=points[i]*points[j+1]-points[i+1]*points[j];}if(!Number.isFinite(area)||Math.abs(area)<=1e-16)throw new RangeError('Degenerate prism area');const sign=Math.sign(area);
            const ownedPlanes=new Float64Array(planes.length);
            for(let i=0;i<points.length;i+=2){const j=(i+2)%points.length,x=points[i],y=points[i+1],dx=points[j]-x,dy=points[j+1]-y,length=Math.hypot(dx,dy),at=i/2*3,nx=planes[at],ny=planes[at+1],offset=planes[at+2];
              if(![x,y,nx,ny,offset].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(y),Math.abs(offset))>LIMIT||!(length>1e-10)||Math.abs(nx-sign*dy/length)>1e-10||Math.abs(ny+sign*dx/length)>1e-10||Math.abs(offset-sign*(dy*x-dx*y)/length)>1e-8)throw new RangeError('Prism plane/vertex mismatch at root'+rootIndex+' '+(colliders[rootIndex]?.name||''));
              for(let k=0;k<points.length;k+=2)if(nx*points[k]+ny*points[k+1]-offset>1e-8)throw new RangeError('Nonconvex prism');
              // Compile unit planes from the copied point geometry, instead of
              // inheriting a near-unit source normal's spatial slope error.
              ownedPlanes[at]=sign*dy/length;ownedPlanes[at+1]=-sign*dx/length;ownedPlanes[at+2]=sign*(dy*x-dx*y)/length;}
            leaf={type,center,quaternion:q,shape:{points:Float64Array.from(points),planes:ownedPlanes,halfDepth}};
            if(prismKernel){leaf.prismInverse=q.clone().invert();const p=leaf.shape.points,data=leaf.shape.edgeData=new Float64Array(p.length/2*3);for(let i=0,k=0;i<p.length;i+=2,k+=3){const j=(i+2)%p.length,dx=p[j]-p[i],dy=p[j+1]-p[i+1];data[k]=dx;data[k+1]=dy;data[k+2]=dx*dx+dy*dy;}}
            if(prismBounds){
              // Source coherence allows tiny plane/vertex residuals. Enclose ALL
              // copied vertices before treating an edge plane as a distance bound.
              let slack=0,scale=1,normalError=0;
              for(let i=0;i<points.length;i+=2)scale=Math.max(scale,Math.abs(points[i])+Math.abs(points[i+1]));
              for(let i=0;i<ownedPlanes.length;i+=3){const nx=ownedPlanes[i],ny=ownedPlanes[i+1],d=ownedPlanes[i+2];scale=Math.max(scale,Math.abs(d));normalError=Math.max(normalError,Math.abs(Math.hypot(nx,ny)-1)+32*Number.EPSILON);for(let j=0;j<points.length;j+=2)slack=Math.max(slack,nx*points[j]+ny*points[j+1]-d);}
              leaf.shape.supportSlackM=slack+256*Number.EPSILON*(1+scale);leaf.shape.supportMagnitudeM=scale;leaf.shape.supportNormalError=normalError;
            }
          }
        }else throw new RangeError('Unsupported collider type: '+type);
        leaf.sourceIndex=rootIndex;leaf.name=name;leaf.motionPaddingM=rootPaddingM?.[rootIndex]??0;const box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
        const include=(v,r=0)=>{if(!vector(v))throw new RangeError('Transformed collider outside metre domain');for(let axis=0;axis<3;axis++){const x=v.getComponent(axis);box[axis]=Math.min(box[axis],x-r);box[axis+3]=Math.max(box[axis+3],x+r);magnitude=Math.max(magnitude,Math.abs(x)+r);}};
        if(type==='sphere')include(leaf.center,leaf.radius);
        else if(type==='capsule'||type==='cyl'){include(leaf.a,leaf.radius);include(leaf.b,leaf.radius);}
        else if(type==='box'){matrix.makeRotationFromQuaternion(leaf.quaternion);const e=matrix.elements,h=leaf.halfSize;for(let axis=0;axis<3;axis++){const size=Math.abs(e[axis])*h.x+Math.abs(e[axis+4])*h.y+Math.abs(e[axis+8])*h.z,x=leaf.center.getComponent(axis);box[axis]=x-size;box[axis+3]=x+size;magnitude=Math.max(magnitude,Math.abs(x)+size);}}
        else for(let i=0;i<leaf.shape.points.length;i+=2)for(const z of[-leaf.shape.halfDepth,leaf.shape.halfDepth])include(p.set(leaf.shape.points[i],leaf.shape.points[i+1],z).applyQuaternion(leaf.quaternion).add(leaf.center));
        for(let axis=0;axis<3;axis++){box[axis]-=leaf.motionPaddingM;box[axis+3]+=leaf.motionPaddingM;magnitude=Math.max(magnitude,Math.abs(box[axis]),Math.abs(box[axis+3]));}
        if(box.some(x=>!Number.isFinite(x)||Math.abs(x)>LIMIT))throw new RangeError('Collider bound outside metre domain');leaf.boundCenter=new Vector3((box[0]+box[3])*.5,(box[1]+box[4])*.5,(box[2]+box[5])*.5);leaf.boundRadius=.5*Math.hypot(box[3]-box[0],box[4]-box[1],box[5]-box[2])*(1+32*Number.EPSILON);if(boxBounds&&type==='box')this._cacheBoxBounds(leaf,box,0);leaves.push(leaf);bounds.push(box);
      }path.delete(c);
    };
    for(let i=0;i<colliders.length;i++)visit(colliders[i],parentP,parentQ,0,i);
    if(!leaves.length)throw new RangeError('No collider solids');
    const order=Uint32Array.from(leaves,(_,i)=>i),nodes=[];
    const build=(start,count)=>{
      const index=nodes.length,box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity],n={box,start,count,left:-1,right:-1};nodes.push(n);
      for(let j=start;j<start+count;j++){const b=bounds[order[j]];for(let axis=0;axis<3;axis++){box[axis]=Math.min(box[axis],b[axis]);box[axis+3]=Math.max(box[axis+3],b[axis+3]);}}
      if(count>leafSize){let axis=0;for(let a=1;a<3;a++)if(box[a+3]-box[a]>box[axis+3]-box[axis])axis=a;order.subarray(start,start+count).sort((a,b)=>(bounds[a][axis]+bounds[a][axis+3])-(bounds[b][axis]+bounds[b][axis+3])||a-b);const half=count>>1;n.left=build(start,half);n.right=build(start+half,count-half);n.count=0;}return index;
    };build(0,leaves.length);
    this._bounds=new Float64Array(nodes.length*6);this._links=new Int32Array(nodes.length*2);this._ranges=new Uint32Array(nodes.length*2);this._order=order;this._stack=new Int32Array(nodes.length);this._stackLower=new Float64Array(nodes.length);this._stackUpper=nodeIntervals?new Float64Array(nodes.length):null;
    for(let i=0;i<nodes.length;i++){const n=nodes[i];this._bounds.set(n.box,i*6);this._links[i*2]=n.left;this._links[i*2+1]=n.right;this._ranges[i*2]=n.start;this._ranges[i*2+1]=n.count;}
    this._point=new Vector3();this._normal=new Vector3();this.arithmeticGuardM=paddingM+2048*Number.EPSILON*(1+magnitude)+16*(maxDepth+1)*normalizationError*(1+magnitude);
    this.result={status:'invalid',reason:'not-queried',valueM:NaN,normal:new Vector3(NaN,NaN,NaN),primitiveIndex:-1,sourceIndex:-1,nodeVisits:0,primitiveTests:0,arithmeticGuardM:this.arithmeticGuardM,normalForForces:false};
    const guardRuns=compileGuardRuns(this,checks);
    this.stats=Object.freeze({sourceRoots:colliders.length,compounds,primitiveLeaves:leaves.length,paddedLeaves:leaves.reduce((s,l)=>s+(l.motionPaddingM>0),0),maximumMotionPaddingM:leaves.reduce((s,l)=>Math.max(s,l.motionPaddingM),0),bvhNodes:nodes.length,guardChecks:checks.length,guardRuns:guardRuns.runs,guardVectorRuns:guardRuns.xyz,guardQuaternionRuns:guardRuns.xyzw,typedArrayBytes:this._bounds.byteLength+this._links.byteLength+this._ranges.byteLength+order.byteLength+this._stack.byteLength+this._stackLower.byteLength+(this._stackUpper?.byteLength||0)+leaves.reduce((s,l)=>s+(l.shape?l.shape.points.byteLength+l.shape.planes.byteLength+(l.shape.edgeData?.byteLength||0):0),0),prismBounds,prismScratchObjects:prismBounds?2:0,nodeIntervals,nodeIntervalBytes:this._stackUpper?.byteLength||0,boxBounds,boxBoundScalars:boxBounds?6*leaves.reduce((n,l)=>n+(l.type==='box'),0):0,...(boxKernel?{boxKernel:true,boxKernelPoseObjects:leaves.reduce((n,l)=>n+(l.type==='box'),0),boxKernelScratchObjects:1}:{}),...(nearestCandidate?{nearestCandidate:true}:{}),...(prismKernel?{prismKernel:true,prismKernelPoseObjects:leaves.reduce((n,l)=>n+(l.type==='prism'),0),prismKernelEdgeBytes:leaves.reduce((n,l)=>n+(l.shape?.edgeData?.byteLength||0),0)}:{}),scope:'Frozen explicit game proxies, optionally expanded by caller-qualified root motion bounds; no render/force coverage'});
  }
  isCurrent(){if(this._disposed)return false;const checks=this._checks;if(!guardRunsCurrent(this,checks))return false;return !this._disposed&&this._checks===checks;}
  get leafCount(){return this._leaves.length;}
  /** One strict interior seed of each copied convex positive primitive. With
   * separate boundary exclusion, its inside/outside component cannot change
   * within this connected leaf. Does not itself prove boundary exclusion. */
  writeLeafInteriorPoint(index,out){
    if(!out?.isVector3)throw new TypeError('Caller-owned interior point required');
    if(this._disposed||!Number.isInteger(index)||index<0||index>=this._leaves.length){out.set(NaN,NaN,NaN);return false;}
    const leaf=this._leaves[index];
    if(leaf.type==='capsule'||leaf.type==='cyl')out.copy(leaf.a).add(leaf.b).multiplyScalar(.5);
    else if(leaf.type==='prism'){const p=leaf.shape.points;let x=0,y=0;for(let i=0;i<p.length;i+=2){x+=p[i];y+=p[i+1];}out.set(x/(p.length/2),y/(p.length/2),0).applyQuaternion(leaf.quaternion).add(leaf.center);}
    else out.copy(leaf.center);return true;
  }
  writeLeafInfo(index,out){
    if(!out||typeof out!=='object')throw new TypeError('Caller-owned leaf info required');
    const valid=!this._disposed&&Number.isInteger(index)&&index>=0&&index<this._leaves.length,leaf=valid?this._leaves[index]:null;
    out.status=valid?'available':'invalid';out.index=valid?index:-1;out.sourceIndex=leaf?.sourceIndex??-1;out.name=leaf?.name??'';out.type=leaf?.type??'';out.motionPaddingM=leaf?.motionPaddingM??NaN;return out;
  }
  /** Copied leaf enclosure, independent of its interior seed. In particular a
   * long leaf can reach an open body part whose bounds do not contain the seed. */
  writeLeafBoundingSphere(index,outCenter){
    if(!outCenter?.isVector3)throw new TypeError('Caller-owned bound center required');
    if(this._disposed||!Number.isInteger(index)||index<0||index>=this._leaves.length){outCenter.set(NaN,NaN,NaN);return NaN;}
    const leaf=this._leaves[index];outCenter.copy(leaf.boundCenter);return leaf.boundRadius+this.arithmeticGuardM;
  }
  _distance(leaf){
    if(this._preparedPrism===leaf){this._preparedPrism=null;return this.prismKernel?this.#preparedPrismDistance(leaf):this._preparedPrismDistance(leaf);}
    if(this.boxKernel&&leaf.type==='box')return this.#boxDistance(leaf);
    if(leaf.type!=='sphere'&&leaf.type!=='capsule')return colliderDistance(leaf,this._point,this._normal);
    // The player kernel deliberately rounds the near-axis (<1um) scalar to-r.
    // Keep the exact scalar here: a discontinuous fallback is not1-Lipschitz.
    const p=this._point,c=leaf.type==='sphere'?leaf.center:leaf.a;let t=0;
    if(leaf.type==='capsule'){const dx=leaf.b.x-c.x,dy=leaf.b.y-c.y,dz=leaf.b.z-c.z,l2=dx*dx+dy*dy+dz*dz;if(l2>0)t=Math.max(0,Math.min(1,((p.x-c.x)*dx+(p.y-c.y)*dy+(p.z-c.z)*dz)/l2));}
    const x=p.x-c.x-(leaf.type==='capsule'?t*(leaf.b.x-c.x):0),y=p.y-c.y-(leaf.type==='capsule'?t*(leaf.b.y-c.y):0),z=p.z-c.z-(leaf.type==='capsule'?t*(leaf.b.z-c.z):0),length=Math.hypot(x,y,z);
    if(length>0)this._normal.set(x/length,y/length,z/length);else this._normal.set(0,0,0);return length-leaf.radius;
  }
  #boxDistance(leaf){
    // Keep the legacy arithmetic/ties, but use field-owned scratch and the
    // copied pose inverse. Refit refreshes it before the field becomes ready.
    const p=this._boxPoint.subVectors(this._point,leaf.center).applyQuaternion(leaf.boxInverse),h=leaf.halfSize,ax=Math.abs(p.x),ay=Math.abs(p.y),az=Math.abs(p.z),n=this._normal;
    if(ax<=h.x&&ay<=h.y&&az<=h.z){
      const dx=h.x-ax,dy=h.y-ay,dz=h.z-az;let distance;
      if(dx<=dy&&dx<=dz){n.set(p.x<0?-1:1,0,0);distance=-dx;}else if(dy<=dz){n.set(0,p.y<0?-1:1,0);distance=-dy;}else{n.set(0,0,p.z<0?-1:1);distance=-dz;}
      n.applyQuaternion(leaf.quaternion);return distance;
    }
    const x=p.x-Math.max(-h.x,Math.min(h.x,p.x)),y=p.y-Math.max(-h.y,Math.min(h.y,p.y)),z=p.z-Math.max(-h.z,Math.min(h.z,p.z)),length=Math.sqrt(x*x+y*y+z*z);
    n.set(x,y,z).multiplyScalar(1/Math.max(length,1e-9)).applyQuaternion(leaf.quaternion);return length;
  }
  _preparePrism(leaf,best){
    this._preparedPrism=null;this.prismLowerTests++;const inverse=this.prismKernel?leaf.prismInverse:this._prismQuaternion.copy(leaf.quaternion).invert();this._prismPoint.subVectors(this._point,leaf.center).applyQuaternion(inverse);
    const p=this._prismPoint,shape=leaf.shape,planes=shape.planes,x=p.x,y=p.y;let threshold=Infinity;
    if(Number.isFinite(best)){
      const magnitude=1+Math.abs(x)+Math.abs(y)+Math.abs(p.z)+Math.abs(this._point.x)+Math.abs(this._point.y)+Math.abs(this._point.z)+Math.abs(leaf.center.x)+Math.abs(leaf.center.y)+Math.abs(leaf.center.z)+Math.abs(best)+shape.halfDepth+leaf.motionPaddingM;
      const guard=this.arithmeticGuardM+shape.supportSlackM+shape.supportNormalError*(Math.abs(x)+Math.abs(y)+shape.supportMagnitudeM)+256*Number.EPSILON*magnitude;
      threshold=best+leaf.motionPaddingM+guard;
      if(Math.abs(p.z)-shape.halfDepth>threshold)return true;
    }
    let maximum=-Infinity,nx=1,ny=0;
    for(let i=0;i<planes.length;i+=3){const d=planes[i]*x+planes[i+1]*y-planes[i+2];this.prismPlaneTests++;if(d>threshold)return true;if(d>maximum){maximum=d;nx=planes[i];ny=planes[i+1];}}
    this._prismMaximum=maximum;this._prismNx=nx;this._prismNy=ny;this._preparedPrism=leaf;return false;
  }
  _preparedPrismDistance(leaf){
    const c=leaf,_lp=this._prismPoint,outN=this._normal,{points,halfDepth}=leaf.shape,x=_lp.x,y=_lp.y,maximum=this._prismMaximum;let nx=this._prismNx,ny=this._prismNy;
      let radial = maximum;
      if (maximum > 0) {
        // Outside a polygon corner the closest segment, not its infinite plane,
        // determines both distance and normal. This keeps sliding continuous.
        let minimum = Infinity, cx = 0, cy = 0;
        for (let i = 0; i < points.length; i += 2) {
          const j = (i + 2) % points.length;
          const dx = points[j] - points[i], dy = points[j + 1] - points[i + 1];
          const t = Math.max(0, Math.min(1, ((x - points[i]) * dx + (y - points[i + 1]) * dy) / (dx * dx + dy * dy)));
          const px = points[i] + t * dx, py = points[i + 1] + t * dy;
          const d = (x - px) ** 2 + (y - py) ** 2;
          if (d < minimum) { minimum = d; cx = px; cy = py; }
        }
        radial = Math.sqrt(minimum);
        if (radial > 1e-12) { nx = (x - cx) / radial; ny = (y - cy) / radial; }
      }
      const axial = Math.abs(_lp.z) - halfDepth, sign = _lp.z < 0 ? -1 : 1;
      if (radial > 0 && axial > 0) {
        const d = Math.hypot(radial, axial);
        outN.set(nx * radial / d, ny * radial / d, sign * axial / d).applyQuaternion(c.quaternion);
        return d;
      }
      if (radial > axial) outN.set(nx, ny, 0); else outN.set(0, 0, sign);
      outN.applyQuaternion(c.quaternion);
      return Math.max(radial, axial);
  }
  #preparedPrismDistance(leaf){
    // Copied edge differences/denominators keep the legacy division and tie
    // order. Dimensions are fixed across refits; only the inverse pose refreshes.
    const p=this._prismPoint,n=this._normal,shape=leaf.shape,points=shape.points,edges=shape.edgeData,x=p.x,y=p.y;let radial=this._prismMaximum,nx=this._prismNx,ny=this._prismNy;
    if(radial>0){
      let minimum=Infinity,cx=0,cy=0;
      for(let i=0,k=0;i<points.length;i+=2,k+=3){
        const dx=edges[k],dy=edges[k+1],t=Math.max(0,Math.min(1,((x-points[i])*dx+(y-points[i+1])*dy)/edges[k+2]));
        const px=points[i]+t*dx,py=points[i+1]+t*dy,d=(x-px)**2+(y-py)**2;
        if(d<minimum){minimum=d;cx=px;cy=py;}
      }
      radial=Math.sqrt(minimum);if(radial>1e-12){nx=(x-cx)/radial;ny=(y-cy)/radial;}
    }
    const axial=Math.abs(p.z)-shape.halfDepth,sign=p.z<0?-1:1;
    if(radial>0&&axial>0){const distance=Math.hypot(radial,axial);n.set(nx*radial/distance,ny*radial/distance,sign*axial/distance).applyQuaternion(leaf.quaternion);return distance;}
    if(radial>axial)n.set(nx,ny,0);else n.set(0,0,sign);n.applyQuaternion(leaf.quaternion);return Math.max(radial,axial);
  }
  _cacheBoxBounds(leaf,b,k){leaf.boxMinX=b[k];leaf.boxMinY=b[k+1];leaf.boxMinZ=b[k+2];leaf.boxMaxX=b[k+3];leaf.boxMaxY=b[k+4];leaf.boxMaxZ=b[k+5];}
  _excludeBox(leaf,best){
    this.boxLowerTests++;const p=this._point;
    // A copied world enclosure supplies a cheap signed support bound BEFORE
    // inverse rotation. It includes motion padding; the field guard expands it.
    // Strict comparison retains equal minima and the original winner kernel.
    return Math.max(leaf.boxMinX-p.x,p.x-leaf.boxMaxX,leaf.boxMinY-p.y,p.y-leaf.boxMaxY,leaf.boxMinZ-p.z,p.z-leaf.boxMaxZ)-this.arithmeticGuardM>best;
  }
  _boxInterval(index){
    this.nodeIntervalTests++;const b=this._bounds,k=index*6,p=this._point,x=Math.abs(p.x-(b[k]+b[k+3])*.5)-(b[k+3]-b[k])*.5,y=Math.abs(p.y-(b[k+1]+b[k+4])*.5)-(b[k+4]-b[k+1])*.5,z=Math.abs(p.z-(b[k+2]+b[k+5])*.5)-(b[k+5]-b[k+2])*.5,inside=Math.max(x,y,z);
    // No norm is needed inside the box. Outside, the finite metre domain keeps
    // squares below overflow. Enclose the original hypot result, not a new field:
    // uncertain ordering/pruning falls back to its original arithmetic below.
    if(inside<=0){this._nodeLower=this._nodeUpper=inside-this.arithmeticGuardM;return;}
    const a=Math.max(x,0),c=Math.max(y,0),d=Math.max(z,0),value=Math.sqrt(a*a+c*c+d*d)-this.arithmeticGuardM,error=32*Number.EPSILON*(1+a+c+d+Math.abs(value)+this.arithmeticGuardM);
    this._nodeLower=value-error;this._nodeUpper=value+error;
  }
  _boxLower(index){const b=this._bounds,k=index*6,p=this._point,x=Math.abs(p.x-(b[k]+b[k+3])*.5)-(b[k+3]-b[k])*.5,y=Math.abs(p.y-(b[k+1]+b[k+4])*.5)-(b[k+4]-b[k+1])*.5,z=Math.abs(p.z-(b[k+2]+b[k+5])*.5)-(b[k+5]-b[k+2])*.5;return Math.hypot(Math.max(x,0),Math.max(y,0),Math.max(z,0))+Math.min(Math.max(x,y,z),0)-this.arithmeticGuardM;}
  query(point,budget=null){
    const x=point?.x,y=point?.y,z=point?.z,r=this.result,candidate=this.#candidate;this.#candidate=-1;this.candidateTests=0;r.status='invalid';r.reason='point-domain-or-disposed';r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;r.nodeVisits=r.primitiveTests=0;this.prismLowerTests=this.prismPrunes=this.prismPlaneTests=0;this.boxLowerTests=this.boxPrunes=0;this.nodeIntervalTests=this.nodeBoundFallbacks=0;this._preparedPrism=null;
    if(this._disposed||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>LIMIT)return r;
    if(budget!==null&&!(budget instanceof ExclusionWorkBudget)){r.reason='invalid-inner-work-budget';return r;}
    const inner=budget?.innerFieldWork?budget:null;
    if(inner&&(!hasOriginalInnerWorkBudget(inner)||inner.frame<0||inner.exhausted)){r.status='unresolved';r.reason='shared-inner-work-budget:'+(inner.reason||'unqualified-budget');return r;}
    this._point.set(x,y,z);let size=1,best=Infinity,preparedCandidate=-1;
    const kernels=(this.nearestCandidate||inner)&&(!inner||!lookupGetter.call(this,'_distance')&&!lookupGetter.call(this,'_preparePrism')&&!lookupGetter.call(this,'_preparedPrismDistance')&&!lookupGetter.call(this,'_excludeBox')&&!lookupGetter.call(this,'_boxLower')&&!lookupGetter.call(this,'_boxInterval'))&&this._distance===colliderUnionFieldCurrentKernel.distance&&this._preparePrism===colliderUnionFieldCurrentKernel.preparePrism&&this._preparedPrismDistance===colliderUnionFieldCurrentKernel.preparedPrismDistance&&this._excludeBox===colliderUnionFieldCurrentKernel.excludeBox&&this._boxLower===colliderUnionFieldCurrentKernel.boxLower&&this._boxInterval===colliderUnionFieldCurrentKernel.boxInterval,original=this.nearestCandidate&&kernels;
    if(inner&&!kernels){r.status='unresolved';r.reason='unqualified-inner-field-kernel';return r;}
    const reserved=inner?.reserveFieldWork===true,workFrame=inner?.frame,workCounters=inner?._used,workLimits=inner?.limits;let reservedNodes=0,reservedWork=0,spentNodes=0,spentWork=0,stagedNodes=false,stagedWork=false;
    try{
    if(reserved){reservedNodes=workLimits[3]-workCounters[3];reservedWork=workLimits[4]-workCounters[4];if(reservedNodes)stagedNodes=exclusionBudgetKernel.take.call(inner,3,reservedNodes);if(reservedWork)stagedWork=exclusionBudgetKernel.take.call(inner,4,reservedWork);if(inner.exhausted){r.status='unresolved';r.reason='shared-inner-work-budget:'+inner.reason;return r;}}
    if(original&&Number.isInteger(candidate)&&candidate>=0&&candidate<this._leaves.length){
      // An old winner is only an index hint. Evaluate its CURRENT exact field
      // value/normal, then finish the normal guarded BVH minimum search.
      const candidateLeaf=this._leaves[candidate];let candidateAllowed=true;if(inner){const cost=candidateLeaf.type==='prism'?1+candidateLeaf.shape.points.length:1;if(reserved){candidateAllowed=!inner.exhausted&&cost<=reservedWork-spentWork;if(candidateAllowed)spentWork+=cost;else exclusionBudgetKernel.take.call(inner,4,cost);}else candidateAllowed=inner.take(4,cost);}if(!candidateAllowed){r.status='unresolved';r.reason='shared-inner-work-budget:'+inner.reason;return r;}if(this.prismBounds&&candidateLeaf.type==='prism')this._preparePrism(candidateLeaf,Infinity);
      const candidateDistance=this._distance(candidateLeaf)-candidateLeaf.motionPaddingM;this.candidateTests++;r.primitiveTests++;
      if(!Number.isFinite(candidateDistance)||!Number.isFinite(this._normal.lengthSq())){r.reason='primitive-arithmetic';return r;}
      best=r.valueM=candidateDistance;r.normal.copy(this._normal);r.primitiveIndex=preparedCandidate=candidate;r.sourceIndex=candidateLeaf.sourceIndex;
    }
    this._stack[0]=0;if(this.nodeIntervals){this._boxInterval(0);this._stackLower[0]=this._nodeLower;this._stackUpper[0]=this._nodeUpper;}else this._stackLower[0]=this._boxLower(0);
    while(size){
      let nodeAllowed=true;if(inner){if(reserved){nodeAllowed=!inner.exhausted&&spentNodes<reservedNodes;if(nodeAllowed)spentNodes++;else exclusionBudgetKernel.take.call(inner,3);}else nodeAllowed=takeExclusionFieldNode(inner);}if(!nodeAllowed){r.status='unresolved';r.reason='shared-inner-work-budget:'+inner.reason;r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;return r;}
      const node=this._stack[--size];if(++r.nodeVisits>this.maxNodeVisits){r.status='unresolved';r.reason='node-budget';r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;return r;}if(this._stackLower[size]>best)continue;if(this.nodeIntervals&&this._stackUpper[size]>best){this.nodeBoundFallbacks++;if(this._boxLower(node)>best)continue;}
      // Child bounds were already evaluated for ordering. Carry them with the
      // stack entry instead of evaluating the identical frozen point/box again.
      const count=this._ranges[node*2+1];if(!count){
        const a=this._links[node*2],b=this._links[node*2+1];let da,db,ua=0,ub=0;
        if(this.nodeIntervals){
          this._boxInterval(a);da=this._nodeLower;ua=this._nodeUpper;this._boxInterval(b);db=this._nodeLower;ub=this._nodeUpper;
          if(!(ua<db||ub<da)){if(da!==ua){this.nodeBoundFallbacks++;da=ua=this._boxLower(a);}if(db!==ub){this.nodeBoundFallbacks++;db=ub=this._boxLower(b);}}
        }else{da=this._boxLower(a);db=this._boxLower(b);}
        if(da<=db){this._stackLower[size]=db;if(this.nodeIntervals)this._stackUpper[size]=ub;this._stack[size++]=b;this._stackLower[size]=da;if(this.nodeIntervals)this._stackUpper[size]=ua;this._stack[size++]=a;}else{this._stackLower[size]=da;if(this.nodeIntervals)this._stackUpper[size]=ua;this._stack[size++]=a;this._stackLower[size]=db;if(this.nodeIntervals)this._stackUpper[size]=ub;this._stack[size++]=b;}continue;
      }
      const start=this._ranges[node*2];for(let i=start;i<start+count;i++){const id=this._order[i],leaf=this._leaves[id];if(id===preparedCandidate)continue;let leafAllowed=true;if(inner){const cost=leaf.type==='prism'?1+leaf.shape.points.length:1;if(reserved){leafAllowed=!inner.exhausted&&cost<=reservedWork-spentWork;if(leafAllowed)spentWork+=cost;else exclusionBudgetKernel.take.call(inner,4,cost);}else leafAllowed=inner.take(4,cost);}if(!leafAllowed){r.status='unresolved';r.reason='shared-inner-work-budget:'+inner.reason;r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;return r;}if(this.boxBounds&&leaf.type==='box'&&this._excludeBox(leaf,best)){this.boxPrunes++;continue;}if(this.prismBounds&&leaf.type==='prism'&&this._preparePrism(leaf,best)){this.prismPrunes++;continue;}const d=this._distance(leaf)-leaf.motionPaddingM;r.primitiveTests++;if(!Number.isFinite(d)||!Number.isFinite(this._normal.lengthSq())){r.reason='primitive-arithmetic';r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;return r;}
        if(d<best||d===best&&id<r.primitiveIndex){best=d;r.valueM=d;r.normal.copy(this._normal);r.primitiveIndex=id;r.sourceIndex=leaf.sourceIndex;}}
    }
    r.status='resolved';r.reason='minimum-frozen-primitive-field';if(original)this.#candidate=r.primitiveIndex;return r;
    }finally{if(reserved){const same=inner.frame===workFrame&&inner._used===workCounters&&inner.limits===workLimits;if(same){if(stagedNodes)workCounters[3]-=reservedNodes-spentNodes;if(stagedWork)workCounters[4]-=reservedWork-spentWork;}const qualified=hasOriginalInnerWorkBudget(inner);if(!same||inner.exhausted||!qualified){r.status='unresolved';r.reason=!same?'reserved-work-scope-changed':!qualified?'reserved-work-budget-changed':'shared-inner-work-budget:'+inner.reason;}if(r.status!=='resolved'){this.#candidate=-1;r.valueM=NaN;r.normal.set(NaN,NaN,NaN);r.primitiveIndex=r.sourceIndex=-1;}}}
  }
  dispose(){if(this._disposed)return;this._disposed=true;releaseGuardRuns(this);this.#candidate=-1;this._boxPoint=this._preparedPrism=this._prismPoint=this._prismQuaternion=null;this._checks.length=this._leaves.length=0;this._bounds=this._links=this._ranges=this._order=this._stack=this._stackLower=this._stackUpper=null;}
}

// Capture at definition time so a later consumer cannot bless a replaced checker.
export const colliderUnionFieldCurrentKernel=Object.freeze({prototype:ColliderUnionField.prototype,isCurrent:ColliderUnionField.prototype.isCurrent,query:ColliderUnionField.prototype.query,distance:ColliderUnionField.prototype._distance,preparePrism:ColliderUnionField.prototype._preparePrism,preparedPrismDistance:ColliderUnionField.prototype._preparedPrismDistance,excludeBox:ColliderUnionField.prototype._excludeBox,boxLower:ColliderUnionField.prototype._boxLower,boxInterval:ColliderUnionField.prototype._boxInterval});
