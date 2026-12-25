/** Reusable operation quota shared by initial-solid queries, interval sweeps
 * and every vehicle microstep of one world frame. Not a wall-time/FPS budget. */
export class ExclusionWorkBudget{
  constructor({fieldQueries=10000,seeds=10000,triangleTests=1000000,fieldNodes=null,primitiveWork=null,reserveFieldWork=false}={}){
    for(const n of[fieldQueries,seeds,triangleTests])if(!Number.isSafeInteger(n)||n<1)throw new RangeError('Positive finite exclusion work limits required');
    for(const n of[fieldNodes,primitiveWork])if(n!==null&&(!Number.isSafeInteger(n)||n<1))throw new RangeError('Positive optional inner field work limits required');
    const inner=fieldNodes!==null||primitiveWork!==null;if(typeof reserveFieldWork!=='boolean'||reserveFieldWork&&!inner)throw new RangeError('Field reservation requires explicit inner limits');Object.defineProperty(this,'reserveFieldWork',{value:reserveFieldWork,enumerable:true});Object.defineProperty(this,'innerFieldWork',{value:inner,enumerable:true});
    this.limits=Object.freeze(inner?[fieldQueries,seeds,triangleTests,fieldNodes??Number.MAX_SAFE_INTEGER,primitiveWork??Number.MAX_SAFE_INTEGER]:[fieldQueries,seeds,triangleTests]);this._used=new Float64Array(inner?5:3);this.frame=-1;this.exhausted=false;this.reason='frame-not-begun';
  }
  /** A repeated or older frame cannot replenish an already spent quota. */
  begin(frame){if(!Number.isSafeInteger(frame)||frame<0||frame<=this.frame)return false;this.frame=frame;this._used.fill(0);this.exhausted=false;this.reason='';return true;}
  take(kind,amount=1){
    if(this.frame<0||this.exhausted)return false;
    if(!Number.isInteger(kind)||kind<0||kind>=this._used.length||!Number.isSafeInteger(amount)||amount<1)throw new RangeError('Unknown exclusion work kind or amount');
    if(amount>this.limits[kind]-this._used[kind]){this.exhausted=true;this.reason=kind===0?'field-query-budget':kind===1?'seed-budget':kind===2?'point-triangle-budget':kind===3?'field-node-budget':'primitive-work-budget';return false;}this._used[kind]+=amount;return true;
  }
  write(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned work result required');out.frame=this.frame;out.fieldQueries=this._used[0];out.seeds=this._used[1];out.triangleTests=this._used[2];if(this.innerFieldWork){out.fieldNodes=this._used[3];out.primitiveWork=this._used[4];}out.exhausted=this.exhausted;out.reason=this.reason;return out;}
}

const lookupGetter=Object.prototype.__lookupGetter__;
export const exclusionBudgetKernel=Object.freeze({prototype:ExclusionWorkBudget.prototype,take:ExclusionWorkBudget.prototype.take});
export function hasOriginalInnerWorkBudget(budget){
  try{return Object.getPrototypeOf(budget)===exclusionBudgetKernel.prototype&&!lookupGetter.call(budget,'take')&&budget.take===exclusionBudgetKernel.take;}catch{return false;}
}

/** Original qualified inner-budget caller only. A fixed one-node operation avoids
 * revalidating general kind/amount arguments at every BVH pop. Public take(),
 * shared counters, sticky exhaustion and frame reset remain unchanged. */
export function takeExclusionFieldNode(budget){
  if(!budget.innerFieldWork||budget.frame<0||budget.exhausted)return false;
  if(budget._used[3]>=budget.limits[3]){budget.exhausted=true;budget.reason='field-node-budget';return false;}
  budget._used[3]++;return true;
}
