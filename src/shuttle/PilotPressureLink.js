import {PilotCabinAtmosphere} from './PilotCabinAtmosphere.js';
import {PilotVestibuleInventory} from './PilotVestibuleInventory.js';
const R=8.31446261815324;

/** Authored isothermal bypass between two finite well-mixed inventories.
 * Flow=min(conductance*abs(deltaP),maxFlow), integrated analytically for fixed
 * volume/T between crew-exchange steps. Not an orifice/choked-flow/heat model.
 * A null vestibule is UNKNOWN, never a vacuum or an infinite station supply.
 * Boundary evidence must cover the whole accepted interval and retain the same
 * seal identity. A lease/docked flag alone is insufficient. No auto-reopening. */
export class PilotPressureLink{
 #owner=null;#time;#requested=false;#seal=null;#reason='';#boundarySeal=null;
 #cabinState={};#vestibuleState={};#flow=0;#total=0;#signed=0;
 constructor({cabin,vestibuleInventory=null,vestibule=vestibuleInventory?.gas??null,readBoundary=null,conductanceMolPerSPa=2e-5,maxFlowMolS=.05}={}){
  if(vestibuleInventory!==null&&(!(vestibuleInventory instanceof PilotVestibuleInventory)||vestibuleInventory.owned||vestibuleInventory.gas!==vestibule||vestibuleInventory.time!==cabin?.time))throw new RangeError('Invalid vestibule lifecycle binding');
  if(!(cabin instanceof PilotCabinAtmosphere)||cabin.owned||vestibule!==null&&(!(vestibule instanceof PilotCabinAtmosphere)||vestibule===cabin||vestibule.owned||vestibule.time!==cabin.time||vestibule.config.temperatureK!==cabin.config.temperatureK||vestibule.config.crewCount!==0)||readBoundary!==null&&typeof readBoundary!=='function'||!Number.isFinite(conductanceMolPerSPa)||conductanceMolPerSPa<=0||conductanceMolPerSPa>1||!Number.isFinite(maxFlowMolS)||maxFlowMolS<=0||maxFlowMolS>100)throw new RangeError('Invalid finite pressure link');
  Object.defineProperties(this,{cabin:{value:cabin,enumerable:true},vestibule:{value:vestibule,enumerable:true},vestibuleInventory:{value:vestibuleInventory,enumerable:true},readBoundary:{value:readBoundary},config:{value:Object.freeze({conductanceMolPerSPa,maxFlowMolS}),enumerable:true}});this.#time=cabin.time;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 get requested(){return this.#requested;}
 get departureSafe(){return !this.#requested;}
 claim(owner,time){if(!owner||this.owned||time!==this.#time||!this.cabin.isOwnedBy(owner)||this.cabin.time!==time||this.vestibule?.owned)throw new Error('Pressure link requires its cabin clock owner');this.vestibule?.claim(owner,time);try{this.vestibuleInventory?.claim(owner,time);}catch(error){this.vestibule?.release(owner);throw error;}this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.close();this.vestibuleInventory?.release(owner);this.vestibule?.release(owner);this.#owner=null;return true;}
 #boundary(from,to){
  this.#boundarySeal=null;
  if(!this.#owner||!this.cabin.isOwnedBy(this.#owner)||this.cabin.time!==to)return 'clock';
  if(!this.vestibule)return 'unknown-inventory';
  if(!this.vestibule.isOwnedBy(this.#owner)||this.vestibule.time!==to)return 'clock';
  if(this.vestibuleInventory&&!this.vestibuleInventory.knownAt(to))return 'unknown-inventory';
  let b;try{b=this.readBoundary?.(from,to);}catch{return 'boundary-error';}
  if(!b)return 'unknown-seal';
  if(!Number.isFinite(b.fromTime)||!Number.isFinite(b.throughTime)||b.fromTime>from||b.throughTime<to)return 'stale';
  if(b.docked!==true)return 'undocked';
  if(b.mateSealed!==true||!b.sealIdentity||typeof b.sealIdentity!=='object')return 'unknown-seal';
  if(b.cabinClosed!==true||b.stationClosed!==true)return 'hatch-open';
  if(b.crewTransferIdle!==true)return 'crew-transfer';
  this.#boundarySeal=b.sealIdentity;return '';
 }
 requestEqualization(){
  const reason=this.#boundary(this.#time,this.#time);if(reason){this.close(reason);return false;}
  this.#seal=this.#boundarySeal;this.#requested=true;this.#reason='';return true;
 }
 close(reason=''){this.#requested=false;this.#seal=null;this.#reason=reason;this.#flow=0;return true;}
 advanceTo(owner,time){
  if(!owner||owner!==this.#owner||!Number.isFinite(time)||time<this.#time||this.cabin.time!==time||!this.cabin.isOwnedBy(owner)||this.vestibule&&(!this.vestibule.isOwnedBy(owner)||this.vestibule.time!==this.#time))throw new RangeError('Invalid pressure link endpoint');
  this.vestibuleInventory?.validateAdvance(owner,time);
  const from=this.#time,dt=time-from;this.vestibule?.advanceTo(owner,time);this.vestibuleInventory?.advanceTo(owner,time);
  const reason=this.#boundary(from,time);
  if(this.#requested&&(reason||this.#seal!==this.#boundarySeal))this.close(reason||'seal-changed');
  if(dt>0){
   this.#flow=0;
   if(this.#requested){
    const a=this.cabin.writeState(this.#cabinState),b=this.vestibule.writeState(this.#vestibuleState),delta=a.pressurePa-b.pressurePa,d=Math.abs(delta),k=R*a.temperatureK*(1/a.volumeM3+1/b.volumeM3),g=this.config.conductanceMolPerSPa,f=this.config.maxFlowMolS,threshold=f/g;
    // Integrate the saturated linear region, then the exponential tail. expm1
    // preserves tiny pressure differences; d/k caps transfer at equilibrium.
    const saturatedS=d>threshold?Math.min(dt,(d-threshold)/(k*f)):0,remainingD=Math.max(0,d-k*f*saturatedS),tail=-remainingD*Math.expm1(-g*k*(dt-saturatedS))/k,moles=Math.min(d/k,f*saturatedS+tail);
    const moved=delta>=0?this.cabin.transferMolesTo(owner,this.vestibule,moles):this.vestibule.transferMolesTo(owner,this.cabin,moles),signed=delta>=0?moved:-moved;
    this.#flow=signed/dt;this.#total+=moved;this.#signed+=signed;
   }
  }
  this.#time=time;
 }
 /** Sampling never opens/closes a valve or transfers gas. An invalid current
  * boundary masks availability immediately; the next step clears its command. */
 writeState(out){
  const reason=this.#boundary(this.#time,this.#time),a=this.cabin.writeState(this.#cabinState),known=!!this.#owner&&this.cabin.isOwnedBy(this.#owner)&&this.cabin.time===this.#time&&!!this.vestibule&&this.vestibule.isOwnedBy(this.#owner)&&this.vestibule.time===this.#time&&(!this.vestibuleInventory||this.vestibuleInventory.knownAt(this.#time)),b=known?this.vestibule.writeState(this.#vestibuleState):null,changed=this.#requested&&!reason&&this.#seal!==this.#boundarySeal;
  out.time=this.#time;out.inventoryKnown=known;out.cabinPressurePa=this.cabin.isOwnedBy(this.#owner)&&this.cabin.time===this.#time?a.pressurePa:NaN;out.vestibulePressurePa=b?b.pressurePa:NaN;out.differencePa=b?out.cabinPressurePa-b.pressurePa:NaN;out.requested=this.#requested;out.available=!reason&&!changed;out.valveOpen=this.#requested&&out.available;out.reason=reason||(changed?'seal-changed':this.#reason);out.flowMolS=out.valveOpen?this.#flow:0;out.transferredMol=this.#total;out.signedTransferMol=this.#signed;return out;
 }
}
