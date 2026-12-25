import {StationManeuver} from '../core/StationManeuver.js';
import {CapturedVehicleStep} from './VehicleStepJournal.js';
import {VehicleStationInterval} from './VehicleStationInterval.js';
import {OrbitalVehicle} from './OrbitalVehicle.js';

const META_KEYS=Object.freeze(['sourceKind', 'startTimeS', 'endTimeS', 'durationS', 'sourceSerial', 'maxSpans']);

/** Explicit bounded partition of ONE minted accepted vehicle step at actual
 * station-cell/command boundaries. No time epsilon skips a sliver; if a boundary
 * cannot round-trip through the captured fraction, coverage stays unresolved.
 * Historical source and fixed-size query storage; interval creation is cold. */
export class StationStepPartition{
  #reusable;#meta;#raw;#span;#interval;#intervalInfo;#intervalIndex=-1;#intervalRevision=-1;#valid=false;#revision=0;#disposed=false;
  #step;#trajectory;#history;#lastCommand;#fractions;#times;#count=0;#status='unresolved';#reason='not-partitioned';#trial;
  constructor({step,trajectory,maxSpans=8,trial=false,reusable=false}={}){
    if(typeof reusable!=='boolean'||typeof trial!=='boolean'||(trial?!(step instanceof OrbitalVehicle):!(step instanceof CapturedVehicleStep))||!(trajectory instanceof StationManeuver)||!Number.isInteger(maxSpans)||maxSpans<1||maxSpans>256)throw new RangeError('Actual step and bounded station partition required');
    this.#trial=trial;this.#reusable=reusable;this.#step=step;this.#trajectory=trajectory;this.#meta={sourceKind:trial?'trial':'accepted',startTimeS:NaN,endTimeS:NaN,durationS:NaN,sourceSerial:0,maxSpans};this.#fractions=new Float64Array(maxSpans+1);this.#times=new Float64Array(maxSpans+1);this.#raw={data:new Float64Array(180),format:'',status:'unavailable',reason:'not-read',serial:0,startTimeS:NaN,durationS:NaN,endTimeS:NaN};this.#span={endpointsKm:new Float64Array(12),status:'invalid',reason:'not-read',t0S:NaN,t1S:NaN,validUntilS:NaN,segmentStartS:NaN,segmentIndex:-1,historyLength:0};this.#intervalInfo={revision:0,ready:false,reason:'',reusable:true,typedBytes:0};
    for(const key of META_KEYS)Object.defineProperty(this,key,{get:Object.getOwnPropertyDescriptor(StationStepPartition.prototype,key).get,enumerable:true});
    this.spanResult={status:'invalid',reason:'not-read',lo:NaN,hi:NaN,startTimeS:NaN,endTimeS:NaN};
    if(reusable)this.#interval=new VehicleStationInterval({vehicle:step,trajectory,trial,reusable:true});if(!this.#load()&&!reusable)throw new Error(this.#reason);if(!reusable)this.#raw=this.#span=null;Object.freeze(this);
  }
  #load(){
    this.#valid=false;this.#count=0;this.#status='unresolved';this.#reason='not-partitioned';this.#fractions.fill(NaN);this.#times.fill(NaN);const raw=this.#raw,span=this.#span,trajectory=this.#trajectory,maxSpans=this.#meta.maxSpans;
    if(this.#trial)this.#step.writeTrialStep(raw);else this.#step.writeLastStep(raw);if(raw.status!==(this.#trial?'ready':'available')){this.#reason='Step source is not available';return false;}
    this.#history=trajectory.segments.length;this.#lastCommand=trajectory.segments.at(-1)?.t0;this.#meta.startTimeS=raw.startTimeS;this.#meta.endTimeS=raw.endTimeS;this.#meta.durationS=raw.durationS;this.#meta.sourceSerial=raw.serial;this.#fractions[0]=0;this.#times[0]=this.#meta.startTimeS;let t=this.#meta.startTimeS,lo=0;
    while(t<this.#meta.endTimeS){
      if(this.#count>=maxSpans){this.#reason='partition-budget';break;}
      trajectory.writePositionSpan(t,span);if(span.status!=='available'){this.#reason='station-cell-unavailable';break;}
      const end=Math.min(this.#meta.endTimeS,span.validUntilS),hi=end===this.#meta.endTimeS?1:(end-this.#meta.startTimeS)/this.#meta.durationS;
      if(!(end>t&&hi>lo&&hi<=1)||this.#meta.startTimeS+this.#meta.durationS*hi!==end){this.#reason='unrepresentable-cell-split';break;}
      this.#count++;this.#fractions[this.#count]=hi;this.#times[this.#count]=end;t=end;lo=hi;
    }
    if(t===this.#meta.endTimeS&&lo===1){this.#status='resolved';this.#reason='actual-station-cell-partition';}
    this.#valid=true;return true;
  }
  refresh(){if(!this.#reusable||this.#disposed)return false;this.#valid=false;this.#revision++;this.#interval.invalidate();this.#intervalIndex=this.#intervalRevision=-1;try{return this.#load()&&this.#status==='resolved'&&this.isCurrent();}catch{this.#valid=false;this.#reason='partition-refresh-failed';return false;}}
  interval(index,revision=this.#revision){
    if(!this.#reusable||this.#disposed)return null;const s=this.span(index,revision);if(s.status!=='resolved'){this.#interval.invalidate();return null;}
    if(this.#intervalIndex===index&&this.#intervalRevision===this.#revision&&this.#interval.isCurrent())return this.#interval;
    if(!this.#interval.refresh(s.lo,s.hi)||this.#interval.sourceSerial!==this.#meta.sourceSerial||!this.isCurrent(revision)){this.#interval.invalidate();return null;}this.#intervalIndex=index;this.#intervalRevision=this.#revision;return this.#interval;
  }
  writeStorageInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned partition storage info required');if(this.#interval)this.#interval.writeStorageInfo(this.#intervalInfo);else this.#intervalInfo.typedBytes=0;out.revision=this.#revision;out.ready=this.isCurrent();out.reusable=this.#reusable;out.typedBytes=(this.#raw?.data.byteLength||0)+(this.#span?.endpointsKm.byteLength||0)+(this.#fractions?.byteLength||0)+(this.#times?.byteLength||0)+this.#intervalInfo.typedBytes;return out;}
  dispose(){if(!this.#reusable||this.#disposed)return false;this.#disposed=true;this.#valid=false;this.#revision++;this.#interval?.dispose();this.#interval=this.#step=this.#trajectory=this.#raw=this.#span=this.#fractions=this.#times=null;return true;}
  get revision(){return this.#revision;}
  get sourceKind(){return this.#meta.sourceKind;}
  get startTimeS(){return this.#meta.startTimeS;}
  get endTimeS(){return this.#meta.endTimeS;}
  get durationS(){return this.#meta.durationS;}
  get sourceSerial(){return this.#meta.sourceSerial;}
  get maxSpans(){return this.#meta.maxSpans;}
  isCurrent(revision=this.#revision){return !this.#disposed&&this.#valid&&revision===this.#revision&&(!this.#trial||this.#step.isTrialStepCurrent(this.#meta.sourceSerial))&&this.#trajectory.segments.length===this.#history&&this.#trajectory.segments.at(-1)?.t0===this.#lastCommand&&this.#trajectory.canSample(this.#meta.endTimeS);}
  writeInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned partition info required');const current=this.isCurrent();out.status=this.#disposed?'disposed':current?this.#status:'invalid';out.reason=this.#disposed?'partition-disposed':current?this.#reason:'stale-station-history';out.count=this.#count;out.maxSpans=this.#meta.maxSpans;out.startTimeS=this.#meta.startTimeS;out.endTimeS=this.#meta.endTimeS;return out;}
  span(index,revision=this.#revision){const s=this.spanResult;s.status='invalid';s.reason='invalid-stale-or-unresolved-partition';s.lo=s.hi=s.startTimeS=s.endTimeS=NaN;if(this.#status!=='resolved'||!this.isCurrent(revision)||!Number.isInteger(index)||index<0||index>=this.#count)return s;s.lo=this.#fractions[index];s.hi=this.#fractions[index+1];s.startTimeS=this.#times[index];s.endTimeS=this.#times[index+1];s.status='resolved';s.reason='actual-station-cell-span';return s;}
  createInterval(index,config={}){const s=this.span(index);if(s.status!=='resolved')throw new Error(s.reason);return new VehicleStationInterval({...config,vehicle:this.#step,trajectory:this.#trajectory,fractionLo:s.lo,fractionHi:s.hi,trial:this.#trial});}
}
