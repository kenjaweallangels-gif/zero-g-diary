import {hasOriginalFieldQueryKernel} from './ProxyWindowGuards.js';
import {Vector3,Matrix4} from 'three';
import {ColliderUnionField} from './ColliderUnionField.js';
import {RigidSolidClassifier} from './RigidSolidClassifier.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget} from './ExclusionWorkBudget.js';
import {consumeNumericalBoundaryClear,isNumericalBoundaryClearCurrent,canShareNumericalBoundaryFieldCheck} from './RigidSurfaceIntervalSweep.js';

/** Fixed-pose complement to ALL-boundary exclusion: every convex positive
 * obstacle leaf has an interior seed. A connected leaf cannot change material
 * membership without touching the body's boundary. Uses the explicitly declared
 * per-part winding fill, never treats an open/unknown part as an outside proof.
 * No moving geometry/interval, force normal or automatic App gate is provided. */
export class StaticSolidExclusion{
  #generation=0;#innerEpoch=0;
  constructor(classifier,{shareCertifiedFieldGuards=false}={}){
    if(typeof shareCertifiedFieldGuards!=='boolean')throw new TypeError('Boolean certified field sharing option required');Object.defineProperty(this,'shareCertifiedFieldGuards',{value:shareCertifiedFieldGuards,enumerable:true});this.sharedFieldChecks=this.separateFieldChecks=0;
    if(!(classifier instanceof RigidSolidClassifier)||!classifier.isCurrent())throw new RangeError('Current solid classifier required');this.classifier=classifier;this.surface=classifier.surface;this._inverse=new Matrix4();this._certificatePose=new Matrix4();this._seed=new Vector3();this._bodyPoint=new Vector3();this._boundPoint=new Vector3();this._leaf={};this._field=null;this._budget=null;this._fieldGeneration=0;this._fieldQuery=(p,n)=>{if(this._budget?.innerFieldWork&&(this._fieldGeneration!==this.#generation||!hasOriginalInnerWorkBudget(this._budget)||!hasOriginalFieldQueryKernel(this._field)))throw new Error('unqualified-inner-work-source');if(this._budget&&!this._budget.take(0))return NaN;const r=this._budget?.innerFieldWork?this._field.query(p,this._budget):this._field.query(p);if(r.status!=='resolved')throw new Error(r.reason);n.copy(r.normal);return r.valueM;};
    this.result={status:'invalid',reason:'not-queried',boundaryStatus:'',surfaceQueries:0,seeds:0,triangleTests:0,unqualifiedBoundsLeaves:0,leaf:-1,sourceIndex:-1,part:-1,pointFieldM:new Vector3(NaN,NaN,NaN),pointBodyM:new Vector3(NaN,NaN,NaN),clearanceLowerBoundM:NaN,fillRule:'per-part-nonzero-winding'};
  }
  #fieldCurrent(field,certificate,revision){
    if(this.shareCertifiedFieldGuards&&canShareNumericalBoundaryFieldCheck(certificate,revision,this.surface,field)){this.sharedFieldChecks++;return true;}
    this.separateFieldChecks++;return field.isCurrent();
  }
  query(field,bodyToField,marginM=0,budget=null,certificate=null,certificateRevision=undefined){
    const generation=++this.#generation;if(budget?.innerFieldWork)this.#innerEpoch++;const innerEpoch=this.#innerEpoch;
    try{return this.#runQuery(field,bodyToField,marginM,budget,certificate,certificateRevision);}
    finally{if((this.shareCertifiedFieldGuards||budget?.innerFieldWork||innerEpoch!==this.#innerEpoch)&&(generation!==this.#generation||!Number.isSafeInteger(generation))){this.result.status='invalid';this.result.reason='reentrant-certified-solid-query';this.result.clearanceLowerBoundM=NaN;}if(budget?.innerFieldWork&&this.result.status!=='clear-static-solid')this.result.clearanceLowerBoundM=NaN;}
  }
  #runQuery(field,bodyToField,marginM,budget,certificate,certificateRevision){
    this.sharedFieldChecks=this.separateFieldChecks=0;
    const r=this.result;r.status='invalid';r.reason='invalid-or-stale-source';r.boundaryStatus='';r.surfaceQueries=r.seeds=r.triangleTests=r.unqualifiedBoundsLeaves=0;r.leaf=r.sourceIndex=r.part=-1;r.clearanceLowerBoundM=NaN;r.pointFieldM.set(NaN,NaN,NaN);r.pointBodyM.set(NaN,NaN,NaN);
    if(!(field instanceof ColliderUnionField)||!this.#fieldCurrent(field,certificate,certificateRevision)||!this.classifier.isCurrent()||budget!==null&&!(budget instanceof ExclusionWorkBudget))return r;
    if(budget?.innerFieldWork&&(!hasOriginalInnerWorkBudget(budget)||!hasOriginalFieldQueryKernel(field))){r.status='unresolved';r.reason='unqualified-inner-work-source';return r;}
    if(budget&&(budget.frame<0||budget.exhausted)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}const previousField=this._field,previousBudget=this._budget,previousGeneration=this._fieldGeneration,stacked=!!(budget?.innerFieldWork||previousBudget?.innerFieldWork);this._field=field;this._budget=budget;this._fieldGeneration=this.#generation;const revision=field.revision;
    try{
      let boundary;
      if(certificate!==null){
        if(bodyToField?.elements?.length!==16){r.reason='boundary-certificate-pose-invalid';return r;}bodyToField=this._certificatePose.copy(bodyToField);
        const lower=consumeNumericalBoundaryClear(certificate,certificateRevision,this.surface,field,bodyToField,marginM);
        if(!Number.isFinite(lower)){r.reason='boundary-certificate-invalid';return r;}
        r.boundaryStatus='clear';r.clearanceLowerBoundM=lower;
      }else{boundary=this.surface.query(this._fieldQuery,bodyToField,marginM);r.boundaryStatus=boundary.status;r.surfaceQueries=boundary.queries;}
      if(!this.#fieldCurrent(field,certificate,certificateRevision)||field.revision!==revision||!this.classifier.isCurrent()||certificate!==null&&!isNumericalBoundaryClearCurrent(certificate,certificateRevision)){r.reason='source-changed-during-boundary-query';return r;}
      if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
      if(boundary&&boundary.status!=='clear'){r.status=boundary.status==='contact'?'boundary-contact':boundary.status;r.reason=boundary.reason;return r;}
      if(boundary)r.clearanceLowerBoundM=boundary.clearanceLowerBoundM;
      if(field.arithmeticGuardM>this.surface.paddingM){r.status='unresolved';r.reason='field-guard-exceeds-surface-padding';return r;}
      this._inverse.copy(bodyToField).invert();let unknown=false,defect=0;const matrix=bodyToField.elements;
      for(let i=0;i<3;i++)for(let j=i;j<3;j++){let dot=0;for(let k=0;k<3;k++)dot+=matrix[i*4+k]*matrix[j*4+k];defect=Math.max(defect,Math.abs(dot-(i===j?1:0)));}
      const inverse=this._inverse.elements;let maxRow=0;for(let i=0;i<3;i++){let row=0;for(let j=0;j<3;j++){let dot=0;for(let k=0;k<3;k++)dot+=inverse[i*4+k]*inverse[j*4+k];row+=Math.abs(dot);}maxRow=Math.max(maxRow,row);}const inverseNorm=Math.sqrt(maxRow)*(1+16*Number.EPSILON);
      for(let i=0;i<field.leafCount;i++){
        if(budget&&!budget.take(1)){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
        if(!field.writeLeafInteriorPoint(i,this._seed)){r.reason='leaf-source-invalid';return r;}this._bodyPoint.copy(this._seed).applyMatrix4(this._inverse);
        const poseGuard=(64*defect+4096*Number.EPSILON)*(1+Math.abs(this._seed.x)+Math.abs(this._seed.y)+Math.abs(this._seed.z)+Math.abs(matrix[12])+Math.abs(matrix[13])+Math.abs(matrix[14])),s=this.classifier.classifyPoint(this._bodyPoint,poseGuard,budget);r.seeds++;r.triangleTests+=s.triangleTests;
        if(s.status==='invalid'){r.reason=s.reason;return r;}if(budget?.exhausted){r.status='unresolved';r.reason='shared-work-budget:'+budget.reason;return r;}
        if(s.status==='inside'){field.writeLeafInfo(i,this._leaf);r.status='contained-overlap';r.reason='convex-leaf-seed-inside-body-material';r.leaf=i;r.sourceIndex=this._leaf.sourceIndex;r.part=s.part;r.pointFieldM.copy(this._seed);r.pointBodyM.copy(this._bodyPoint);break;}
        if(s.status!=='outside')unknown=true;
        const radius=field.writeLeafBoundingSphere(i,this._boundPoint);if(!Number.isFinite(radius)){r.reason='leaf-bound-invalid';return r;}this._boundPoint.applyMatrix4(this._inverse);
        if(this.classifier.overlapsUnqualifiedBounds(this._boundPoint,radius*inverseNorm+poseGuard)){unknown=true;r.unqualifiedBoundsLeaves++;}
      }
      if(!this.#fieldCurrent(field,certificate,certificateRevision)||field.revision!==revision||!this.classifier.isCurrent()||certificate!==null&&!isNumericalBoundaryClearCurrent(certificate,certificateRevision)){r.status='invalid';r.reason='source-changed-during-seed-query';return r;}
      if(r.status==='contained-overlap')return r;r.status=unknown?'unresolved':'clear-static-solid';r.reason=unknown?'seed-or-open-part-coverage-unresolved':'boundary-clear-and-every-convex-leaf-outside';return r;
    }finally{this._field=stacked?previousField:null;this._budget=stacked?previousBudget:null;this._fieldGeneration=stacked?previousGeneration:0;}
  }
}
