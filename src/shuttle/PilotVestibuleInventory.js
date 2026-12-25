import {PilotCabinAtmosphere} from './PilotCabinAtmosphere.js';
import {PilotVestibuleOpening} from './PilotVestibuleOpening.js';

/** Initial closed-design gas, owned by the pressure link's accepted clock.
 * Initial conditions must be explicit: a missing inventory is never a vacuum.
 * The ordinary departure scenario starts with a prepared evacuated passage.
 * Once its boundary opens, this fixed-volume model has no outflow/moving-volume
 * solution. Retain the species ledger as unresolved, mask pressure and never
 * refill/revalidate on recapture. This is not a live seal certificate. */
export class PilotVestibuleInventory{
 #owner=null;#time;#lostReason='';#lostAfterTime=null;#lostByTime=null;#sample={};
 #openingState={};#maximumOpeningM=0;#maximumControlVolumeM3=null;
 constructor({hardware,time,flight,readClosure,initialGas,openingGeometry=null}={}){
  if(openingGeometry!==null&&(!(openingGeometry instanceof PilotVestibuleOpening)||openingGeometry.flight!==flight||openingGeometry.config.closedVolumeM3!==hardware?.netGeometryM3))throw new RangeError('Opening geometry must belong to this vestibule and flight');
  if(hardware?.kind!=='closed-design-hardware-ledger'||!Number.isFinite(hardware.netGeometryM3)||!Number.isFinite(time)||flight?.time!==time||flight?.vehicle?.time!==time||flight?.phase!=='docked'||flight?.latch?.position!==1||flight?.latch?.velocity!==0||!(flight.releaseStrokeM>0)||typeof readClosure!=='function'||!initialGas||![initialGas.pressurePa,initialGas.temperatureK,initialGas.oxygenFraction,initialGas.co2Fraction].every(Number.isFinite))throw new RangeError('Explicit closed vestibule geometry, pose and initial gas are required');
  const conditions=Object.freeze({pressurePa:initialGas.pressurePa,temperatureK:initialGas.temperatureK,oxygenFraction:initialGas.oxygenFraction,co2Fraction:initialGas.co2Fraction});
  Object.defineProperties(this,{gas:{value:new PilotCabinAtmosphere({time,volumeM3:hardware.netGeometryM3,...conditions,crewCount:0}),enumerable:true},flight:{value:flight},readClosure:{value:readClosure},openingGeometry:{value:openingGeometry,enumerable:true},initialGas:{value:conditions,enumerable:true},volumeM3:{value:hardware.netGeometryM3,enumerable:true}});this.#time=time;
  if(this.#currentReason())throw new Error('Initial vestibule boundary is not closed');
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 #currentReason(){
  let b;try{b=this.readClosure();}catch{return 'boundary-error';}
  if(!b||b.portOwned!==true)return 'unknown-boundary';
  if(b.shipClosed!==true||b.stationClosed!==true)return 'hatch-open';
  const f=this.flight;
  if(f.phase!=='docked'&&f.phase!=='unlatching'&&f.phase!=='relatching'||f.latch.position!==1||f.latch.velocity!==0)return 'mate-open';
  return '';
 }
 claim(owner,time){if(!owner||this.owned||time!==this.#time||!this.gas.isOwnedBy(owner)||this.gas.time!==time||this.flight.time!==time||this.flight.vehicle.time!==time)throw new Error('Vestibule inventory requires the aligned pressure-link owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 validateAdvance(owner,time){
  if(!owner||owner!==this.#owner||!Number.isFinite(time)||time<this.#time||!this.gas.isOwnedBy(owner)||this.gas.time!==this.#time||this.flight.time!==time||this.flight.vehicle.time!==time)throw new RangeError('Invalid vestibule inventory endpoint');
 }
 advanceTo(owner,time){
  if(!owner||owner!==this.#owner||!Number.isFinite(time)||time<this.#time||!this.gas.isOwnedBy(owner)||this.gas.time!==time||this.flight.time!==time||this.flight.vehicle.time!==time)throw new RangeError('Invalid vestibule inventory endpoint');
  if(!this.#lostReason){const reason=this.#currentReason();if(reason){this.#lostReason=reason;this.#lostAfterTime=this.#time;this.#lostByTime=time;}}
  if(this.openingGeometry){const g=this.openingGeometry.writeState(time,this.#openingState);if(g.valid){this.#maximumOpeningM=Math.max(this.#maximumOpeningM,g.strokeM);this.#maximumControlVolumeM3=Math.max(this.#maximumControlVolumeM3??0,g.controlVolumeM3);}}
  this.#time=time;
 }
 /** Read-only current validity masks a newly opened boundary even while paused.
  * Permanent loss is recorded by the next accepted-clock update, not rendering. */
 knownAt(time){return !!this.#owner&&this.gas.isOwnedBy(this.#owner)&&this.#time===time&&this.gas.time===time&&this.flight.time===time&&this.flight.vehicle.time===time&&!this.#lostReason&&!this.#currentReason();}
 writeState(out){
  const known=this.knownAt(this.#time),gas=this.gas.writeState(this.#sample);
  out.time=this.#time;out.inventoryKnown=known;out.pressurePa=known?gas.pressurePa:NaN;out.volumeM3=this.volumeM3;out.temperatureK=known?gas.temperatureK:NaN;out.status=known?'initial-closed-inventory':'unresolved';out.reason=this.#lostReason||this.#currentReason()||'clock';if(known)out.reason='';
  out.lostAfterTime=this.#lostAfterTime;out.lostByTime=this.#lostByTime;out.referenceOxygenKg=gas.oxygenKg;out.referenceCo2Kg=gas.co2Kg;out.referenceInertKg=gas.inertKg;out.unresolvedMassKg=known?0:gas.totalMassKg;out.sealQualified=false;
  const g=this.openingGeometry?.writeState(this.#time,this.#openingState);out.openingGeometryKnown=g?.valid===true;out.controlVolumeM3=g?.valid?g.controlVolumeM3:NaN;out.volumeRateM3S=g?.valid?g.volumeRateM3S:NaN;out.geometricOpeningM2=g?.valid?g.geometricOpeningM2:NaN;out.openingReason=g?.reason??'unavailable';out.maximumOpeningM=this.#maximumOpeningM;out.maximumControlVolumeM3=this.#maximumControlVolumeM3;return out;
 }
}
