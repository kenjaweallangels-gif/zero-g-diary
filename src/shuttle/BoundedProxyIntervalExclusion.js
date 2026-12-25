import {ColliderMotionWindow} from './ColliderMotionWindow.js';
import {VehicleStationInterval} from './VehicleStationInterval.js';
import {StaticSolidExclusion} from './StaticSolidExclusion.js';
import {RigidSurfaceIntervalSweep,isNumericalBoundaryClearCurrent} from './RigidSurfaceIntervalSweep.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget} from './ExclusionWorkBudget.js';
import {hasOriginalWindowCoverage,hasOriginalFieldQueryKernel} from './ProxyWindowGuards.js';

/** All moving proxy shapes stay inside one fixed convex-leaf envelope. Initial
 * solid exclusion plus entire numerical body-boundary exclusion therefore keeps
 * the body out of that envelope. A proximity result is NOT a real impact witness.
 * Neither exact-ODE error nor render/material semantics are certified. */
export class BoundedProxyIntervalExclusion{
  #generation=0;#innerEpoch=0;
  constructor(classifier,options={}){const{reuseBoundary=false,shareCertifiedFieldGuards=false,...sweepOptions}=options;if(typeof reuseBoundary!=='boolean')throw new TypeError('Boolean boundary reuse option required');Object.defineProperty(this,'reuseBoundary',{value:reuseBoundary,enumerable:true});this.lastBoundaryReuse=false;this.lastWindowEntryShared=false;this.fixed=new StaticSolidExclusion(classifier,{shareCertifiedFieldGuards});this.sweep=new RigidSurfaceIntervalSweep(classifier.surface,sweepOptions);this._window=null;this._budget=null;this._fieldGeneration=0;this._fieldQuery=(p,n)=>{if(this._budget?.innerFieldWork&&(this._fieldGeneration!==this.#generation||!hasOriginalInnerWorkBudget(this._budget)||!hasOriginalFieldQueryKernel(this._window.field)))throw new Error('unqualified-inner-work-source');if(this._budget&&!this._budget.take(0))return NaN;const q=this._budget?.innerFieldWork?this._window.field.query(p,this._budget):this._window.field.query(p);if(q.status!=='resolved')throw new Error(q.reason);n.copy(q.normal);return q.valueM;};this.result={status:'invalid',reason:'not-queried',initialStatus:'',boundaryStatus:'',initialSeeds:0,initialTriangleTests:0,fieldQueries:0,samples:0,clearanceLowerBoundM:NaN,physicalImpactWitness:false};}
  query(window,interval,marginM=0,budget=null,revision=window?.revision,intervalRevision=interval?.revision){
    const generation=++this.#generation;if(budget?.innerFieldWork)this.#innerEpoch++;const innerEpoch=this.#innerEpoch;try{return this.#runQuery(window,interval,marginM,budget,revision,intervalRevision);}finally{if((budget?.innerFieldWork||innerEpoch!==this.#innerEpoch)&&(generation!==this.#generation||!Number.isSafeInteger(generation))){this.result.status='invalid';this.result.reason='reentrant-inner-work-assessment';this.result.clearanceLowerBoundM=NaN;}if(budget?.innerFieldWork&&this.result.status!=='clear-bounded-proxy-window')this.result.clearanceLowerBoundM=NaN;}
  }
  #runQuery(window,interval,marginM,budget,revision,intervalRevision){
    const r=this.result;r.status='invalid';r.reason='invalid-stale-or-uncovered-window';r.initialStatus=r.boundaryStatus='';r.initialSeeds=r.initialTriangleTests=r.fieldQueries=r.samples=0;r.clearanceLowerBoundM=NaN;this.lastBoundaryReuse=false;this.lastWindowEntryShared=false;
    const shareEntry=this.sweep.shareWindowEntryGuards&&hasOriginalWindowCoverage(window);
    if(!(window instanceof ColliderMotionWindow)||!shareEntry&&!window.isCurrent(revision)||window.revision!==revision||!(interval instanceof VehicleStationInterval)||interval.revision!==intervalRevision||!window.covers(interval.startTimeS,interval.startTimeS+interval.durationS)||shareEntry&&window.revision!==revision||!interval.isCurrent(intervalRevision)||budget!==null&&!(budget instanceof ExclusionWorkBudget))return r;
    this.lastWindowEntryShared=!!shareEntry;
    if(this.reuseBoundary){
      const swept=this.sweep.sweepProxyWindow(window,interval,marginM,budget,revision,intervalRevision),proof=this.sweep.boundaryClear,proofRevision=this.sweep.boundaryClearRevision,lower=swept.clearanceLowerBoundM;r.boundaryStatus=swept.status;r.fieldQueries=swept.fieldQueries;r.samples=swept.samples;
      if(!window.isCurrent(revision)||window.revision!==revision||!interval.isCurrent(intervalRevision)){r.reason='source-changed-during-interval-query';return r;}
      if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
      if(swept.status!=='clear-interpolant'){r.status=swept.status==='invalid'?'invalid':'unresolved';r.reason='motion-envelope-not-excluded:'+swept.reason;return r;}
      const pose=interval.sample(0,intervalRevision);if(pose.status!=='resolved')return r;
      const initial=this.fixed.query(window.field,pose.bodyToField,marginM,budget,proof,proofRevision);r.initialStatus=initial.status;r.initialSeeds=initial.seeds;r.initialTriangleTests=initial.triangleTests;r.fieldQueries+=initial.surfaceQueries;
      if(!window.isCurrent(revision)||window.revision!==revision||!interval.isCurrent(intervalRevision)||!isNumericalBoundaryClearCurrent(proof,proofRevision)){r.reason='source-changed-during-initial-query';return r;}
      if(initial.status!=='clear-static-solid'){r.status=initial.status==='invalid'?'invalid':'unresolved';r.reason='initial-envelope-not-excluded:'+initial.reason;return r;}
      this.lastBoundaryReuse=true;r.status='clear-bounded-proxy-window';r.reason='initial-solid-and-entire-numerical-boundary-exclude-future-proxy-envelope';r.clearanceLowerBoundM=lower;return r;
    }
    const pose=interval.sample(0,intervalRevision);if(pose.status!=='resolved')return r;const initial=this.fixed.query(window.field,pose.bodyToField,marginM,budget);r.initialStatus=initial.status;r.initialSeeds=initial.seeds;r.initialTriangleTests=initial.triangleTests;r.fieldQueries=initial.surfaceQueries;
    if(!window.isCurrent(revision)||window.revision!==revision||!interval.isCurrent(intervalRevision)){r.reason='source-changed-during-initial-query';return r;}
    if(initial.status!=='clear-static-solid'){r.status=initial.status==='invalid'?'invalid':'unresolved';r.reason='initial-envelope-not-excluded:'+initial.reason;return r;}
    const previousWindow=this._window,previousBudget=this._budget,previousGeneration=this._fieldGeneration,stacked=!!(budget?.innerFieldWork||previousBudget?.innerFieldWork);this._window=window;this._budget=budget;this._fieldGeneration=this.#generation;let swept;try{swept=budget?.innerFieldWork?this.sweep.sweep(this._fieldQuery,interval,marginM,intervalRevision,budget):this.sweep.sweep(this._fieldQuery,interval,marginM,intervalRevision);}finally{this._window=stacked?previousWindow:null;this._budget=stacked?previousBudget:null;this._fieldGeneration=stacked?previousGeneration:0;}r.boundaryStatus=swept.status;r.fieldQueries+=swept.fieldQueries;r.samples=swept.samples;
    if(!window.isCurrent(revision)||window.revision!==revision||!interval.isCurrent(intervalRevision)){r.reason='source-changed-during-interval-query';return r;}
    if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
    if(swept.status!=='clear-interpolant'){r.status=swept.status==='invalid'?'invalid':'unresolved';r.reason='motion-envelope-not-excluded:'+swept.reason;return r;}
    r.status='clear-bounded-proxy-window';r.reason='initial-solid-and-entire-numerical-boundary-exclude-future-proxy-envelope';r.clearanceLowerBoundM=swept.clearanceLowerBoundM;return r;
  }
}
