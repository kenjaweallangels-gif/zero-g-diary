import {checkpointRange,checkpointCounter,checkpointFixed,checkpointBooleans,checkpointActuator,checkpointNear} from './ProcessCheckpointDomain.js';
import {BoundedActuator} from '../../observatory/BoundedActuator.js';

/** Fictional local water-recovery skid, inspired by the WRS process topology, not ISS hardware data.
 * Water mass in kg, pressure in kPa, power in W, energy in J, temperature in degC, time in s.
 * The VECTOR adapter connects actual condensate/reserve inputs and electrolysis product withdrawal.
 * Thermal/quality proxies are explicitly uncalibrated; there is no biological/potability claim. */
export class WaterProcessor {
  constructor() {
    this.feedKg=24;this.loopKg=.5;this.productKg=8;this.rejectKg=0;
    this.productCapacityKg=40;this.rejectCapacityKg=12;this.filterStock=2;this.usedFilters=0;
    this.filterLoadKg=0;this.filterCapacityKg=50;
    this.feedValve=new BoundedActuator(1,0,1,.5,1);
    this.pump=new BoundedActuator(0,0,1,.4,.8);
    this.drawer=new BoundedActuator(0,0,.35,.06,.12);
    this.drawerObstructed=false;this.supplyPower=true;
    this.power=true;this.pumpCommand=false;this.heatCommand=false;this.drainCommand=false;
    this.pressureKpa=0;this.temperatureC=22;this.flowKgPerS=0;
    this.powerWatts=0;this.energyJ=0;this.processedKg=0;this.pumpRunS=0;this.heaterRunS=0;this.heatLossJ=0;this.timeS=0;this.reason='';
    this.assumptions=Object.freeze({nominalFlowKgPerS:.0006,nominalPressureKpa:180,
      waterRecoveryFraction:.94,thermalCapacityJPerK:6000,heatLossWPerK:1.1,
      heaterWatts:110,minimumTreatmentC:70,ambientC:22,filterCapacityKg:50,
      note:'Author estimates for a service-module prototype. Flow quality is a thermal/filter interlock, not measured water chemistry.'});
  }
  /** Current station process domain, before any checkpoint writes. No clamping. */
  validateCheckpoint(state){
    const fail=()=>{throw Error('Недопустимые запасы или параметры водоочистки');},a=this.assumptions;
    if(!state||typeof state!=='object'||Array.isArray(state))fail();
    checkpointFixed(state,this,['productCapacityKg','rejectCapacityKg','filterCapacityKg'],fail);
    checkpointBooleans(state,['drawerObstructed','supplyPower','power','pumpCommand','heatCommand','drainCommand'],fail);
    for(const key of ['feedKg','loopKg','productKg','rejectKg','filterLoadKg','pressureKpa','flowKgPerS','powerWatts','energyJ','processedKg','pumpRunS','heaterRunS','timeS'])checkpointRange(state[key],0,Infinity,fail);
    for(const key of ['filterStock','usedFilters'])checkpointCounter(state[key],fail);
    for(const[key,max]of [['feedKg',24],['loopKg',.5],['productKg',this.productCapacityKg],['rejectKg',this.rejectCapacityKg],['filterLoadKg',this.filterCapacityKg],['pressureKpa',a.nominalPressureKpa],['flowKgPerS',a.nominalFlowKgPerS],['powerWatts',5+12+a.heaterWatts]])if(state[key]>max+1e-9)fail();
    if(!Number.isFinite(state.temperatureC)||state.temperatureC<=-273.15||!Number.isFinite(state.heatLossJ))fail();
    for(const key of ['feedValve','pump','drawer'])checkpointActuator(state[key],this[key],fail);
    const elapsedTolerance=1e-7*Math.max(1,state.timeS);
    if(state.pumpRunS>state.timeS+elapsedTolerance||state.heaterRunS>state.timeS+elapsedTolerance||state.filterLoadKg>state.processedKg+1e-8)fail();
    const heaterEnergy=a.heaterWatts*state.heaterRunS,thermalChange=a.thermalCapacityJPerK*(state.temperatureC-a.ambientC);
    checkpointNear(state.heatLossJ,heaterEnergy-thermalChange,fail);
    if(state.energyJ+1e-7+1e-8*Math.max(1,state.energyJ)<heaterEnergy||state.energyJ>(5+12+a.heaterWatts)*state.timeS+1e-7+1e-8*Math.max(1,state.energyJ))fail();
  }
  get totalWaterKg(){return this.feedKg+this.loopKg+this.productKg+this.rejectKg;}
  get maintenanceSafe(){return !this.power&&this.feedValve.position===0&&this.pump.position===0&&this.pressureKpa<1&&this.loopKg<1e-9;}
  command(action) {
    this.reason='';
    switch(action){
      case 'power':
        if(!this.power&&this.drawer.position>1e-6){this.reason='close-service-drawer';return false;}
        this.power=!this.power;if(!this.power){this.pumpCommand=false;this.heatCommand=false;}return true;
      case 'feed':
        if(this.feedValve.target===0&&this.drawer.position>1e-6){this.reason='close-service-drawer';return false;}
        this.feedValve.command(this.feedValve.target>0?0:1);return true;
      case 'pump':
        if(!this.power||this.drawer.position>1e-6){this.reason='power-or-enclosure';return false;}
        this.pumpCommand=!this.pumpCommand;return true;
      case 'heater':
        if(!this.power||this.loopKg<.49){this.reason='wet-powered-loop-required';return false;}
        this.heatCommand=!this.heatCommand;return true;
      case 'drain':
        if(this.power){this.reason='isolate-power';return false;}
        if(this.feedValve.position!==0){this.reason='close-feed-valve';return false;}
        if(this.rejectKg>=this.rejectCapacityKg){this.reason='reject-tank-full';return false;}
        this.drainCommand=true;return true;
      case 'drawer':
        if(this.drawer.target>0){this.drawer.command(0);return true;}
        if(!this.maintenanceSafe){this.reason='isolate-bleed-drain';return false;}
        this.drawer.command(.35);return true;
      case 'filter':
        if(!this.maintenanceSafe||this.drawer.position<.35-1e-6){this.reason='open-isolated-drawer';return false;}
        if(this.filterStock<=0){this.reason='no-spare-filter';return false;}
        this.filterStock--;this.usedFilters++;this.filterLoadKg=0;return true;
      default:throw new Error(`Unknown water processor action: ${action}`);
    }
  }
  update(dt) {
    if(!Number.isFinite(dt)||dt<0)throw new RangeError('Water processor requires finite non-negative elapsed time');
    // Bounded deterministic mechanical steps; large elapsed times are integrated, never discarded.
    const steps=Math.ceil(dt/(1/60));if(!steps)return;
    const h=dt/steps;for(let i=0;i<steps;i++)this._step(h);
  }
  _step(h) {
    const a=this.assumptions;this.timeS+=h;
    this.feedValve.step(h);
    if(this.drawerObstructed)this.drawer.velocity=0;else this.drawer.step(h);
    const powered=this.power&&this.supplyPower;
    const available=powered&&this.drawer.position<1e-6&&this.feedValve.position>.01&&this.feedKg>0&&!this.drainCommand;
    this.pump.command(available&&this.pumpCommand?1:0);this.pump.step(h);
    const oldPressure=this.pressureKpa,wanted=a.nominalPressureKpa*this.pump.position*this.pump.position;
    // Compliant line with passive bleed-down; finite pressure remains after switching the motor off.
    this.pressureKpa=wanted+(oldPressure-wanted)*Math.exp(-h/(this.drainCommand?1:3));
    if(available&&this.pump.position>0&&this.loopKg<.5){
      const refill=Math.min(.5-this.loopKg,this.feedKg,.003*this.pump.position*h);this.loopKg+=refill;this.feedKg-=refill;
    }
    const heat=powered&&this.heatCommand&&this.loopKg>=.49&&this.temperatureC<75?a.heaterWatts:0;
    const conductance=a.heatLossWPerK,oldTemperature=this.temperatureC,equilibrium=a.ambientC+heat/conductance;
    this.temperatureC=equilibrium+(oldTemperature-equilibrium)*Math.exp(-conductance*h/a.thermalCapacityJPerK);
    this.heatLossJ+=heat*h-a.thermalCapacityJPerK*(this.temperatureC-oldTemperature);
    const treatment=available&&this.loopKg>=.49&&this.temperatureC>=a.minimumTreatmentC&&this.filterLoadKg<this.filterCapacityKg;
    this.flowKgPerS=0;
    if(treatment){
      const rate=a.nominalFlowKgPerS*this.pump.position*this.feedValve.position;
      const mass=Math.min(rate*h,this.feedKg,Math.max(0,this.filterCapacityKg-this.filterLoadKg),
        Math.max(0,(this.productCapacityKg-this.productKg)/a.waterRecoveryFraction),
        Math.max(0,(this.rejectCapacityKg-this.rejectKg)/(1-a.waterRecoveryFraction)));
      this.feedKg-=mass;this.productKg+=mass*a.waterRecoveryFraction;this.rejectKg+=mass*(1-a.waterRecoveryFraction);
      this.filterLoadKg+=mass;this.processedKg+=mass;this.flowKgPerS=mass/h;
    }
    if(this.drainCommand&&this.pressureKpa<1&&this.pump.position===0){
      const mass=Math.min(this.loopKg,Math.max(0,this.rejectCapacityKg-this.rejectKg),.025*h);
      this.loopKg-=mass;this.rejectKg+=mass;
      if(this.loopKg<1e-9){this.loopKg=0;this.drainCommand=false;this.heatCommand=false;}
    }
    if(powered&&this.pump.position>.01)this.pumpRunS+=h;if(heat>0)this.heaterRunS+=h;
    this.powerWatts=powered?5+12*this.pump.position+heat:0;this.energyJ+=this.powerWatts*h;
  }
}
