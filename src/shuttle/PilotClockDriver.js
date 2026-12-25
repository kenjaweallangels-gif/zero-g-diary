import {PilotControls} from './PilotControls.js';
import {PilotInstrumentPower} from './PilotInstrumentPower.js';
import {PilotCabinAtmosphere} from './PilotCabinAtmosphere.js';
import {PilotPressureLink} from './PilotPressureLink.js';

/** Own the real SimClock for the lifetime of this live craft. App integration must
 * call step after clock.advance and before selecting the render frame. A free
 * craft cannot be abandoned by disposing this driver; return/capture or a real
 * propagation handoff is required. No seek/warp/off-rails handoff is invented. */
export class PilotClockDriver {
  constructor({clock,flight,instrumentPower=null,atmosphere=null,pressureLink=null}={}){
    if(!clock?.lockLiveDynamics||!flight?.vehicle||!Number.isFinite(flight.time)||Math.abs(clock.sim-flight.time)>1e-8)throw new RangeError('Clock and physical flight must start at the same time');
    if(instrumentPower!==null&&(!(instrumentPower instanceof PilotInstrumentPower)||instrumentPower.owned||instrumentPower.time!==flight.vehicle.time))throw new Error('Instrument power must be fresh and aligned');
    if(atmosphere!==null&&(!(atmosphere instanceof PilotCabinAtmosphere)||atmosphere.owned||atmosphere.time!==flight.vehicle.time))throw new Error('Atmosphere must be fresh and aligned');
    if(pressureLink!==null&&(!(pressureLink instanceof PilotPressureLink)||pressureLink.cabin!==atmosphere||pressureLink.owned||pressureLink.time!==flight.vehicle.time||pressureLink.vestibule&&(pressureLink.vestibule.owned||pressureLink.vestibule.time!==flight.vehicle.time)))throw new Error('Pressure link must be fresh and aligned');
    if(pressureLink?.vestibuleInventory&&(pressureLink.vestibuleInventory.flight!==flight||pressureLink.vestibuleInventory.owned||pressureLink.vestibuleInventory.time!==flight.vehicle.time))throw new Error('Vestibule lifecycle must belong to this flight');
    this.clock=clock;this.flight=flight;this.controls=new PilotControls(flight);this.instrumentPower=instrumentPower;this.atmosphere=atmosphere;this.pressureLink=pressureLink;this.active=true;clock.lockLiveDynamics(this,true);instrumentPower?.claim(this,flight.vehicle.time);atmosphere?.claim(this,flight.vehicle.time);pressureLink?.claim(this,flight.vehicle.time);
  }
  step(input){
    if(!this.active)throw new Error('Pilot clock driver is detached');
    try{
      let dt=this.clock.sim-this.flight.time;if(Math.abs(dt)<1e-8)dt=0;
      if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Live flight clock diverged; no elapsed time was silently clipped');
      this.instrumentPower?.advanceTo(this,this.flight.vehicle.time);
      this.atmosphere?.advanceTo(this,this.flight.vehicle.time);this.pressureLink?.advanceTo(this,this.flight.vehicle.time);
      this.controls.update(0,input,true);let left=dt;
      while(left>0){
        const h=Math.min(left,1/120);
        // Repeated subtraction can leave a positive residue below the current
        // coordinate-time ULP. It has no distinct physical endpoint. Settlement
        // keeps the original clock target and records the existing roundoff;
        // every representable substep still uses the normal controls/trial gate.
        if(!(this.flight.time+h>this.flight.time))break;
        this.controls.update(h,input,false);
        // A refused trial may follow accepted substeps. Charge only the actual
        // vehicle endpoint, including on failure; never the pending clock target.
        try{this.flight.step(h);}finally{this.instrumentPower?.advanceTo(this,this.flight.vehicle.time);this.atmosphere?.advanceTo(this,this.flight.vehicle.time);this.pressureLink?.advanceTo(this,this.flight.vehicle.time);}left-=h;
      }
      this.controls.update(0,input,false);
      if(this.clock.liveAdvancePending&&!this.clock.settleLiveAdvance(this,this.flight.time))throw new Error('Live flight could not settle its clock target');
      return dt;
    }catch(error){this.abortAdvance(String(error?.message||error));throw error;}
  }
  /** Also used for crew/port failures before step() is entered. Ownership stays
   * with this craft; only a pending current-frame target can be withdrawn. */
  abortAdvance(reason){
    this.controls.clear();this.clock.setPaused(true);
    return !this.clock.liveAdvancePending||this.clock.settleLiveAdvance(this,this.flight.time,true,reason);
  }
  dispose(){
    if(!this.active)return;
    if(this.flight.phase!=='docked')throw new Error('A moving/free craft requires capture or a real propagation handoff before releasing its clock');
    this.controls.clear();if(!this.clock.unlockLiveDynamics(this))throw new Error('Pilot clock ownership was lost');this.instrumentPower?.release(this);this.pressureLink?.release(this);this.atmosphere?.release(this);this.active=false;
  }
}
