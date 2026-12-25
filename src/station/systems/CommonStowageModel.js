import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {COMMON_STOWAGE as D,COMMON_STOWAGE_BAYS} from '../CommonStowageLayout.js';
import {checkpointRange,checkpointBooleans,checkpointActuator} from './ProcessCheckpointDomain.js';

/** A finite packed manifest and a manual captive cassette. Opening never generates
 * or consumes items. Retrieval/use and hand forces are separate, unfinished work. */
export class CommonStowageModel {
 constructor(){
  this.energyJ=0;this.heatJ=0;this.powerWatts=0;
  this.bays=COMMON_STOWAGE_BAYS.map(spec=>({spec,items:spec.items,
   slide:new BoundedActuator(0,0,D.travel,.085,.35),
   latch:new BoundedActuator(0,0,D.latchTravel,.035,.25),
   obstructed:false,manualWorkJ:0,latchWorkJ:0}));
 }
 validateCheckpoint(state){
  const fail=()=>{throw Error('Неверное состояние грузовых кассет');};
  if(!state||!Array.isArray(state.bays)||state.bays.length!==this.bays.length||['energyJ','heatJ','powerWatts'].some(k=>state[k]!==0))fail();
  for(let i=0;i<this.bays.length;i++){const b=state.bays[i],live=this.bays[i];if(!b)fail();checkpointBooleans(b,['obstructed'],fail);for(const key of ['slide','latch'])checkpointActuator(b[key],live[key],fail);for(const key of ['manualWorkJ','latchWorkJ'])checkpointRange(b[key],0,Infinity,fail);}
 }
 get requestedWatts(){return 0;}
 get trackedMassKg(){let sum=0;for(let i=0;i<this.bays.length;i++)for(let j=0;j<this.bays[i].items.length;j++)sum+=this.bays[i].items[j].massKg;return sum;}
 command(index){const b=this.bays[index];if(!b)return false;b.slide.command(b.slide.target>0?0:D.travel);return true;}
 update(dt){
  if(!(Number.isFinite(dt)&&dt>0))return;
  const count=Math.ceil(dt*120),h=dt/count;
  for(let n=0;n<count;n++)for(let i=0;i<this.bays.length;i++){
   const b=this.bays[i],s=b.slide,l=b.latch;
   const moving=Math.abs(s.target-s.position)>1e-5||Math.abs(s.velocity)>1e-5;
   l.command(moving||s.position!==0?D.latchTravel:0);
   const beforeLatch=l.position;l.step(h);
   if(Math.abs(l.target-l.position)<.00004&&Math.abs(l.velocity)<.0004){l.position=l.target;l.velocity=0;l.moving=false;}
   b.latchWorkJ+=Math.abs(l.position-beforeLatch)*8;
   const before=s.position;
   if(moving&&l.position===D.latchTravel&&!b.obstructed)s.step(h);
   else{s.velocity=0;s.moving=false;}
   if(l.position===D.latchTravel&&!b.obstructed&&Math.abs(s.target-s.position)<.00015&&Math.abs(s.velocity)<.0015){s.position=s.target;s.velocity=0;s.moving=false;}
   b.manualWorkJ+=Math.abs(s.position-before)*D.frictionN;
  }
 }
}
