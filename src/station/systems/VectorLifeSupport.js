import {checkpointRange,checkpointCounter,checkpointFixed,checkpointBooleans,checkpointActuator,checkpointNear} from './ProcessCheckpointDomain.js';
import {BoundedActuator} from '../../observatory/BoundedActuator.js';

const INITIAL_BATTERY_J=10e6;
const R=8.314462618, O2=.032, CO2=.044, N2=.028, H2O=.018;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
/** Authored finite ECLSS circuit for VECTOR. One well-mixed 250 m3 cabin control volume;
 * neighbouring-room advection, full crew metabolism, chemistry and radiative heat rejection are not CFD.
 * SI: kg, J, W, s, m3, K. The electrical/thermal interfaces are explicitly allocated station buses.
 * The model never substitutes random indicator animation for a state measurement. */
export class VectorLifeSupport {
 constructor(water){
  this.water=water;this.timeS=0;this.volumeM3=250;this.temperatureC=22;this.coolantC=20;
  const moles=101300*this.volumeM3/(R*295.15),vapour=1160*this.volumeM3/(R*295.15),dry=moles-vapour;
  this.oxygenKg=dry*.212*O2;this.co2Kg=dry*.003*CO2;this.nitrogenKg=dry*.785*N2;this.vapourKg=vapour*H2O;
  this.gasVesselM3=Math.PI*.19*.19*.84+4/3*Math.PI*.19**3;
  this.oxygenStoreKg=.8;this.oxygenCapacityKg=2;this.hydrogenKg=0;this.hydrogenCapacityKg=.1;
  this.bedLoadKg=[0,0];this.bedCapacityKg=2;this.activeBed=0;this.bedValve=new BoundedActuator(0,0,1,.35,.6);this.usedSorbentCo2Kg=0;this.sorbentStock=2;
  this.crewCarbonKg=.5;this.crewWaterKg=30;this.reserveWaterKg=40;
  this.master=true;this.batteryConnected=true;this.fanCommand=true;this.scrubCommand=true;this.oxygenCommand=false;this.coolCommand=true;this.refillCommand=false;
  this.fan=new BoundedActuator(1,0,1,.3,.5);this.coolPump=new BoundedActuator(1,0,1,.4,.6);
  this.batteryCapacityJ=12e6;this.batteryJ=INITIAL_BATTERY_J;this.busLive=true;this.busVoltage=120;this.solarW=0;this.loadW=0;this.coolingW=0;this.oxygenRate=0;this.co2Rate=0;this.condensateRate=0;
  this.fanRunS=0;this.coolingRunS=0;this.electrolyserRunS=0;this.oxygenProducedKg=0;this.co2CapturedKg=0;this.condensateKg=0;this.transferredWaterKg=0;
  this.generatedJ=0;this.loadJ=0;this.curtailedJ=0;this.electricalLossJ=0;this.chemicalEnergyJ=0;this.exportedHeatJ=0;this.reason='';
  this.consumers=[];this.externalLoadW=0;this.externalEnergyJ=0;
  this.assumptions=Object.freeze({volumeM3:250,allocatedSolarW:6000,upsCapacityJ:12e6,maximumChargeW:1000,
    cabinHeatCapacityJPerK:1.2e6,coolantHeatCapacityJPerK:120000,thermalBusC:10,thermalConductanceWPerK:100,
    nominalWaterElectrolysisKgPerS:.00004,electrolysisJPerKgOxygen:25e6,chemicalJPerKgWater:13.2e6,
    crewOxygenKgPerS:9.8e-6,crewVapourKgPerS:12e-6,
    note:'Fictional integrated service circuit. Finite mass/energy, authored allocations; no certified hardware or potability/medical prediction.'});
 }
 /** Current finite station bus/process domain, not full reachability or cabin CFD. */
 validateCheckpoint(state){
  const fail=()=>{throw Error('Недопустимые запасы или параметры систем ВЕКТОРА');},a=this.assumptions;
  if(!state||typeof state!=='object'||Array.isArray(state))fail();
  checkpointFixed(state,this,['volumeM3','gasVesselM3','oxygenCapacityKg','hydrogenCapacityKg','bedCapacityKg','batteryCapacityJ'],fail);
  checkpointBooleans(state,['master','batteryConnected','fanCommand','scrubCommand','oxygenCommand','coolCommand','refillCommand','busLive'],fail);
  for(const key of ['timeS','oxygenKg','co2Kg','nitrogenKg','vapourKg','oxygenStoreKg','hydrogenKg','usedSorbentCo2Kg','crewCarbonKg','crewWaterKg','reserveWaterKg','batteryJ','solarW','loadW','coolingW','oxygenRate','co2Rate','condensateRate','fanRunS','coolingRunS','electrolyserRunS','oxygenProducedKg','co2CapturedKg','condensateKg','transferredWaterKg','generatedJ','loadJ','curtailedJ','electricalLossJ','chemicalEnergyJ','exportedHeatJ','externalLoadW','externalEnergyJ'])checkpointRange(state[key],0,Infinity,fail);
  checkpointCounter(state.sorbentStock,fail);if(!Number.isInteger(state.activeBed)||state.activeBed<0||state.activeBed>1)fail();
  if(!Array.isArray(state.bedLoadKg)||state.bedLoadKg.length!==2)fail();for(const mass of state.bedLoadKg)checkpointRange(mass,0,this.bedCapacityKg+1e-9,fail);
  if(state.oxygenStoreKg>this.oxygenCapacityKg+1e-9||state.hydrogenKg>this.hydrogenCapacityKg+1e-9||state.batteryJ>this.batteryCapacityJ+1e-6||state.solarW>a.allocatedSolarW+1e-8)fail();
  if(state.busVoltage!==(state.busLive?120:0))fail();
  for(const key of ['bedValve','fan','coolPump'])checkpointActuator(state[key],this[key],fail);
  for(const key of ['temperatureC','coolantC'])if(!Number.isFinite(state[key])||state[key]<=-273.15)fail();
  const moles=state.oxygenKg/O2+state.co2Kg/CO2+state.nitrogenKg/N2+state.vapourKg/H2O,saturation=610.94*Math.exp(17.625*state.temperatureC/(243.04+state.temperatureC));
  if(!(moles>0&&Number.isFinite(moles)&&saturation>0&&Number.isFinite(saturation))||!Number.isFinite(moles*R*(state.temperatureC+273.15)/state.volumeM3)||!Number.isFinite(state.vapourKg/H2O*R*(state.temperatureC+273.15)/state.volumeM3/saturation))fail();
  const tolerance=1e-7*Math.max(1,state.timeS);for(const key of ['fanRunS','coolingRunS','electrolyserRunS'])if(state[key]>state.timeS+tolerance)fail();
  checkpointNear(state.co2CapturedKg,state.usedSorbentCo2Kg+state.bedLoadKg[0]+state.bedLoadKg[1],fail);
  checkpointNear(state.batteryJ-INITIAL_BATTERY_J,state.generatedJ-state.loadJ-state.curtailedJ-state.electricalLossJ,fail);
  if(state.generatedJ>a.allocatedSolarW*state.timeS+1e-7+1e-8*Math.max(1,state.generatedJ))fail();
 }
 get oxygenStoreKpa(){return this.oxygenStoreKg/O2*R*(this.temperatureC+273.15)/this.gasVesselM3/1000;}
 get hydrogenStoreKpa(){return this.hydrogenKg/.002*R*(this.temperatureC+273.15)/this.gasVesselM3/1000;}
 get gasMoles(){return this.oxygenKg/O2+this.co2Kg/CO2+this.nitrogenKg/N2+this.vapourKg/H2O;}
 get pressureKpa(){return this.gasMoles*R*(this.temperatureC+273.15)/this.volumeM3/1000;}
 get oxygenPercent(){return 100*(this.oxygenKg/O2)/this.gasMoles;}
 get co2MmHg(){return this.co2Kg/CO2*R*(this.temperatureC+273.15)/this.volumeM3/133.322;}
 get humidityPercent(){const sat=610.94*Math.exp(17.625*this.temperatureC/(243.04+this.temperatureC));return this.vapourKg/H2O*R*(this.temperatureC+273.15)/this.volumeM3/sat*100;}
 get totalTrackedMassKg(){let mass=this.water.totalWaterKg+this.reserveWaterKg+this.oxygenKg+this.co2Kg+this.nitrogenKg+this.vapourKg+this.oxygenStoreKg+this.hydrogenKg+this.bedLoadKg[0]+this.bedLoadKg[1]+this.usedSorbentCo2Kg+this.crewCarbonKg+this.crewWaterKg;for(let i=0;i<this.consumers.length;i++)mass+=this.consumers[i].model.trackedMassKg||0;return mass;}
 /** Register once at scene load. Consumers are advanced by this bus, never a second room loop.
  * Their stored/room heat remains in their own ledger; electrical work is counted exactly once. */
 connectConsumer(id,model,{water=false}={}){
  if(this.consumers.some(c=>c.id===id))throw new Error(`Duplicate VECTOR consumer ${id}`);
  if(typeof model.update!=='function'||!Number.isFinite(model.requestedWatts))throw new TypeError('Consumer requires update and requestedWatts');
  const record={id,model,water,environment:{supplyPower:this.busLive}};this.consumers.push(record);if(water)model.supplyConnected=true;
  return ()=>{const index=this.consumers.indexOf(record);if(index>=0)this.consumers.splice(index,1);if(water){model.supplyConnected=false;model.refillCommand=false;}};
 }
 command(action){
  this.reason='';
  switch(action){
   case 'master':this.master=!this.master;return true;
   case 'battery':this.batteryConnected=!this.batteryConnected;return true;
   case 'fan':this.fanCommand=!this.fanCommand;return true;
   case 'scrubber':this.scrubCommand=!this.scrubCommand;return true;
   case 'cooling':this.coolCommand=!this.coolCommand;return true;
   case 'oxygen':this.oxygenCommand=!this.oxygenCommand;return true;
   case 'refill':if(this.reserveWaterKg<=0){this.reason='no-water-reserve';return false;}this.refillCommand=!this.refillCommand;return true;
   case 'sorbent':case 'sorbent-a':case 'sorbent-b': {
    const bed=action==='sorbent-a'?0:action==='sorbent-b'?1:this.activeBed;
    if(this.fan.position>.001||this.scrubCommand){this.reason='isolate-air-before-service';return false;}
    if(this.sorbentStock<=0){this.reason='no-sorbent';return false;}
    this.sorbentStock--;this.usedSorbentCo2Kg+=this.bedLoadKg[bed];this.bedLoadKg[bed]=0;return true;}
   case 'bed':this.bedValve.command(this.bedValve.target>.5?0:1);return true;
   case 'bed-a':this.bedValve.command(0);return true;
   case 'bed-b':this.bedValve.command(1);return true;
   default:throw new Error(`Unknown VECTOR command ${action}`);
  }
 }
 update(dt,{sunVisible=1,crewPresent=false}={}){
  if(!Number.isFinite(dt)||dt<0)throw new RangeError('VECTOR requires finite non-negative time');
  const n=Math.ceil(dt*60);if(!n)return;const h=dt/n;
  for(let i=0;i<n;i++)this._step(h,clamp(sunVisible,0,1),crewPresent);
 }
 _step(h,sun,crew){
  this.timeS+=h;this.bedValve.step(h);if(this.bedValve.position<.05)this.activeBed=0;else if(this.bedValve.position>.95)this.activeBed=1;const a=this.assumptions,w=this.water;
  const canGenerate=this.oxygenCommand&&w.productKg>0&&this.oxygenStoreKg<this.oxygenCapacityKg&&this.hydrogenKg<this.hydrogenCapacityKg&&this.coolPump.position>.2&&this.coolantC<45;
  const oxygenWanted=canGenerate?a.nominalWaterElectrolysisKgPerS*8/9*a.electrolysisJPerKgOxygen:0;
  let externalDemand=0;for(let i=0;i<this.consumers.length;i++)externalDemand+=Math.max(0,this.consumers[i].model.requestedWatts);
  const demand=18+100*Math.max(this.fan.position,this.fanCommand?1:0)+(this.scrubCommand?45:0)+70*Math.max(this.coolPump.position,this.coolCommand?1:0)+oxygenWanted+(w.power?5+12*Math.max(w.pump.position,w.pumpCommand?1:0)+(w.heatCommand?110:0):0)+externalDemand;
  this.solarW=this.master?a.allocatedSolarW*sun:0;
  this.busLive=this.master&&(this.solarW>=demand||(this.batteryConnected&&this.batteryJ>Math.max(0,demand-this.solarW)*h/.95));this.busVoltage=this.busLive?120:0;
  this.fan.command(this.busLive&&this.fanCommand?1:0);this.fan.step(h);this.coolPump.command(this.busLive&&this.coolCommand?1:0);this.coolPump.step(h);
  const previousWaterEnergy=w.energyJ,previousWaterLoss=w.heatLossJ;w.supplyPower=this.busLive;w.update(h);
  const waterW=(w.energyJ-previousWaterEnergy)/h;
  this.externalLoadW=0;
  for(let i=0;i<this.consumers.length;i++){
   const record=this.consumers[i],consumer=record.model;record.environment.supplyPower=this.busLive;
   if(record.water&&consumer.refillCommand&&this.busLive){
    // The present WPA has no product-tank temperature state. The regulated 20 C bus is an
    // authored boundary; transferred enthalpy is explicit in the receiving appliance ledger.
    const mass=consumer.receiveWater(Math.min(w.productKg,.025*h),20);w.productKg-=mass;
    if(w.productKg<=1e-9||consumer.reserveKg>=consumer.reserveCapacityKg-1e-9)consumer.refillCommand=false;
   }
   const energy=consumer.energyJ;consumer.update(h,record.environment);this.externalLoadW+=(consumer.energyJ-energy)/h;
  }
  this.externalEnergyJ+=this.externalLoadW*h;
  this.oxygenRate=0;
  if(this.busLive&&canGenerate){
   const mass=Math.min(a.nominalWaterElectrolysisKgPerS*h,w.productKg,(this.oxygenCapacityKg-this.oxygenStoreKg)*9/8,(this.hydrogenCapacityKg-this.hydrogenKg)*9);
   w.productKg-=mass;this.oxygenStoreKg+=mass*8/9;this.hydrogenKg+=mass/9;this.oxygenRate=mass*8/9/h;this.oxygenProducedKg+=mass*8/9;this.electrolyserRunS+=h;this.chemicalEnergyJ+=mass*a.chemicalJPerKgWater;
  }
  // Passive pressure regulator supplies O2 from a finite reservoir, never from an infinite source.
  const wantedO2=21000*this.volumeM3/(R*(this.temperatureC+273.15))*O2;
  const minimumStoredKg=(this.pressureKpa+10)*1000*this.gasVesselM3/(R*(this.temperatureC+273.15))*O2;
  const supplied=Math.min(Math.max(0,this.oxygenStoreKg-minimumStoredKg),Math.max(0,wantedO2-this.oxygenKg),.00008*h);this.oxygenStoreKg-=supplied;this.oxygenKg+=supplied;
  if(crew){
   const oxygen=Math.min(this.oxygenKg,a.crewOxygenKgPerS*h,this.crewCarbonKg*32/12),carbon=oxygen*12/32;
   this.oxygenKg-=oxygen;this.crewCarbonKg-=carbon;this.co2Kg+=oxygen+carbon;
   const moisture=Math.min(this.crewWaterKg,a.crewVapourKgPerS*h);this.crewWaterKg-=moisture;this.vapourKg+=moisture;
  }
  this.co2Rate=0;
  if(this.busLive&&this.scrubCommand&&this.fan.position>.05){
   if(this.bedLoadKg[this.activeBed]>=this.bedCapacityKg&&this.bedLoadKg[1-this.activeBed]<this.bedCapacityKg)this.bedValve.command(1-this.activeBed);
   const selected=this.bedValve.position<.05||this.bedValve.position>.95;
   const capture=Math.min(this.co2Kg,Math.max(0,this.bedCapacityKg-this.bedLoadKg[this.activeBed]),.000045*this.fan.position*h*(selected?1:0));
   this.co2Kg-=capture;this.bedLoadKg[this.activeBed]+=capture;this.co2Rate=capture/h;this.co2CapturedKg+=capture;
  }
  this.condensateRate=0;
  if(this.busLive&&this.fan.position>.05&&this.coolPump.position>.2&&this.coolantC<30){
   const capture=Math.min(this.vapourKg,Math.max(0,24-w.feedKg),.00004*Math.max(0,(this.humidityPercent-40)/30)*this.fan.position*h);
   this.vapourKg-=capture;w.feedKg+=capture;this.condensateRate=capture/h;this.condensateKg+=capture;
  }
  if(this.refillCommand&&this.busLive){const mass=Math.min(this.reserveWaterKg,Math.max(0,24-w.feedKg),.025*h);this.reserveWaterKg-=mass;w.feedKg+=mass;this.transferredWaterKg+=mass;if(this.reserveWaterKg<1e-9||w.feedKg>=24-1e-9)this.refillCommand=false;}
  if(this.busLive&&this.fan.position>.01)this.fanRunS+=h;if(this.busLive&&this.coolPump.position>.01)this.coolingRunS+=h;
  const electricOxygenW=this.oxygenRate*a.electrolysisJPerKgOxygen;
  this.loadW=(this.busLive?18+100*this.fan.position+70*this.coolPump.position+(this.scrubCommand?45:0)+electricOxygenW+waterW:waterW)+this.externalLoadW;
  this.generatedJ+=this.solarW*h;this.loadJ+=this.loadW*h;
  const surplus=this.solarW-this.loadW;
  let loss=0;
  if(surplus>=0){const charge=this.batteryConnected?Math.min(surplus,a.maximumChargeW,(this.batteryCapacityJ-this.batteryJ)/(.92*h)):0;this.batteryJ+=charge*.92*h;loss=charge*.08;this.curtailedJ+=(surplus-charge)*h;}
  else {const drain=-surplus/.95;this.batteryJ=Math.max(0,this.batteryJ-drain*h);loss=drain+surplus;}
  this.electricalLossJ+=loss*h;
  const cabinToCoolant=(this.temperatureC-this.coolantC)*50*this.fan.position*this.coolPump.position;
  const latentW=this.condensateRate*2.4e6,waterLossW=(w.heatLossJ-previousWaterLoss)/h;
  const chemicalW=this.oxygenRate*9/8*a.chemicalJPerKgWater;
  const equipmentW=this.loadW-waterW-this.externalLoadW+waterLossW+loss-chemicalW;
  this.temperatureC+=((crew?90:0)+equipmentW*.3-cabinToCoolant)*h/a.cabinHeatCapacityJPerK;
  this.coolingW=Math.max(0,(this.coolantC-a.thermalBusC)*a.thermalConductanceWPerK*this.coolPump.position);
  this.coolantC+=(equipmentW*.7+cabinToCoolant+latentW-this.coolingW)*h/a.coolantHeatCapacityJPerK;
  this.exportedHeatJ+=this.coolingW*h;
 }
}
