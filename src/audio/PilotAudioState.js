const clamp01=v=>Math.min(1,Math.max(0,v));

/** Read-only audio mix from accepted spacecraft state, never from key intent.
 * Gains/pressure fade are authored presentation choices, not measured acoustic
 * transfer or a ventilation/structural-vibration simulation. The isolated
 * instrument supply cannot be mistaken for the propulsion or life-support bus.
 */
export class PilotAudioState{
 constructor(){
  this.power={};this.gas={};
  this.state={active:false,valid:false,reason:'inactive',time:null,phase:null,listener:'none',paused:false,pressurePa:null,powerW:0,mainForceN:0,rcsForceN:0,latchPosition:null,latchVelocity:0,avionics:0,main:0,rcs:0,latch:0};
 }
 read(ctx){
  const out=this.state,c=ctx.app?.pilotContext,f=c?.flight,v=f?.vehicle,d=c?.driver;
  out.active=ctx.mode==='pilot';out.valid=false;out.reason='inactive';out.time=null;out.phase=null;out.listener='none';out.paused=!!ctx.time?.paused;
  out.pressurePa=out.latchPosition=null;out.powerW=out.mainForceN=out.rcsForceN=out.latchVelocity=out.avionics=out.main=out.rcs=out.latch=0;
  if(!out.active)return out;
  out.reason='unavailable-owner';
  if(!c?.active||c.fault||!c.crew?.safe||!d?.active||d.flight!==f||d.clock!==ctx.time||!v?.initialized||!d.atmosphere?.isOwnedBy(d)||!d.instrumentPower?.owned)return out;
  out.reason='unsettled-time';
  if(!Number.isFinite(v.time)||!Number.isFinite(f.time)||!Number.isFinite(ctx.time.sim)||Math.abs(v.time-f.time)>1e-8||Math.abs(v.time-ctx.time.sim)>1e-8||ctx.time.liveAdvancePending)return out;
  try{
   // Clear the fields used below before invoking providers, so a partial write
   // cannot reuse last frame's power or atmosphere values.
   const p=this.power,g=this.gas;p.time=p.loadW=p.voltageV=NaN;p.operational=null;g.time=g.pressurePa=NaN;
   d.instrumentPower.writeState(p);d.atmosphere.writeState(g);
   out.reason='unavailable-environment';
   if(p.time!==v.time||g.time!==v.time||!Number.isFinite(g.pressurePa)||g.pressurePa<0||g.pressurePa>2e5||typeof p.operational!=='boolean'||!Number.isFinite(p.loadW)||p.loadW<0||!Number.isFinite(p.voltageV)||p.voltageV<0||!Number.isFinite(d.instrumentPower.config.loadW)||d.instrumentPower.config.loadW<=0)return out;
   out.reason='unavailable-thrust';
   const mainMax=v.mainThrustN,rcsMax=v.rcs?.count*v.rcs?.jetThrustN;
   if(!Number.isFinite(mainMax)||mainMax<0||!Number.isFinite(rcsMax)||rcsMax<=0||!Number.isFinite(v.mainForceN)||v.mainForceN<0||v.mainForceN>mainMax+1e-6||!Number.isFinite(v.rcs.totalThrustN)||v.rcs.totalThrustN<0||v.rcs.totalThrustN>rcsMax+1e-6)return out;
   out.reason='unavailable-latch';const l=f.latch;
   if(!l||!Number.isFinite(l.position)||l.position<0||l.position>1||!Number.isFinite(l.velocity)||!Number.isFinite(l.maxSpeed)||l.maxSpeed<=0||Math.abs(l.velocity)>l.maxSpeed+1e-8)return out;
   out.reason='unavailable-view';
   if(c.cameraMode!=='cockpit'&&c.cameraMode!=='external')return out;
   out.valid=true;out.reason='';out.time=v.time;out.phase=f.phase;out.listener=c.cameraMode;out.pressurePa=g.pressurePa;out.powerW=p.loadW;out.mainForceN=v.mainForceN;out.rcsForceN=v.rcs.totalThrustN;out.latchPosition=l.position;out.latchVelocity=l.velocity;
   // External-camera silence is a presentation policy, not a crew transfer or
   // an airborne engine sound travelling through vacuum. Pauses fade all ship
   // beds; underlying accepted forces remain visible in the read-only sample.
   if(out.paused||out.listener!=='cockpit')return out;
   const air=clamp01(g.pressurePa/101325);
   out.avionics=p.operational?clamp01(p.loadW/d.instrumentPower.config.loadW)*air:0;
   // Existing bounded servo velocity, not its requested target. The prototype
   // does not yet solve drive energy or the station reaction.
   out.latch=Math.sqrt(clamp01(Math.abs(l.velocity)/l.maxSpeed))*air;
   if(f.phase==='free'){
    out.main=mainMax?Math.sqrt(clamp01(v.mainForceN/mainMax))*air:0;
    // The physical bank currently uses continuous valves; no invented PWM
    // pulse schedule is imposed by the sound generator.
    out.rcs=Math.sqrt(clamp01(v.rcs.totalThrustN/rcsMax))*air;
   }
  }catch{out.valid=false;out.reason='provider-error';out.avionics=out.main=out.rcs=out.latch=0;}
  return out;
 }
}
