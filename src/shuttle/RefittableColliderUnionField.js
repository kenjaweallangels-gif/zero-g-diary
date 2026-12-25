import {Vector3,Matrix4} from 'three';
import {ColliderUnionField} from './ColliderUnionField.js';

const LIMIT=1e6;

/** Explicit mutable workspace, separate from the frozen snapshot contract.
 * Only numeric poses of declared non-compound roots and copied root padding
 * may refresh. Dimensions, topology and pose-object identities remain fixed.
 * A failed refresh poisons queries until a successful refresh. Retained users
 * must bind revision as well as currentness. No update-time objects/buffers. */
export class RefittableColliderUnionField extends ColliderUnionField{
  constructor(colliders,{mutableRoots,rootPaddingM=null,cacheFixedBounds=false,...options}={}){
    if(typeof cacheFixedBounds!=='boolean')throw new RangeError('Boolean fixed-bound cache mode required');
    if(!(mutableRoots instanceof Uint8Array)||mutableRoots.length!==colliders?.length)throw new RangeError('Explicit mutable-root mask required');
    for(let i=0;i<mutableRoots.length;i++)if(mutableRoots[i]>1||mutableRoots[i]&&colliders[i].type==='compound')throw new RangeError('Mutable compound roots are not supported');
    const padding=rootPaddingM??new Float64Array(colliders.length);super(colliders,{...options,rootPaddingM:padding});
    this._source=colliders;this._rootPaddingM=padding;this._revision=0;this.refreshes=0;this.reason='';this._ready=true;this._initialGuardM=this.arithmeticGuardM;this._refitMatrix=new Matrix4();this._refitPoint=new Vector3();this._leafBounds=new Float64Array(this.leafCount*6);
    Object.defineProperty(this,'cacheFixedBounds',{value:cacheFixedBounds,enumerable:true});
    this._fixedLeafSlots=null;this._fixedBounds=null;this._fixedBoundsReady=false;let fixedLeaves=0;
    const targets=new Map(),fixed=new Set(),specs=new Map();this._axisSpecs=[];
    const register=(c,mutable,rootIndex=-1)=>{
      for(const key of['center','a','b','quaternion','halfSize']){const v=c[key];if(!v)continue;if(!mutable||key==='halfSize')fixed.add(v);else{let list=targets.get(v);if(!list){list=[];targets.set(v,list);}const leaf=this._leaves.find(l=>l.sourceIndex===rootIndex);if(!leaf?.[key])throw new RangeError('Missing direct-root pose binding');list.push(leaf[key]);}}
      if(c.type==='compound')for(const child of c.children)register(child,false);
    };
    for(let i=0;i<colliders.length;i++){register(colliders[i],!!mutableRoots[i],i);if(mutableRoots[i]&&(colliders[i].type==='capsule'||colliders[i].type==='cyl')){const leaf=this._leaves.find(l=>l.sourceIndex===i);this._axisSpecs.push({leaf,length:leaf.a.distanceTo(leaf.b)});}}
    for(const v of targets.keys())if(fixed.has(v))throw new RangeError('Mutable pose aliases fixed geometry or dimensions');
    this._mutable=[];
    for(const g of this._checks){
      g.refitSlot=-1;const list=targets.get(g.object),isPadding=g.object===padding&&Number.isInteger(g.key),isAxis=list&&(g.key==='x'||g.key==='y'||g.key==='z'||g.key==='w');
      if(isPadding||isAxis){g.refitSlot=this._mutable.length;this._mutable.push({guard:g,targets:list||null,padding:isPadding});if(isAxis){let spec=specs.get(g.object);if(!spec){spec={quaternion:!!g.object.isQuaternion,x:-1,y:-1,z:-1,w:-1,targets:list};specs.set(g.object,spec);}spec[g.key]=g.refitSlot;}}
    }
    this._poseSpecs=Array.from(specs.values());this._stage=new Float64Array(this._mutable.length);
    if(cacheFixedBounds){
      const mutablePoses=new Set();for(const list of targets.values())for(const v of list)mutablePoses.add(v);
      const fixed=leaf=>!mutablePoses.has(leaf.center)&&!mutablePoses.has(leaf.a)&&!mutablePoses.has(leaf.b)&&!mutablePoses.has(leaf.quaternion);
      for(const leaf of this._leaves)if(fixed(leaf))fixedLeaves++;
      if(fixedLeaves){this._fixedLeafSlots=new Int32Array(this.leafCount).fill(-1);this._fixedBounds=new Float64Array(fixedLeaves*6);let slot=0;for(let i=0;i<this.leafCount;i++)if(fixed(this._leaves[i]))this._fixedLeafSlots[i]=slot++*6;}
    }
    this.stats=Object.freeze({...this.stats,scope:'Initial refittable proxy workspace; current revision/padding via writeRefitInfo',refitStagingBytes:this._stage.byteLength+this._leafBounds.byteLength,mutableRoots:mutableRoots.reduce((sum,n)=>sum+n,0),cacheFixedBounds,fixedBoundLeaves:fixedLeaves,fixedBoundCacheBytes:(this._fixedLeafSlots?.byteLength||0)+(this._fixedBounds?.byteLength||0)});
    if(!this.refit())throw new RangeError('Invalid initial refit: '+this.reason);
  }
  get source(){return this._source;}
  get rootPaddingM(){return this._rootPaddingM;}
  get revision(){return this._revision;}
  _fixedCurrent(){for(let i=0;i<this._checks.length;i++){const g=this._checks[i];if(g.refitSlot<0&&!Object.is(g.object[g.key],g.value))return false;}return true;}
  refit(){
    if(this._disposed)return false;this._ready=false;this._revision++;this.reason='structural-source-changed';
    if(!this._fixedCurrent())return false;
    const stage=this._stage;
    for(let i=0;i<this._mutable.length;i++){const m=this._mutable[i],value=m.guard.object[m.guard.key];if(!Number.isFinite(value)||Math.abs(value)>LIMIT||m.padding&&(value<0||value>1e3)){this.reason='invalid-pose-or-padding';return false;}stage[i]=value;}
    let normalizationError=0;
    for(let i=0;i<this._poseSpecs.length;i++){const s=this._poseSpecs[i];if(s.quaternion){const error=Math.abs(stage[s.x]**2+stage[s.y]**2+stage[s.z]**2+stage[s.w]**2-1);if(error>1e-12){this.reason='nonunit-pose-quaternion';return false;}normalizationError=Math.max(normalizationError,error);}}
    for(let i=0;i<this._mutable.length;i++){const m=this._mutable[i];if(m.targets)for(let j=0;j<m.targets.length;j++)m.targets[j][m.guard.key]=stage[i];}
    for(let i=0;i<this._poseSpecs.length;i++){const s=this._poseSpecs[i];if(s.quaternion)for(let j=0;j<s.targets.length;j++)s.targets[j].normalize();}
    for(let i=0;i<this._axisSpecs.length;i++){const a=this._axisSpecs[i];if(Math.abs(a.leaf.a.distanceTo(a.leaf.b)-a.length)>1e-10*(1+a.length)){this.reason='rigid-axis-length-changed';return false;}}
    let magnitude=1;
    for(let i=0;i<this._leaves.length;i++){
      const leaf=this._leaves[i],b=this._leafBounds,k=i*6,fixedSlot=this._fixedLeafSlots?.[i]??-1;
      if(this.boxKernel&&leaf.type==='box')leaf.boxInverse.copy(leaf.quaternion).invert();
      if(this.prismKernel&&leaf.type==='prism')leaf.prismInverse.copy(leaf.quaternion).invert();
      leaf.motionPaddingM=this.rootPaddingM[leaf.sourceIndex];
      // Fixed source geometry was checked above and is checked again below.
      // Keep its UNPADDED enclosure: subtracting a new padding from that same
      // base preserves the original arithmetic without accumulated deltas.
      if(fixedSlot>=0&&this._fixedBoundsReady){for(let a=0;a<6;a++)b[k+a]=this._fixedBounds[fixedSlot+a];}
      else{
      for(let a=0;a<3;a++){b[k+a]=Infinity;b[k+a+3]=-Infinity;}
      if(leaf.type==='sphere')this._include(k,leaf.center,leaf.radius);
      else if(leaf.type==='capsule'||leaf.type==='cyl'){
        if(leaf.type==='cyl'&&leaf.a.distanceToSquared(leaf.b)<=1e-20){this.reason='degenerate-cylinder';return false;}this._include(k,leaf.a,leaf.radius);this._include(k,leaf.b,leaf.radius);
      }else if(leaf.type==='box'){
        this._refitMatrix.makeRotationFromQuaternion(leaf.quaternion);const e=this._refitMatrix.elements,h=leaf.halfSize;
        for(let a=0;a<3;a++){const size=Math.abs(e[a])*h.x+Math.abs(e[a+4])*h.y+Math.abs(e[a+8])*h.z,x=leaf.center.getComponent(a);b[k+a]=x-size;b[k+a+3]=x+size;}
      }else{
        const points=leaf.shape.points;for(let j=0;j<points.length;j+=2)for(let side=-1;side<=1;side+=2){this._refitPoint.set(points[j],points[j+1],side*leaf.shape.halfDepth).applyQuaternion(leaf.quaternion).add(leaf.center);this._include(k,this._refitPoint,0);}
      }
      if(fixedSlot>=0)for(let a=0;a<6;a++)this._fixedBounds[fixedSlot+a]=b[k+a];
      }
      for(let a=0;a<3;a++){b[k+a]-=leaf.motionPaddingM;b[k+a+3]+=leaf.motionPaddingM;if(!Number.isFinite(b[k+a])||!Number.isFinite(b[k+a+3])||Math.max(Math.abs(b[k+a]),Math.abs(b[k+a+3]))>LIMIT){this.reason='bound-domain';return false;}magnitude=Math.max(magnitude,Math.abs(b[k+a]),Math.abs(b[k+a+3]));}
      if(this.boxBounds&&leaf.type==='box')this._cacheBoxBounds(leaf,b,k);
      leaf.boundCenter.set((b[k]+b[k+3])*.5,(b[k+1]+b[k+4])*.5,(b[k+2]+b[k+5])*.5);leaf.boundRadius=.5*Math.hypot(b[k+3]-b[k],b[k+4]-b[k+1],b[k+5]-b[k+2])*(1+32*Number.EPSILON);
    }
    for(let node=this._bounds.length/6-1;node>=0;node--){
      const k=node*6,count=this._ranges[node*2+1];
      for(let a=0;a<3;a++){this._bounds[k+a]=Infinity;this._bounds[k+a+3]=-Infinity;}
      if(count){const start=this._ranges[node*2];for(let j=start;j<start+count;j++){const at=this._order[j]*6;for(let a=0;a<3;a++){this._bounds[k+a]=Math.min(this._bounds[k+a],this._leafBounds[at+a]);this._bounds[k+a+3]=Math.max(this._bounds[k+a+3],this._leafBounds[at+a+3]);}}}
      else{const left=this._links[node*2]*6,right=this._links[node*2+1]*6;for(let a=0;a<3;a++){this._bounds[k+a]=Math.min(this._bounds[left+a],this._bounds[right+a]);this._bounds[k+a+3]=Math.max(this._bounds[left+a+3],this._bounds[right+a+3]);}}
    }
    if(!this._fixedCurrent()){this.reason='source-changed-during-refit';return false;}
    for(let i=0;i<this._mutable.length;i++){const g=this._mutable[i].guard;if(!Object.is(g.object[g.key],stage[i])){this.reason='pose-changed-during-refit';return false;}}
    for(let i=0;i<this._mutable.length;i++)this._mutable[i].guard.value=stage[i];
    this.arithmeticGuardM=Math.max(this._initialGuardM,this.paddingM+2048*Number.EPSILON*(1+magnitude)+16*33*normalizationError*(1+magnitude));this.result.arithmeticGuardM=this.arithmeticGuardM;
    this.refreshes++;this.reason='';this._fixedBoundsReady=true;this._ready=true;return true;
  }
  _include(k,p,r){for(let a=0;a<3;a++){const x=p.getComponent(a);this._leafBounds[k+a]=Math.min(this._leafBounds[k+a],x-r);this._leafBounds[k+a+3]=Math.max(this._leafBounds[k+a+3],x+r);}}
  isCurrent(revision=this.revision){return this._ready&&revision===this.revision&&super.isCurrent()&&this._ready&&revision===this.revision;}
  query(point,budget=null){return budget===null?super.query(this._ready?point:null):super.query(this._ready?point:null,budget);}
  writeRefitInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned refit info required');out.revision=this.revision;out.refreshes=this.refreshes;out.ready=this.isCurrent();out.reason=this.reason;out.refitStagingBytes=(this._stage?.byteLength||0)+(this._leafBounds?.byteLength||0);out.fixedBoundCacheBytes=(this._fixedLeafSlots?.byteLength||0)+(this._fixedBounds?.byteLength||0);return out;}
  dispose(){if(this._disposed)return;this._ready=false;this._fixedBoundsReady=false;this._revision++;this._source=this._rootPaddingM=this._stage=this._leafBounds=this._fixedLeafSlots=this._fixedBounds=null;this._mutable.length=this._poseSpecs.length=this._axisSpecs.length=0;super.dispose();}
}

// Capture at definition time so a later consumer cannot bless a replaced checker.
export const refittableColliderFieldCurrentKernel=Object.freeze({prototype:RefittableColliderUnionField.prototype,isCurrent:RefittableColliderUnionField.prototype.isCurrent,query:RefittableColliderUnionField.prototype.query,revisionGetter:Object.getOwnPropertyDescriptor(RefittableColliderUnionField.prototype,'revision').get});
