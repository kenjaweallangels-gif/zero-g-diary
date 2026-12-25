import {Vector3} from 'three';
import {RigidSurfaceField} from './RigidSurfaceField.js';
import {VehicleStationInterval} from './VehicleStationInterval.js';

import {ColliderMotionWindow} from './ColliderMotionWindow.js';
import {ColliderUnionField} from './ColliderUnionField.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget} from './ExclusionWorkBudget.js';
import {hasOriginalWindowFieldGuards,hasOriginalWindowCoverage,hasOriginalFieldQueryKernel} from './ProxyWindowGuards.js';

// Tokens are opaque, borrowed and generation-pinned. Public sweep results or
// arbitrary callbacks cannot manufacture a record in this private registry.
function certificateFieldCurrent(s){
  if(s.issuer.shareWindowFieldGuard&&hasOriginalWindowFieldGuards(s.window,s.field)){s.sharedFieldChecks++;return true;}
  s.separateFieldChecks++;return s.field.isCurrent(s.fieldRevision);
}
const certificates=new WeakMap();
function entryFieldCurrent(owner,window,field){
  const s=certificates.get(owner.boundaryClear);
  if(owner.shareWindowEntryGuards&&hasOriginalWindowFieldGuards(window,field)&&hasOriginalWindowCoverage(window)){s.sharedEntryFieldChecks++;return true;}
  s.separateEntryFieldChecks++;return field.isCurrent();
}
function invalidateCertificate(owner){const s=certificates.get(owner.boundaryClear);if(!s||s.issuer!==owner)return null;s.generation++;s.sharedFieldChecks=s.separateFieldChecks=s.sharedEntryFieldChecks=s.separateEntryFieldChecks=0;s.valid=s.consumed=false;s.window=s.interval=s.field=null;return s;}
function numericallyCovers(window,start,duration){
  const a=window.startTimeS,b=window.endTimeS,pad=window.timePaddingS,end=start+duration;
  return Number.isFinite(a)&&Number.isFinite(b)&&b>a&&b-a<=1&&Number.isFinite(pad)&&pad>=0&&pad<=1e-6&&window.durationS===b-a&&Number.isFinite(start)&&Number.isFinite(end)&&end>start&&start>=a-pad&&end<=b+pad;
}
function currentCertificate(s,revision){
  if(!s?.valid||!Number.isSafeInteger(revision)||revision!==s.generation)return false;
  try{const current=s.issuer.surface===s.surface&&Object.is(s.surface.paddingM,s.surfacePaddingM)&&s.surface.isCurrent()&&s.field===s.window.field&&Object.is(s.field.revision,s.fieldRevision)&&Object.is(s.field.arithmeticGuardM,s.fieldGuardM)&&certificateFieldCurrent(s)&&s.window.revision===s.windowRevision&&s.window.isCurrent(s.windowRevision)&&s.interval.revision===s.intervalRevision&&s.interval.isCurrent(s.intervalRevision)&&s.interval.startTimeS===s.startTimeS&&s.interval.durationS===s.durationS&&s.window.startTimeS===s.windowStartS&&s.window.endTimeS===s.windowEndS&&s.window.timePaddingS===s.windowPaddingS&&s.window.durationS===s.windowDurationS;if(!current)s.valid=false;return current;}catch{s.valid=false;return false;}
}
function rigidPose(matrix){
  const e=matrix?.elements;if(e?.length!==16)return false;for(let i=0;i<16;i++)if(!Number.isFinite(e[i]))return false;
  if(Math.abs(e[3])+Math.abs(e[7])+Math.abs(e[11])+Math.abs(e[15]-1)>1e-9)return false;
  for(let a=0;a<3;a++)for(let b=a;b<3;b++){let dot=0;for(let k=0;k<3;k++)dot+=e[a*4+k]*e[b*4+k];if(Math.abs(dot-(a===b?1:0))>1e-9)return false;}return matrix.determinant()>0;
}
export function isNumericalBoundaryClearCurrent(proof,revision){return currentCertificate(certificates.get(proof),revision);}
// Eligibility only: callers must still consume/check the real certificate at
// the same checkpoint. Its original window check then validates this field.
export function canShareNumericalBoundaryFieldCheck(proof,revision,surface,field){
  const s=certificates.get(proof);return!!s&&s.valid&&Number.isSafeInteger(revision)&&revision===s.generation&&s.surface===surface&&s.field===field&&s.issuer.surface===surface&&hasOriginalWindowFieldGuards(s.window,field);
}
export function consumeNumericalBoundaryClear(proof,revision,surface,field,pose,marginM){
  const s=certificates.get(proof),e=pose?.elements;
  if(!s||s.consumed||s.surface!==surface||s.field!==field||!Object.is(s.marginM,marginM)||!Number.isFinite(marginM)||marginM<0||marginM>1e6||e?.length!==16||!currentCertificate(s,revision))return NaN;
  for(let i=0;i<16;i++)if(!Object.is(e[i],s.pose[i]))return NaN;
  s.consumed=true;return s.lowerM;
}
export function writeNumericalBoundaryClearInfo(proof,out){
  if(!out||typeof out!=='object')throw new TypeError('Caller-owned boundary certificate info required');const s=certificates.get(proof),current=currentCertificate(s,s?.generation);
  out.authentic=!!s;out.generation=s?.generation??-1;out.current=current;out.consumed=!!s?.consumed;out.status=current?(s.consumed?'consumed':'ready'):'invalid';out.poseBytes=s?.pose.byteLength??0;out.marginM=s?.marginM??NaN;out.clearanceLowerBoundM=current?s.lowerM:NaN;return out;
}
function resetResult(owner){
    const r=owner.result;r.status='invalid';r.reason='invalid-or-stale-input';r.samples=r.surfaceCalls=r.fieldQueries=r.certifiedSpans=r.subdivisions=r.unresolvedSpans=0;r.fraction=r.timeS=r.clearanceLowerBoundM=r.distanceM=r.contactArithmeticM=NaN;r.triangle=r.part=-1;r.maxTranslationM=r.maxBodyRotationM=r.maxFieldRotationM=r.maxArithmeticM=0;
    r.point.set(NaN,NaN,NaN);r.normal.set(NaN,NaN,NaN);

  return r;
}
function runSweep(owner,field,interval,marginM,revision,window=null,budget=null,windowRevision=undefined){
  const r=resetResult(owner);
    if(typeof field!=='function'||!(interval instanceof VehicleStationInterval)||!interval.isCurrent(revision)||!owner.surface.isCurrent()||!Number.isFinite(marginM)||marginM<0)return r;
    if(budget?.innerFieldWork&&(budget.frame<0||budget.exhausted)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
    const stack=owner._spans;stack[0]=0;stack[1]=1;stack[2]=0;let pending=1,minimum=Infinity,firstUnknown=NaN,unknownReason='';r.status='unresolved';
    while(pending){
      const at=(--pending)*3,lo=stack[at],hi=stack[at+1],depth=stack[at+2],mid=(lo+hi)/2;
      if(r.samples>=owner.maxSamples){r.reason='sample-budget';return r;}
      const bound=interval.bound(lo,hi,owner.radiusM,revision);if(bound.status!=='bounded'){r.status=bound.status==='invalid'?'invalid':'unresolved';r.reason=bound.reason;return r;}
      const pose=interval.sample(mid,revision);if(pose.status!=='resolved'){r.status='invalid';r.reason=pose.reason;return r;}
      const guard=owner.surface.paddingM+256*Number.EPSILON*(1+1e6+bound.totalM+owner.radiusM),motion=bound.totalM+guard;
      r.maxTranslationM=Math.max(r.maxTranslationM,bound.translationM);r.maxBodyRotationM=Math.max(r.maxBodyRotationM,bound.bodyRotationM);r.maxFieldRotationM=Math.max(r.maxFieldRotationM,bound.fieldRotationM);r.maxArithmeticM=Math.max(r.maxArithmeticM,bound.arithmeticM+guard);
      if(!Number.isFinite(motion)||marginM+motion>1e6){r.reason='motion-margin-domain';return r;}
      let s=window?owner.surface.queryProxyWindow(window,pose.bodyToField,marginM+motion,budget,windowRevision):owner.surface.query(field,pose.bodyToField,marginM+motion);r.samples++;r.surfaceCalls++;r.fieldQueries+=s.queries;
      if(budget?.innerFieldWork&&budget.exhausted){r.reason='shared-work-budget:'+budget.reason;r.clearanceLowerBoundM=NaN;return r;}
      if(!interval.isCurrent(revision)||!owner.surface.isCurrent()){r.status='invalid';r.reason='source-changed-during-query';return r;}
      if(s.status==='invalid'){r.status='invalid';r.reason='invalid-surface';return r;}
      if(s.status==='clear'){const lower=s.clearanceLowerBoundM-motion;if(lower>marginM){minimum=Math.min(minimum,lower);r.certifiedSpans++;continue;}}
      // Inflated-margin proximity cannot be turned into an actual contact. Even
      // a separate witness must dominate midpoint pose arithmetic uncertainty.
      s=window?owner.surface.queryProxyWindow(window,pose.bodyToField,marginM,budget,windowRevision):owner.surface.query(field,pose.bodyToField,marginM);r.surfaceCalls++;r.fieldQueries+=s.queries;
      if(budget?.innerFieldWork&&budget.exhausted){r.reason='shared-work-budget:'+budget.reason;r.clearanceLowerBoundM=NaN;return r;}
      if(!interval.isCurrent(revision)||!owner.surface.isCurrent()){r.status='invalid';r.reason='source-changed-during-query';return r;}
      if(s.status==='invalid'){r.status='invalid';r.reason='invalid-surface';return r;}
      if(s.status==='contact'&&s.distanceM+bound.arithmeticM+guard<=marginM){r.status='contact-interpolant';r.reason='sampled-numerical-triangle-witness';r.fraction=mid;r.timeS=interval.startTimeS+mid*interval.durationS;r.distanceM=s.distanceM;r.contactArithmeticM=bound.arithmeticM+guard;r.triangle=s.triangle;r.part=s.part;r.point.copy(s.point);r.normal.copy(s.normal);return r;}
      if(depth>=owner.maxDepth){r.unresolvedSpans++;if(!unknownReason){firstUnknown=mid;unknownReason='surface-or-span-depth';}continue;}
      const right=pending*3,left=right+3;stack[right]=mid;stack[right+1]=hi;stack[right+2]=depth+1;stack[left]=lo;stack[left+1]=mid;stack[left+2]=depth+1;pending+=2;r.subdivisions++;
    }
    if(unknownReason){r.reason=unknownReason;r.fraction=firstUnknown;r.timeS=interval.startTimeS+firstUnknown*interval.durationS;return r;}
    r.status='clear-interpolant';r.reason='entire-rk4-hermite-relative-surface';r.clearanceLowerBoundM=minimum;return r;
}
/** Exclusion only for the explicit pair of numerical RK4/Hermite interpolants.
 * Status names deliberately do not authorize physical exact-ODE CCD/forces.
 * A frozen all-triangle surface and fixed station-frame1-Lipschitz solid field
 * are required; enclosed obstacles require separate containment coverage. */
export class RigidSurfaceIntervalSweep{
  #proxyField=null;#proxyBudget=null;#proxyQuery;#busy=false;
  constructor(surface,{maxDepth=24,maxSamples=1024,shareWindowFieldGuard=false,shareWindowEntryGuards=false,reuseSurfaceNodes=false,reuseSurfaceTriangles=false,reuseSurfaceRootRefinement=false}={}){
    if(typeof reuseSurfaceRootRefinement!=='boolean'||reuseSurfaceRootRefinement&&(!(surface instanceof RigidSurfaceField)||!surface.rootRefinementSlots)||typeof reuseSurfaceTriangles!=='boolean'||reuseSurfaceTriangles&&(!(surface instanceof RigidSurfaceField)||!surface.triangleCacheSlots)||typeof reuseSurfaceNodes!=='boolean'||reuseSurfaceNodes&&(!(surface instanceof RigidSurfaceField)||!surface.nodeClearanceCacheEnabled)||typeof shareWindowEntryGuards!=='boolean'||typeof shareWindowFieldGuard!=='boolean'||!surface?.position||typeof surface.query!=='function'||typeof surface.isCurrent!=='function'||!Number.isFinite(surface.paddingM)||surface.paddingM<1e-8||!Number.isInteger(maxDepth)||maxDepth<0||maxDepth>40||!Number.isInteger(maxSamples)||maxSamples<1||maxSamples>65536)throw new RangeError('Invalid numerical interval sweep/budgets');
    Object.defineProperty(this,'reuseSurfaceRootRefinement',{value:reuseSurfaceRootRefinement,enumerable:true});Object.defineProperty(this,'reuseSurfaceTriangles',{value:reuseSurfaceTriangles,enumerable:true});Object.defineProperty(this,'reuseSurfaceNodes',{value:reuseSurfaceNodes,enumerable:true});Object.defineProperty(this,'shareWindowEntryGuards',{value:shareWindowEntryGuards,enumerable:true});Object.defineProperty(this,'shareWindowFieldGuard',{value:shareWindowFieldGuard,enumerable:true});this.surface=surface;this.maxDepth=maxDepth;this.maxSamples=maxSamples;let radius=0;for(let i=0;i<surface.position.length;i+=3)radius=Math.max(radius,Math.hypot(surface.position[i],surface.position[i+1],surface.position[i+2]));this.radiusM=radius*(1+32*Number.EPSILON)+surface.paddingM;this._spans=new Float64Array((maxDepth+2)*3);
    this.result={status:'unresolved',reason:'not-queried',samples:0,surfaceCalls:0,fieldQueries:0,certifiedSpans:0,subdivisions:0,unresolvedSpans:0,fraction:NaN,timeS:NaN,clearanceLowerBoundM:NaN,distanceM:NaN,contactArithmeticM:NaN,triangle:-1,part:-1,point:new Vector3(NaN,NaN,NaN),normal:new Vector3(NaN,NaN,NaN),maxTranslationM:0,maxBodyRotationM:0,maxFieldRotationM:0,maxArithmeticM:0,exactOdeCovered:false};this.boundaryClear=Object.freeze(Object.create(null));certificates.set(this.boundaryClear,{issuer:this,surface,pose:new Float64Array(16),generation:0,valid:false,consumed:false,sharedFieldChecks:0,separateFieldChecks:0,sharedEntryFieldChecks:0,separateEntryFieldChecks:0,window:null,interval:null,field:null,windowRevision:-1,intervalRevision:-1,fieldRevision:undefined,fieldGuardM:NaN,surfacePaddingM:NaN,windowStartS:NaN,windowEndS:NaN,windowPaddingS:NaN,windowDurationS:NaN,startTimeS:NaN,durationS:NaN,marginM:NaN,lowerM:NaN});
    this.#proxyQuery=(p,n)=>{if(this.#proxyBudget?.innerFieldWork&&(!hasOriginalInnerWorkBudget(this.#proxyBudget)||!hasOriginalFieldQueryKernel(this.#proxyField)))throw new Error('unqualified-inner-work-source');if(this.#proxyBudget&&!this.#proxyBudget.take(0))return NaN;const q=this.#proxyBudget?.innerFieldWork?this.#proxyField.query(p,this.#proxyBudget):this.#proxyField.query(p);if(q.status!=='resolved')throw new Error(q.reason);n.copy(q.normal);return q.valueM;};Object.freeze(this);
  }
  get sharedFieldChecks(){return certificates.get(this.boundaryClear).sharedFieldChecks;}
  get separateFieldChecks(){return certificates.get(this.boundaryClear).separateFieldChecks;}
  get sharedEntryFieldChecks(){return certificates.get(this.boundaryClear).sharedEntryFieldChecks;}
  get separateEntryFieldChecks(){return certificates.get(this.boundaryClear).separateEntryFieldChecks;}
  get boundaryClearRevision(){return certificates.get(this.boundaryClear).generation;}
  sweep(field,interval,marginM=0,revision=interval?.revision,budget=null){
    const state=invalidateCertificate(this),generation=state.generation;if(this.#busy){const r=resetResult(this);r.status='invalid';r.reason='reentrant-sweep';return r;}this.#busy=true;
    try{if(budget!==null&&!(budget instanceof ExclusionWorkBudget)){const r=resetResult(this);r.reason='invalid-work-budget';return r;}const r=runSweep(this,field,interval,marginM,revision,null,budget);if(state.generation!==generation){r.status='invalid';r.reason='reentrant-sweep';}return r;}finally{if(budget?.innerFieldWork&&this.result.status!=='clear-interpolant')this.result.clearanceLowerBoundM=NaN;this.#busy=false;}
  }
  /** Concrete bounded-proxy query is the sole certificate issuer. Generic
   * callback sweeps retain their API but can never authorize a skipped query. */
  sweepProxyWindow(window,interval,marginM=0,budget=null,revision=window?.revision,intervalRevision=interval?.revision){
    const s=invalidateCertificate(this),generation=s.generation,r=resetResult(this);
    if(this.#busy){r.reason='reentrant-sweep';return r;}
    const field=window?.field;
    if(!(this.surface instanceof RigidSurfaceField)||!(window instanceof ColliderMotionWindow)||window.revision!==revision||!window.isCurrent(revision)||!(field instanceof ColliderUnionField)||!entryFieldCurrent(this,window,field)||!(interval instanceof VehicleStationInterval)||interval.revision!==intervalRevision||!interval.isCurrent(intervalRevision)||!numericallyCovers(window,interval.startTimeS,interval.durationS)||!Number.isFinite(marginM)||marginM<0||marginM>1e6||budget!==null&&!(budget instanceof ExclusionWorkBudget))return r;
    if(budget?.innerFieldWork&&(!hasOriginalInnerWorkBudget(budget)||!hasOriginalFieldQueryKernel(field))){r.reason='unqualified-inner-work-source';return r;}
    if(budget&&(budget.frame<0||budget.exhausted)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
    const fieldRevision=field.revision,fieldGuardM=field.arithmeticGuardM,surfacePaddingM=this.surface.paddingM;this.#proxyField=field;this.#proxyBudget=budget;this.#busy=true;
    try{
      runSweep(this,this.#proxyQuery,interval,marginM,intervalRevision,this.reuseSurfaceNodes||this.reuseSurfaceTriangles||this.reuseSurfaceRootRefinement?window:null,budget,revision);
      if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
      if(generation!==s.generation||!Number.isSafeInteger(generation)){r.status='invalid';r.reason='boundary-certificate-generation-changed';return r;}
      if(r.status!=='clear-interpolant')return r;
      const pose=interval.sample(0,intervalRevision);
      if(pose.status!=='resolved'||!rigidPose(pose.bodyToField)||!Number.isFinite(r.clearanceLowerBoundM)||r.clearanceLowerBoundM<=marginM){r.status='invalid';r.reason='invalid-certified-initial-pose';return r;}
      s.window=window;s.interval=interval;s.field=field;s.windowRevision=revision;s.intervalRevision=intervalRevision;s.fieldRevision=fieldRevision;s.fieldGuardM=fieldGuardM;s.surfacePaddingM=surfacePaddingM;s.windowStartS=window.startTimeS;s.windowEndS=window.endTimeS;s.windowPaddingS=window.timePaddingS;s.windowDurationS=window.durationS;s.startTimeS=interval.startTimeS;s.durationS=interval.durationS;s.marginM=marginM;s.lowerM=r.clearanceLowerBoundM;
      for(let i=0;i<16;i++)s.pose[i]=pose.bodyToField.elements[i];s.valid=true;
      if(!currentCertificate(s,generation)){s.valid=false;r.status='invalid';r.reason='source-changed-during-certified-sweep';return r;}return r;
    }finally{if(budget?.innerFieldWork&&r.status!=='clear-interpolant'){s.valid=false;r.clearanceLowerBoundM=NaN;}this.#busy=false;this.#proxyField=this.#proxyBudget=null;}
  }
}
