import {Vector3} from 'three';
import {OrbitalVehicle} from './OrbitalVehicle.js';
const N=30,WIDTH=6*N,KEY=Symbol('copied-accepted-vehicle-step');
const prepare=out=>{
  if(!(out?.data instanceof Float64Array)||out.data.length!==WIDTH)throw new RangeError('Caller-owned180-component Float64 step record required');
  out.data.fill(NaN);out.format='orbital-vehicle-rk4-v1';out.status='unavailable';out.reason='unavailable-journal-record';out.serial=0;out.startTimeS=out.durationS=out.endTimeS=NaN;return out;
};

/** Immutable copied accepted step, minted only by a real vehicle journal.
 * writeLastStep deliberately follows the same copied-record contract as the
 * vehicle; later physics/reset/disposal cannot rewrite this historical data. */
export class CapturedVehicleStep{
  #data;#start;#duration;#end;#serial;
  constructor(key,data,start,duration,end,serial){if(key!==KEY)throw new TypeError('A copied accepted journal step is required');this.#data=data;this.#start=start;this.#duration=duration;this.#end=end;this.#serial=serial;this.r=Object.freeze(new Vector3(data[150],data[151],data[152]));Object.freeze(this);}
  writeLastStep(out){prepare(out);out.data.set(this.#data);out.startTimeS=this.#start;out.durationS=this.#duration;out.endTimeS=this.#end;out.serial=this.#serial;out.status='available';out.reason='copied-accepted-journal-step';return out;}
}

/** Bounded opt-in accepted-step window. Full capacity latches overflow and keeps
 * the prefix: it never silently overwrites an earlier unexamined substep.
 * An incomplete/failed stage or a time gap cannot be certified complete. */
export class VehicleStepJournal{
  #vehicle;#data;#meta;#capacity;#count=0;#accepted=0;#serial=0;#pending=false;#invalid='';#active=true;#attached=true;#expected;#windowStart;#slot=-1;#generation=0;#deferred;#waiting;#armedAt;
  constructor(vehicle,{capacity=128,deferUntilFirstStep=false}={}){
    if(!(vehicle instanceof OrbitalVehicle)||!vehicle.initialized||!Number.isInteger(capacity)||capacity<1||capacity>4096||typeof deferUntilFirstStep!=='boolean')throw new RangeError('Initialized actual vehicle and bounded journal capacity required');
    this.#vehicle=vehicle;this.#capacity=capacity;this.#data=new Float64Array(capacity*WIDTH);this.#meta=new Float64Array(capacity*4);this.#deferred=this.#waiting=deferUntilFirstStep;this.#armedAt=this.#expected=vehicle.time;this.#windowStart=this.#waiting?NaN:vehicle.time;
    vehicle.claimStepJournal(this,Object.freeze({begin:(y,t,h)=>this.#begin(y,t,h),end:(k,y,t)=>this.#end(k,y,t),invalidate:reason=>{this.#invalid=reason;if(reason==='journal-released')this.#attached=false;}}));Object.freeze(this);
  }
  get memoryBytes(){return (this.#data?.byteLength||0)+(this.#meta?.byteLength||0);}
  #begin(y,t,h){
    // Explicitly armed before release: the kinematically attached lead is NOT
    // an RK4 span. Anchor only on the first actual integration and report it.
    if(this.#waiting){if(!Number.isFinite(t)||t<this.#armedAt)this.#invalid='invalid-deferred-start';this.#windowStart=this.#expected=t;this.#waiting=false;}
    if(this.#pending)this.#invalid='prior-substep-incomplete';if(t!==this.#expected)this.#invalid='unrecorded-time-gap';this.#pending=true;this.#slot=this.#count<this.#capacity?this.#count:-1;
    if(this.#slot>=0){const m=this.#slot*4;this.#meta[m]=t;this.#meta[m+1]=h;for(let i=0;i<N;i++)this.#data[this.#slot*WIDTH+i]=y[i];}
  }
  #end(k,y,t){
    this.#accepted++;this.#serial++;this.#expected=t;if(!this.#pending)this.#invalid='accepted-without-begin';
    if(this.#slot>=0){const p=this.#slot*WIDTH,m=this.#slot*4,start=this.#meta[m],h=this.#meta[m+1];this.#meta[m+2]=t;this.#meta[m+3]=this.#serial;
      for(let j=0;j<4;j++)for(let i=0;i<N;i++)this.#data[p+(j+1)*N+i]=k[j][i];for(let i=0;i<N;i++)this.#data[p+5*N+i]=y[i];
      let finite=Number.isFinite(start)&&Number.isFinite(h)&&h>0&&Number.isFinite(t)&&t>start&&t===start+h;for(let i=0;i<WIDTH;i++)if(!Number.isFinite(this.#data[p+i]))finite=false;if(!finite)this.#invalid='nonfinite-or-unrepresentable-step';this.#count++;
    }
    this.#pending=false;this.#slot=-1;
  }
  writeInfo(out){
    if(!out||typeof out!=='object')throw new TypeError('Caller-owned journal info required');
    out.status=!this.#active?'disposed':this.#pending?'incomplete':this.#invalid?'invalid':this.#waiting?'awaiting-first-step':this.#accepted>this.#capacity?'overflow':this.#count?'complete':'empty';out.reason=this.#pending?'substep-incomplete':this.#invalid||out.status;out.capacity=this.#capacity;out.count=this.#count;out.accepted=this.#accepted;out.dropped=Math.max(0,this.#accepted-this.#count);out.generation=this.#generation;out.armedTimeS=this.#armedAt;out.deferredStart=this.#deferred;out.unintegratedLeadS=this.#windowStart-this.#armedAt;out.windowStartTimeS=this.#windowStart;out.capturedEndTimeS=this.#count&&this.#meta?this.#meta[(this.#count-1)*4+2]:NaN;out.acceptedEndTimeS=this.#expected;out.memoryBytes=this.memoryBytes;return out;
  }
  writeStep(index,out){
    prepare(out);if(!this.#active||this.#pending||this.#invalid){out.reason=!this.#active?'journal-disposed':this.#pending?'substep-incomplete':this.#invalid;return out;}
    if(!Number.isInteger(index)||index<0||index>=this.#count){out.reason='journal-index-unavailable';return out;}
    const p=index*WIDTH,m=index*4;for(let i=0;i<WIDTH;i++)out.data[i]=this.#data[p+i];out.startTimeS=this.#meta[m];out.durationS=this.#meta[m+1];out.endTimeS=this.#meta[m+2];out.serial=this.#meta[m+3];out.status='available';out.reason='accepted-journal-step';return out;
  }
  capture(index){const out={data:new Float64Array(WIDTH)};this.writeStep(index,out);if(out.status!=='available')throw new Error(out.reason);return new CapturedVehicleStep(KEY,out.data,out.startTimeS,out.durationS,out.endTimeS,out.serial);}
  /** Explicit new window, only between completed substeps. Failed pending work
   * requires disposal/new ownership rather than being silently cleared. */
  reset(){if(!this.#active||!this.#attached||this.#pending)throw new Error('Cannot reset a disposed/detached/incomplete journal');this.#count=this.#accepted=0;this.#invalid='';this.#waiting=this.#deferred;this.#armedAt=this.#expected=this.#vehicle.time;this.#windowStart=this.#waiting?NaN:this.#vehicle.time;this.#generation++;return this;}
  dispose(){if(!this.#active)return;this.#vehicle.releaseStepJournal(this);this.#active=false;this.#data=this.#meta=null;}
}
