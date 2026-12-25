import {PilotTelemetry} from '../shuttle/PilotTelemetry.js';

/** Read actual actor/vehicle ownership independently of the observer camera.
 * Unknown environmental/consumable values stay unknown; no nominal instruments.
 * This is a monitor, never a new physics or control owner. Caller retains out.
 */
export class ContextTelemetry{
 constructor(){this.owner=null;this.pilot=null;this.ship={};this.cabin={};this.power={};}
 sample(ctx,out){
  const a=ctx.app,p=ctx.player,s=p?.state||{},c=a?.pilotContext;
  const seated=!!(c?.active&&c.crew?.app===a&&c.crew.context===c&&c.crew.app.player===p);
  const actorMode=s.mode==='observer'?p?._modeBeforeObserver:s.mode;
  const host=seated?'ship':s.inside?'station':actorMode==='eva'?'space':p?'unknown':'none';
  out.actorHost=host;out.actorLocation=seated?'Кабина корабля · кресло':host==='station'?(s.compartment||p.iva?.zone?.name||'На станции'):host==='space'?'Вне станции':host==='none'?'Персонаж недоступен':'Место не определено';
  out.actorFrame=seated?'корабль':p?.iva?.frame==='ring'&&host==='station'?'кольцо':host==='station'?'станция':host==='space'?'свободный полёт':'—';
  out.actorSpeedMps=Number.isFinite(s.speedRelative)?s.speedRelative:NaN;
  // The seated anchor still stores station-frame velocity. In the ring,
  // unsupported free flight also uses the station, not rotating deck speed.
  out.actorSpeedReference=seated?'станции':s.frame==='gondola'&&ctx.observatory?.seated?.active?'гондолы':s.speedReference==='ring'?'кольца':s.speedReference==='station'?'станции':'—';
  out.actorGravityG=Number.isFinite(s.gravity)?s.gravity:NaN;
  out.actorSuited=!!s.suited;out.actorOxygenPercent=s.suited&&Number.isFinite(s.o2)&&s.o2>=0&&s.o2<=1?s.o2*100:NaN;
  out.actorPowerPercent=s.suited&&Number.isFinite(s.power)&&s.power>=0&&s.power<=1?s.power*100:NaN;
  out.actorPropellantPercent=s.suited&&Number.isFinite(s.propellant)&&s.propellant>=0&&s.propellant<=1?s.propellant*100:NaN;
  out.actorTetherDetached=host==='space'&&s.tetherAttached===false&&!s.tetherStowed;out.actorTetherTaut=host==='space'&&s.tetherAttached===true&&!!s.tetherTaut;
  out.actorOnRails=!!s.onRails;
  out.stationAltitudeKm=Number.isFinite(ctx.orbit?.altitudeKm)?ctx.orbit.altitudeKm:NaN;
  out.stationSpeedKms=Number.isFinite(ctx.orbit?.speedKms)?ctx.orbit.speedKms:NaN;
  out.stationTime=Number.isFinite(ctx.orbit?.simTime)?ctx.orbit.simTime:NaN;
  out.camera=ctx.mode==='free'?'Свободная камера':ctx.mode==='observer'?'Обзорная камера':ctx.mode==='pilot'?(c?.cameraMode==='external'?'Внешний вид корабля':'Кабина пилота'):'От первого лица';
  out.environmentKnown=false;out.pressureKpa=NaN;out.stationEnvironmentExpected=false;
  const environment=host==='station'&&p?.iva?.zone?.id==='service'?ctx.station?.interior?.vectorSystems?.model:null;
  out.stationEnvironmentExpected=!!environment;
  if(environment?.busLive&&Number.isFinite(environment.pressureKpa)){out.environmentKnown=true;out.pressureKpa=environment.pressureKpa;}
  // Cabin gas belongs to the actual seated actor, not the observer camera or
  // station card. Retain the service-room field's existing meaning separately.
  out.cabinEnvironmentKnown=false;out.cabinPressureKpa=out.cabinOxygenPercent=out.cabinCo2Ppm=NaN;
  if(seated&&c.driver?.atmosphere?.owned){const gas=c.driver.atmosphere.writeState(this.cabin);if(gas.time===c.flight.vehicle.time&&Number.isFinite(ctx.time?.sim)&&Math.abs(gas.time-ctx.time.sim)<=1e-8){out.cabinEnvironmentKnown=true;out.cabinPressureKpa=gas.pressurePa/1000;out.cabinOxygenPercent=gas.oxygenPercent;out.cabinCo2Ppm=gas.co2Ppm;}}
  if(c!==this.owner||c?.active&&(!this.pilot||this.pilot.flight!==c.flight)){this.owner=c;this.pilot=null;if(c?.active&&c.flight)this.pilot=new PilotTelemetry(c.flight);}
  out.shipPresent=!!(c?.active&&this.pilot);out.shipValid=false;out.shipFault=c?.active?c.fault||'':'';
  out.shipPhase='';out.shipFuelKg=out.shipRangeM=out.shipClosingMps=out.shipTime=out.shipLever=NaN;
  out.shipPowerKnown=false;out.shipPowerStatus='';out.shipPowerPercent=NaN;
  if(out.shipPresent){
   const t=this.pilot.sample(this.ship);out.shipPhase=t.phase;
   if(t.valid&&Number.isFinite(ctx.time?.sim)&&Math.abs(t.time-ctx.time.sim)<=1e-8){out.shipValid=true;out.shipTime=t.time;out.shipFuelKg=t.fuelKg;out.shipRangeM=t.rangeM;out.shipClosingMps=t.closingMps;out.shipLever=c.driver.controls.throttle;}
   // This is the finite instrument supply, never total spacecraft energy.
   // A read from a different accepted time must not survive as a live gauge.
   const p=c.driver?.instrumentPower?.writeState(this.power);
   if(p&&p.time===c.flight.vehicle.time&&Number.isFinite(ctx.time?.sim)&&Math.abs(p.time-ctx.time.sim)<=1e-8&&Number.isFinite(p.fraction)&&p.fraction>=0&&p.fraction<=1){out.shipPowerKnown=true;out.shipPowerStatus=p.status;out.shipPowerPercent=p.fraction*100;}
  }
  return out;
 }
}
