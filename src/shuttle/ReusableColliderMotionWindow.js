import {Vector3} from 'three';
import {ColliderMotionWindow} from './ColliderMotionWindow.js';
import {RefittableColliderUnionField} from './RefittableColliderUnionField.js';
import {isImmutableMotionProperty} from './ImmutableMotionModels.js';
import {compileGuardRuns} from './GuardRuns.js';

/** One owner/model description and two fields for many world frames.
 * Only explicitly ranged owner numbers and bounded proxy velocity metadata may
 * refresh. Limits/pivots/structure remain fixed. Keep revision with any retained
 * reference: this object is a workspace, not an immutable historical window.
 * refresh/isCurrent/writeInfo create no objects or typed buffers. */
export class ReusableColliderMotionWindow extends ColliderMotionWindow{
  constructor({colliders,motions,startTimeS,endTimeS,timePaddingS=1e-8,fieldOptions={},frameId=0}={}){
    super({colliders,motions,startTimeS,endTimeS,timePaddingS,fieldOptions});
    this._epoch=0;this._valid=false;this._frame=-1;this._reason='not-refreshed';this._models=motions;this._point=new Vector3();this._leafInfo={};this._failedGuard=-1;
    const mask=Uint8Array.from(motions,m=>m.type==='bounded-rigid'?1:0);this._nominal=new RefittableColliderUnionField(colliders,{...fieldOptions,mutableRoots:mask});this.field.dispose();this.field=new RefittableColliderUnionField(colliders,{...fieldOptions,mutableRoots:mask,rootPaddingM:this.paddingM});
    const ranges=new Map(),fixed=new Map(),protect=(object,key)=>{let set=fixed.get(object);if(!set){set=new Set();fixed.set(object,set);}set.add(String(key));},permit=(object,key,min,max)=>{
      if(!Number.isFinite(min)||!Number.isFinite(max)||min>max)throw new RangeError('Invalid owner refresh range');let map=ranges.get(object);if(!map){map=new Map();ranges.set(object,map);}key=String(key);const old=map.get(key);if(old){min=Math.max(min,old.min);max=Math.min(max,old.max);}if(min>max)throw new RangeError('Conflicting owner refresh ranges');map.set(key,{min,max});
    },watch=(object,key)=>{protect(object,key);if(!isImmutableMotionProperty(object,key))this._guards.push({object,key,value:object[key]});};
    for(let i=0;i<motions.length;i++){
      const m=motions[i],c=colliders[i];for(const key of['type','pivot','maxAngularSpeedRadS','maxLinearSpeedMps','angularJumpAllowanceRad'])protect(m,key);
      if(m.pivot)for(const key of['x','y','z'])protect(m.pivot,key);
      for(const name of['velocity','omega']){protect(c,name);if(c[name]){const cap=m.type==='static'?0:(name==='velocity'?m.maxLinearSpeedMps:m.maxAngularSpeedRadS)+1e-10;for(const key of['x','y','z'])permit(c[name],key,-cap,cap);}}
      watch(m,'guards');if(m.guards){watch(m.guards,'length');for(let j=0;j<m.guards.length;j++){const g=m.guards[j];watch(m.guards,j);watch(g,'object');watch(g,'key');watch(g,'refreshRange');if(g.refreshRange){if(!Array.isArray(g.refreshRange)||g.refreshRange.length!==2)throw new RangeError('Two finite owner range endpoints required');watch(g.refreshRange,'length');watch(g.refreshRange,0);watch(g.refreshRange,1);permit(g.object,g.key,g.refreshRange[0],g.refreshRange[1]);}else protect(g.object,g.key);}}
    }
    for(const[object,map]of ranges)for(const key of map.keys())if(fixed.get(object)?.has(key))throw new RangeError('Owner refresh aliases a fixed model/guard');
    const unique=[],seen=new Map();this._live=[];
    for(const g of this._guards){let map=seen.get(g.object);if(!map){map=new Map();seen.set(g.object,map);}const key=String(g.key),previous=map.get(key);if(previous){if(!Object.is(previous.value,g.value))throw new RangeError('Owner changed during model construction');continue;}map.set(key,g);const range=ranges.get(g.object)?.get(key);g.refreshSlot=-1;if(range){g.refreshSlot=this._live.length;this._live.push({guard:g,min:range.min,max:range.max});}unique.push(g);}
    this._guards=unique;this._stage=new Float64Array(this._live.length);this._maximumPaddingM=this._maximumRadiusM=NaN;this._refreshes=0;
    const guardRuns=compileGuardRuns(this,this._guards);
    this.stats=Object.freeze({...this.stats,scope:'Reusable window initial metadata; current anchor/revision via writeInfo',guardChecks:this._guards.length,refreshableChecks:this._live.length,guardStagingBytes:this._stage.byteLength,guardRuns:guardRuns.runs,guardVectorRuns:guardRuns.xyz,guardQuaternionRuns:guardRuns.xyzw});
    if(!this.refresh(frameId,startTimeS,endTimeS))throw new RangeError('Initial reusable motion window refused: '+this._reason);
  }
  get revision(){return this._epoch;}
  _fixedCurrent(){for(let i=0;i<this._guards.length;i++){const g=this._guards[i];if(g.refreshSlot<0&&!Object.is(g.object[g.key],g.value)){this._failedGuard=i;return false;}}return true;}
  refresh(frameId,startTimeS,endTimeS){
    if(this._disposed)return false;
    if(frameId===this._frame&&startTimeS===this.startTimeS&&endTimeS===this.endTimeS&&this.isCurrent())return true;
    this._valid=false;this._epoch++;this._reason='invalid-or-repeated-frame-anchor';this._failedGuard=-1;
    if(!Number.isSafeInteger(frameId)||frameId<0||frameId<=this._frame||!Number.isFinite(startTimeS)||!Number.isFinite(endTimeS)||endTimeS<=startTimeS||endTimeS-startTimeS>1||startTimeS<this.startTimeS-this.timePaddingS)return false;
    this._frame=frameId;
    if(!this._fixedCurrent()){this._reason='owner-or-model-structural-change';return false;}
    for(let i=0;i<this._live.length;i++){const s=this._live[i],x=s.guard.object[s.guard.key];if(!Number.isFinite(x)||x<s.min||x>s.max){this._reason='owner-value-outside-refresh-range';return false;}this._stage[i]=x;}
    for(let i=0;i<this._nominal.rootPaddingM.length;i++)if(this._nominal.rootPaddingM[i]!==0){this._reason='nominal-padding-changed';return false;}
    if(!this._nominal.refit()){this._reason='nominal-refit-refused';return false;}
    this.radiiM.fill(0);
    for(let i=0;i<this._nominal.leafCount;i++){this._nominal.writeLeafInfo(i,this._leafInfo);const at=this._leafInfo.sourceIndex,m=this._models[at];if(m.type==='bounded-rigid'){const radius=this._nominal.writeLeafBoundingSphere(i,this._point);this.radiiM[at]=Math.max(this.radiiM[at],this._point.distanceTo(m.pivot)+radius);}}
    const horizon=endTimeS-startTimeS+2*this.timePaddingS;let maximumPadding=0,maximumRadius=0;
    for(let i=0;i<this._models.length;i++){const m=this._models[i];this.paddingM[i]=m.type==='bounded-rigid'?m.maxLinearSpeedMps*horizon+2*this.radiiM[i]*Math.sin(Math.min(Math.PI,m.maxAngularSpeedRadS*horizon+(m.angularJumpAllowanceRad??0))/2)+this._nominal.arithmeticGuardM:0;maximumPadding=Math.max(maximumPadding,this.paddingM[i]);maximumRadius=Math.max(maximumRadius,this.radiiM[i]);}
    if(!this.field.refit()){this._reason='expanded-refit-refused';return false;}
    if(!this._fixedCurrent()||!this._nominal.isCurrent()||!this.field.isCurrent()){this._reason='source-changed-during-window-refresh';return false;}
    for(let i=0;i<this._live.length;i++){const g=this._live[i].guard;if(!Object.is(g.object[g.key],this._stage[i])){this._reason='owner-changed-during-window-refresh';return false;}}
    for(let i=0;i<this._live.length;i++)this._live[i].guard.value=this._stage[i];
    this.startTimeS=startTimeS;this.endTimeS=endTimeS;this.durationS=endTimeS-startTimeS;this._fieldRevision=this.field.revision;this._maximumPaddingM=maximumPadding;this._maximumRadiusM=maximumRadius;this._refreshes++;this._reason='';this._valid=true;return true;
  }
  isCurrent(revision=this.revision){return this._valid&&revision===this.revision&&super.isCurrent()&&this._valid&&revision===this.revision;}
  writeInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned window info required');out.revision=this.revision;out.frameId=this._frame;out.refreshes=this._refreshes;out.ready=this.isCurrent();out.reason=this._reason;out.startTimeS=this.startTimeS;out.endTimeS=this.endTimeS;out.maximumPaddingM=this._maximumPaddingM;out.maximumRadiusM=this._maximumRadiusM;out.guardChecks=this._guards.length;out.refreshableChecks=this._live.length;out.guardStagingBytes=this._stage?.byteLength||0;out.failedGuardKey=this._failedGuard<0?'':String(this._guards[this._failedGuard]?.key);return out;}
  dispose(){if(this._disposed)return;this._valid=false;this._epoch++;this._nominal?.dispose();this._live.length=0;this._stage=null;this._models=null;super.dispose();}
}

// Capture at definition time so a later consumer cannot bless a replaced checker.
export const reusableColliderWindowCurrentKernel=Object.freeze({prototype:ReusableColliderMotionWindow.prototype,isCurrent:ReusableColliderMotionWindow.prototype.isCurrent,revisionGetter:Object.getOwnPropertyDescriptor(ReusableColliderMotionWindow.prototype,'revision').get});
