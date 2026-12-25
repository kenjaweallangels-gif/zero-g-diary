import {Vector3} from 'three';
import {ColliderUnionField} from './ColliderUnionField.js';
import {RefittableColliderUnionField} from './RefittableColliderUnionField.js';
import {isImmutableMotionProperty} from './ImmutableMotionModels.js';
import {compileGuardRuns,guardRunsCurrent,releaseGuardRuns} from './GuardRuns.js';

/** Cold exclusion envelope for an explicitly declared collider motion model.
 * Each root is static or a rigid shape with bounded translation of its pivot
 * and bounded angular PATH LENGTH. A changing axis and stop/reversal are allowed.
 * The caller supplies authoritative rate limits, not an instantaneous omega.
 * A separate angular allowance covers bounded numerical terminal jumps.
 * Owner state must agree with its published initial geometry. Unknown motion is
 * refused. Expanded fields are only exclusion envelopes, never impact geometry.
 * All vehicle substeps before a world update share the SAME anchored window. */
export class ColliderMotionWindow{
  constructor({colliders,motions,startTimeS,endTimeS,timePaddingS=1e-8,fieldOptions={},fieldWorkspace=null,nominalWorkspace=null}={}){
    if(!Array.isArray(colliders)||!Array.isArray(motions)||motions.length!==colliders.length||!Number.isFinite(startTimeS)||!Number.isFinite(endTimeS)||!(endTimeS>startTimeS)||endTimeS-startTimeS>1||!Number.isFinite(timePaddingS)||timePaddingS<0||timePaddingS>1e-6||fieldOptions.rootPaddingM!=null)throw new RangeError('Invalid bounded collider motion window');
    if(fieldWorkspace!==null&&(!(fieldWorkspace instanceof RefittableColliderUnionField)||fieldWorkspace.source!==colliders)||nominalWorkspace!==null&&(!(nominalWorkspace instanceof RefittableColliderUnionField)||nominalWorkspace.source!==colliders)||fieldWorkspace&&fieldWorkspace===nominalWorkspace||(fieldWorkspace||nominalWorkspace)&&Object.keys(fieldOptions).length)throw new RangeError('Incompatible collider field workspaces/options');
    this.startTimeS=startTimeS;this.endTimeS=endTimeS;this.timePaddingS=timePaddingS;this.durationS=endTimeS-startTimeS;this._guards=[];this._disposed=false;this.field=null;this.paddingM=new Float64Array(colliders.length);this.radiiM=new Float64Array(colliders.length);const point=new Vector3(),info={},groups={};
    // Only copied immutable descriptions can omit a read. Owner data, including
    // ranged numbers, must always be captured even if their object is frozen.
    const watch=(object,key,metadata=false)=>{if(!metadata||!isImmutableMotionProperty(object,key))this._guards.push({object,key,value:object[key]});return object[key];};watch(motions,'length',true);
    for(let i=0;i<motions.length;i++){
      const m=watch(motions,i,true);if(!m||!['static','bounded-rigid'].includes(watch(m,'type',true)))throw new RangeError('Missing/unknown collider motion at root'+i);watch(colliders[i],'dynamic');
      for(const key of['velocity','omega']){const v=watch(colliders[i],key);if(v){if(!v.isVector3||![v.x,v.y,v.z].every(Number.isFinite)||m.type==='static'&&v.lengthSq()>0)throw new RangeError('Unbounded motion cannot be declared static');for(const axis of['x','y','z'])watch(v,axis);}}
      if(m.type==='bounded-rigid'){
        const pivot=watch(m,'pivot',true);if(!pivot?.isVector3||![pivot.x,pivot.y,pivot.z].every(Number.isFinite)||pivot.length()>1e6)throw new RangeError('Invalid motion pivot');for(const k of['x','y','z'])watch(pivot,k);
        for(const k of['maxAngularSpeedRadS','maxLinearSpeedMps']){const x=watch(m,k,true);if(!Number.isFinite(x)||x<0||x>1e3)throw new RangeError('Invalid future motion rate');}
        const jump=watch(m,'angularJumpAllowanceRad',true)??0;if(!Number.isFinite(jump)||jump<0||jump>Math.PI)throw new RangeError('Invalid angular jump allowance');
      }else if(colliders[i].dynamic===true)throw new RangeError('Dynamic collider cannot be silently declared static');
      for(const check of m.guards||[]){if(!check?.object||typeof check.key!=='string')throw new RangeError('Invalid motion owner guard');watch(check.object,check.key);}
      const label=m.label||m.type;groups[label]=(groups[label]||0)+1;
    }
    if(nominalWorkspace){for(let i=0;i<nominalWorkspace.rootPaddingM.length;i++)if(nominalWorkspace.rootPaddingM[i]!==0)throw new RangeError('Nominal workspace must be unexpanded');if(!nominalWorkspace.refit())throw new RangeError('Nominal workspace refused: '+nominalWorkspace.reason);}
    const nominal=nominalWorkspace||new ColliderUnionField(colliders,fieldOptions);
    try{
      for(let i=0;i<nominal.leafCount;i++){nominal.writeLeafInfo(i,info);const m=motions[info.sourceIndex];if(m.type==='bounded-rigid'){const r=nominal.writeLeafBoundingSphere(i,point);this.radiiM[info.sourceIndex]=Math.max(this.radiiM[info.sourceIndex],point.distanceTo(m.pivot)+r);}}
      const horizon=this.durationS+2*timePaddingS;
      for(let i=0;i<motions.length;i++){const m=motions[i];if(m.type==='bounded-rigid'){const angle=Math.min(Math.PI,m.maxAngularSpeedRadS*horizon+(m.angularJumpAllowanceRad??0));this.paddingM[i]=m.maxLinearSpeedMps*horizon+2*this.radiiM[i]*Math.sin(angle/2)+nominal.arithmeticGuardM;}}
      if(fieldWorkspace){fieldWorkspace.rootPaddingM.set(this.paddingM);if(!fieldWorkspace.refit())throw new RangeError('Expanded workspace refused: '+fieldWorkspace.reason);this.field=fieldWorkspace;this._ownsField=false;}
      else this.field=new ColliderUnionField(colliders,{...fieldOptions,rootPaddingM:this.paddingM});
      this._fieldRevision=this.field.revision;
    }finally{if(!nominalWorkspace)nominal.dispose();}
    const guardRuns=compileGuardRuns(this,this._guards);
    this.stats=Object.freeze({roots:colliders.length,boundedRoots:motions.filter(m=>m.type==='bounded-rigid').length,groups:Object.freeze(groups),maximumPaddingM:Math.max(...this.paddingM),maximumRadiusM:Math.max(...this.radiiM),durationS:this.durationS,timePaddingS,guardRuns:guardRuns.runs,guardVectorRuns:guardRuns.xyz,guardQuaternionRuns:guardRuns.xyzw,scope:'Explicit bounded future proxy geometry; no render coverage or contact normal'});
  }
  isCurrent(){if(this._disposed||!this.field?.isCurrent()||this.field.revision!==this._fieldRevision)return false;const field=this.field,revision=this._fieldRevision,guards=this._guards;if(!guardRunsCurrent(this,guards))return false;return !this._disposed&&this.field===field&&!field._disposed&&field.revision===revision&&this._fieldRevision===revision&&this._guards===guards;}
  covers(start,end){return this.isCurrent()&&Number.isFinite(start)&&Number.isFinite(end)&&start>=this.startTimeS-this.timePaddingS&&end<=this.endTimeS+this.timePaddingS&&end>start;}
  dispose(){if(this._disposed)return;this._disposed=true;releaseGuardRuns(this);if(this._ownsField!==false)this.field?.dispose();this.field=null;this.paddingM=this.radiiM=null;this._guards.length=0;}
}

// Capture at definition time so a later consumer cannot bless a replaced checker.
export const colliderMotionWindowCurrentKernel=Object.freeze({prototype:ColliderMotionWindow.prototype,isCurrent:ColliderMotionWindow.prototype.isCurrent,covers:ColliderMotionWindow.prototype.covers});
