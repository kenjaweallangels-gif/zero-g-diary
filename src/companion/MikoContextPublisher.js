import {MikoWorldObservation} from './MikoWorldObservation.js';
const fraction=v=>Number.isFinite(v)&&v>=0&&v<=1?v:null;
/** Opt-in diagnostic telemetry only, on a wall timer outside the frame loop.
 * The broker never becomes an actor/physics owner or a route/visibility oracle. */
export class MikoContextPublisher {
  #observer;#fetch;#timer=null;#busy=false;#disposed=false;#controller=null;#serial=0;#lastFrame=-1;#frameSeenAt=0;#progressSeen=false;
  constructor({observation,fetchImpl=globalThis.fetch,now=()=>Date.now(),periodMs=1000}={}){
    if(!(observation instanceof MikoWorldObservation)||typeof fetchImpl!=='function'||typeof now!=='function'||!Number.isFinite(periodMs)||periodMs<250||periodMs>1000)throw TypeError('Actual observer and bounded diagnostic timer required');
    this.#observer=observation;this.#lastFrame=observation.state.frame;this.#fetch=fetchImpl.bind(globalThis);this.now=now;this.periodMs=periodMs;this.producerId=globalThis.crypto.randomUUID();this.status={state:'not-started',reason:null};
  }
  start(){if(this.#disposed||this.#timer!==null)return false;this.#timer=setInterval(()=>{void this.publish();},this.periodMs);void this.publish();return true;}
  async publish(){
    if(this.#disposed||this.#busy)return false;this.#busy=true;const controller=this.#controller=new AbortController();
    try{
      const s=this.#observer.state,t=this.now();if(s.frame>this.#lastFrame){this.#lastFrame=s.frame;this.#frameSeenAt=t;this.#progressSeen=true;}
      const valid=this.#progressSeen&&s.frame===this.#lastFrame&&s.valid&&Number.isSafeInteger(s.frame)&&s.frame>=0&&Number.isFinite(s.timeS)&&s.timeS===s.renderTimeS&&s.timeS===s.stationTimeS&&t-this.#frameSeenAt>=0&&t-this.#frameSeenAt<=2000;
      const a=s.actor,known=valid&&a.known;
      const body={version:1,producerId:this.producerId,serial:++this.#serial,observedAtRealMs:t,frameIndex:Math.max(-1,s.frame),
        world:{known:!!valid,reason:valid?'current-observation':'world-or-observation-stale',simTimeS:valid?s.timeS:null,renderTimeS:valid?s.renderTimeS:null,stationTimeS:valid?s.stationTimeS:null,renderFrame:valid?s.renderFrame:''},
        actor:{known:!!known,reason:known?a.reason:valid?a.reason:'world-unavailable',owner:known?a.owner:'unknown',mode:known?a.mode:'unknown',host:known?a.host:'unknown',anchor:known?a.anchor:'unknown',busy:known?!!a.busy:false,onRails:known?!!a.onRails:false,
          positionEciKm:known?a.positionEciKm.toArray():null,positionStationM:known?a.positionStationM.toArray():null,suitOxygenFraction:known?fraction(a.suitOxygenFraction):null,suitPowerFraction:known?fraction(a.suitPowerFraction):null,suitPropellantFraction:known?fraction(a.suitPropellantFraction):null},visibility:'unknown',routesKnown:false,companionResourcesKnown:false,actionAuthorized:false};
      const r=await this.#fetch('/miko-session/world-context',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Miko-Context-Consent':'1'},body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(3000)])});
      if(!r.ok)throw Error('context-relay-unavailable');if(!this.#disposed){this.status.state='published';this.status.reason=null;}return true;
    }catch{if(!this.#disposed){this.status.state='unavailable';this.status.reason='context-relay-unavailable';}return false;}
    finally{this.#busy=false;if(this.#controller===controller)this.#controller=null;}
  }
  async dispose(){if(this.#disposed)return;this.#disposed=true;clearInterval(this.#timer);this.#timer=null;this.#controller?.abort();this.status.state='disposed';
    await this.#fetch('/miko-session/world-context',{method:'DELETE',credentials:'omit',headers:{'Content-Type':'application/json','X-Miko-Context-Consent':'1'},body:JSON.stringify({producerId:this.producerId}),signal:AbortSignal.timeout(3000)}).catch(()=>{});
  }
}
