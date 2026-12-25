/** Authored isolated instrument/light supply, not the spacecraft power system.
 * An ideal regulated28V output serves both display suites (including grip
 * readouts), their processor and a lamp.
 *600Wh,36+8+12W and90% conversion efficiency are prototype choices, not measured
 * hardware. No recharge, solar input, cell voltage/thermal or flight-control bus.
 * Only the live clock owner advances energy to accepted vehicle time. */
export class PilotInstrumentPower{
 #owner=null;#time;#energyJ;#initialJ;#deliveredJ=0;#lossJ=0;#enabled=true;#requested=true;#depletedAt=null;
 constructor({time=0,capacityWh=600,initialWh=capacityWh,voltageV=28,efficiency=.9,displaysW=36,processorW=8,lampW=12}={}){
  if(![time,capacityWh,initialWh,voltageV,efficiency,displaysW,processorW,lampW].every(Number.isFinite)||capacityWh<=0||capacityWh>1e5||initialWh<0||initialWh>capacityWh||voltageV<=0||voltageV>1000||efficiency<=.01||efficiency>1||[displaysW,processorW,lampW].some(v=>v<0||v>1e6)||displaysW+processorW+lampW<=0)throw new RangeError('Invalid instrument supply');
  Object.defineProperty(this,'config',{value:Object.freeze({capacityWh,voltageV,efficiency,displaysW,processorW,lampW,loadW:displaysW+processorW+lampW}),enumerable:true});this.#time=time;this.#initialJ=this.#energyJ=initialWh*3600;if(!this.#energyJ)this.#depletedAt=time;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 get requestedEnabled(){return this.#requested;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Instrument supply requires one aligned clock owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 requestEnabled(on){if(!this.#owner||typeof on!=='boolean')return false;this.#requested=on;return true;}
 advanceTo(owner,time){
  if(!owner||owner!==this.#owner||!Number.isFinite(time)||time<this.#time)throw new RangeError('Invalid instrument supply advance');
  const dt=time-this.#time,c=this.config,drawW=c.loadW/c.efficiency;
  if(this.#enabled&&this.#energyJ>0&&dt>0){
   const duration=Math.min(dt,this.#energyJ/drawW),spent=duration*drawW,delivered=spent*c.efficiency;
   this.#deliveredJ+=delivered;this.#lossJ+=spent-delivered;
   if(dt>=this.#energyJ/drawW){this.#depletedAt=this.#time+duration;this.#energyJ=0;}else this.#energyJ-=spent;
  }
  this.#time=time;this.#enabled=this.#requested;
 }
 writeState(out){
  const c=this.config,operational=this.#enabled&&this.#energyJ>0;
  out.time=this.#time;out.enabled=this.#enabled;out.operational=operational;out.capacityWh=c.capacityWh;out.remainingWh=this.#energyJ/3600;out.fraction=out.remainingWh/c.capacityWh;
  out.status=this.#energyJ===0?'depleted':!this.#enabled?'off':out.fraction<=.2?'reserve':'online';out.voltageV=operational?c.voltageV:0;out.loadW=operational?c.loadW:0;out.currentA=operational?c.loadW/c.voltageV:0;out.batteryDrawW=out.loadW/c.efficiency;out.conversionLossW=out.batteryDrawW-out.loadW;
  out.remainingS=operational?this.#energyJ*c.efficiency/c.loadW:null;out.initialWh=this.#initialJ/3600;out.deliveredWh=this.#deliveredJ/3600;out.conversionLossWh=this.#lossJ/3600;out.depletedAt=this.#depletedAt;return out;
 }
}
