import {checkpointRange,checkpointCounter,checkpointFixed,checkpointBooleans,checkpointActuator,checkpointNear} from './ProcessCheckpointDomain.js';
import {validateCrewPackage,CREW_PACKAGE_PROFILE as PACKAGE} from './CrewPackageCheckpoint.js';
import { BoundedActuator } from '../../observatory/BoundedActuator.js';

const WATER_CP=4184,DRINK_BAG_C=PACKAGE.drink.dryHeatCapacityJPerK,MEAL_BAG_C=PACKAGE.meal.dryHeatCapacityJPerK,HOT_TANK_C=1800;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

/** Finite galley physics, stepped by the shared VECTOR consumer bus.
 * kg, degC, J, W, seconds. ISS PWD operation informs the package interface/hot-water class;
 * the 2 kg lumped vessel, 350 W heater and other sizes are authored future-station assumptions.
 * Lumped thermal capacities, adiabatic reserve bladder, no steam/microbial/nutrition model.
 * No command creates refill water or packages; supply coupling transfers actual upstream inventory. */
export class GalleyModel {
  constructor({reserveKg=18,hotKg=2,drinkPackages=12,mealPackages=24}={}) {
    if(!Number.isFinite(reserveKg)||reserveKg<0||!Number.isFinite(hotKg)||hotKg<0||hotKg>2
      ||!Number.isInteger(drinkPackages)||drinkPackages<0||!Number.isInteger(mealPackages)||mealPackages<0)throw new RangeError('Invalid finite galley inventory');
    this.ambientC=20;this.reserveCapacityKg=Math.max(18,reserveKg);this.reserveKg=reserveKg;this.reserveEnergyJ=reserveKg*WATER_CP*20;
    this.hotKg=hotKg;this.hotEnergyJ=(hotKg*WATER_CP+HOT_TANK_C)*82;
    this.hotCapacityKg=2;this.hotSetpointC=82;this.flowKgS=.5/60;
    this.heaterWatts=350;this.warmerWatts=80;this.warmerEfficiency=.8;
    this.power=true;this.supplyPower=true;this.hotEnabled=true;this.hotMode=false;this.light=true;
    this.drinkPackages=drinkPackages;this.mealPackages=mealPackages;this.pouch=null;this.lastTaken=null;
    this.filling=false;this.warming=false;this.lid=new BoundedActuator(0,0,1,.65,1.5);
    this.timeS=0;this.energyJ=0;this.roomHeatJ=0;this.introducedPackageEnergyJ=0;this.exportedEnergyJ=0;
    this.dispensedKg=0;this.deliveredKg=0;this.drinksTaken=0;this.mealsTaken=0;
    this.deliveredDryKg=0;
    this.supplyConnected=false;this.refillCommand=false;this.receivedKg=0;this.receivedEnergyJ=0;this.lidObstructed=false;
    this.powerWatts=0;this.heatingWatts=0;this.reason='';
    this.initialWaterKg=this.totalWaterKg;this.initialDryKg=this.totalDryKg;this.initialEnergyJ=this.storedEnergyJ;
    this.checkpointSpec=Object.freeze(Object.fromEntries(['reserveCapacityKg','hotCapacityKg','hotSetpointC','flowKgS','heaterWatts','warmerWatts','warmerEfficiency','initialWaterKg','initialDryKg','initialEnergyJ'].map(k=>[k,this[k]]).concat([['initialDrinkPackages',drinkPackages],['initialMealPackages',mealPackages]])));
  }
  /** Snapshot domains and local ledgers only; package ownership across rooms is separate. */
  validateCheckpoint(state){
    const fail=()=>{throw Error('Недопустимые запасы или баланс камбуза');},spec=this.checkpointSpec;
    if(!state||typeof state!=='object'||Array.isArray(state))fail();
    checkpointFixed(state,spec,['reserveCapacityKg','hotCapacityKg','hotSetpointC','flowKgS','heaterWatts','warmerWatts','warmerEfficiency','initialWaterKg','initialDryKg','initialEnergyJ'],fail);
    checkpointBooleans(state,['power','supplyPower','hotEnabled','hotMode','light','filling','warming','supplyConnected','refillCommand','lidObstructed'],fail);
    checkpointActuator(state.lid,this.lid,fail);checkpointRange(state.ambientC,5,35,fail);
    for(const key of ['reserveKg','hotKg','timeS','energyJ','introducedPackageEnergyJ','dispensedKg','deliveredKg','deliveredDryKg','receivedKg','powerWatts','heatingWatts'])checkpointRange(state[key],0,Infinity,fail);
    for(const key of ['drinkPackages','mealPackages','drinksTaken','mealsTaken'])checkpointCounter(state[key],fail);
    if(state.reserveKg>spec.reserveCapacityKg+1e-9||state.hotKg>spec.hotCapacityKg+1e-9||state.powerWatts>3+4+10+spec.heaterWatts+spec.warmerWatts+1e-8||state.heatingWatts>spec.heaterWatts+spec.warmerWatts*spec.warmerEfficiency+1e-8)fail();
    for(const key of ['reserveEnergyJ','hotEnergyJ','roomHeatJ','exportedEnergyJ','receivedEnergyJ'])if(!Number.isFinite(state[key]))fail();
    if(state.hotEnergyJ/(state.hotKg*WATER_CP+HOT_TANK_C)<=-273.15)fail();
    if(state.reserveKg>1e-12){if(state.reserveEnergyJ/(state.reserveKg*WATER_CP)<=-273.15)fail();}else checkpointNear(state.reserveEnergyJ,0,fail);
    if(state.pouch!==null)validateCrewPackage(state.pouch,['dispenser','warmer']);
    if(state.lastTaken!==null)validateCrewPackage(state.lastTaken,['crew','wardroom-0','wardroom-1','wardroom-2','wardroom-3']);
    const pouch=state.pouch,drink=Number(pouch?.kind==='drink'),meal=Number(pouch?.kind==='meal');
    if(state.drinkPackages+state.drinksTaken+drink!==spec.initialDrinkPackages||state.mealPackages+state.mealsTaken+meal!==spec.initialMealPackages)fail();
    checkpointNear(state.deliveredDryKg,state.drinksTaken*PACKAGE.drink.dryKg+state.mealsTaken*PACKAGE.meal.dryKg,fail);
    checkpointNear(state.reserveKg+state.hotKg+(pouch?.waterKg||0)+state.deliveredKg,spec.initialWaterKg+state.receivedKg,fail);
    checkpointNear(state.mealPackages*PACKAGE.meal.dryKg+state.drinkPackages*PACKAGE.drink.dryKg+(pouch?.dryKg||0)+state.deliveredDryKg,spec.initialDryKg,fail);
    checkpointNear(state.reserveEnergyJ+state.hotEnergyJ+(pouch?.energyJ||0)+state.exportedEnergyJ+state.roomHeatJ,spec.initialEnergyJ+state.energyJ+state.introducedPackageEnergyJ+state.receivedEnergyJ,fail);
    if(state.filling&&(!state.power||!state.supplyPower||pouch?.location!=='dispenser')||state.warming&&(!state.power||!state.supplyPower||pouch?.location!=='warmer'||pouch?.kind!=='meal')||state.refillCommand&&!state.supplyConnected)fail();
  }
  get hotTemperatureC(){return this.hotEnergyJ/(this.hotKg*WATER_CP+HOT_TANK_C);}
  get reserveTemperatureC(){return this.reserveKg>1e-12?this.reserveEnergyJ/(this.reserveKg*WATER_CP):this.ambientC;}
  get pouchTemperatureC(){return this.pouch?this.pouch.energyJ/(this.pouch.dryHeatCapacityJPerK+this.pouch.waterKg*WATER_CP):this.ambientC;}
  get totalWaterKg(){return this.reserveKg+this.hotKg+(this.pouch?.waterKg||0);}
  get totalDryKg(){return this.mealPackages*.18+this.drinkPackages*.02+(this.pouch?.dryKg||0);}
  get totalConsumablesKg(){return this.totalWaterKg+this.totalDryKg;}
  get storedEnergyJ(){return this.reserveEnergyJ+this.hotEnergyJ+(this.pouch?.energyJ||0);}
  get trackedMassKg(){return this.totalConsumablesKg+this.deliveredKg+this.deliveredDryKg;}
  get requestedWatts(){
    if(!this.power)return 0;
    return 3+(this.light?4:0)+(this.filling?10:0)
      +(this.hotEnabled&&this.hotKg>1e-9&&this.hotTemperatureC<this.hotSetpointC?this.heaterWatts:0)
      +(this.warming&&this.pouch?.location==='warmer'&&this.pouchTemperatureC<60?this.warmerWatts:0);
  }
  get waterBalanceKg(){return this.totalWaterKg+this.deliveredKg-this.initialWaterKg-this.receivedKg;}
  get dryBalanceKg(){return this.totalDryKg+this.deliveredDryKg-this.initialDryKg;}
  get energyBalanceJ(){return this.storedEnergyJ+this.exportedEnergyJ+this.roomHeatJ-this.initialEnergyJ-this.energyJ-this.introducedPackageEnergyJ-this.receivedEnergyJ;}
  receiveWater(kg,temperatureC){
    if(!(Number.isFinite(kg)&&kg>=0&&Number.isFinite(temperatureC)))throw new RangeError('Invalid galley water transfer');
    const mass=Math.min(kg,Math.max(0,this.reserveCapacityKg-this.reserveKg)),energy=mass*WATER_CP*temperatureC;
    this.reserveKg+=mass;this.reserveEnergyJ+=energy;this.receivedKg+=mass;this.receivedEnergyJ+=energy;return mass;
  }
  _deny(reason){this.reason=reason;return false;}
  command(action) {
    this.reason='';
    switch(action){
      case 'power':this.power=!this.power;if(!this.power){this.filling=false;this.warming=false;}return true;
      case 'hot':this.hotEnabled=!this.hotEnabled;return true;
      case 'supply':if(!this.supplyConnected)return this._deny('no-water-supply');this.refillCommand=!this.refillCommand;return true;
      case 'temperature':if(this.filling)return this._deny('stop-dispensing');this.hotMode=!this.hotMode;return true;
      case 'light':this.light=!this.light;return true;
      case 'drink':case 'meal':{
        if(this.pouch)return this._deny('dock-occupied');
        const stock=action==='meal'?'mealPackages':'drinkPackages';if(this[stock]<=0)return this._deny('no-packages');
        const heatCapacity=action==='meal'?MEAL_BAG_C:DRINK_BAG_C;this[stock]--;
        this.pouch={kind:action,location:'dispenser',waterKg:0,dryKg:action==='meal'?.18:.02,targetKg:.25,dryHeatCapacityJPerK:heatCapacity,energyJ:heatCapacity*this.ambientC};
        this.introducedPackageEnergyJ+=this.pouch.energyJ;return true;
      }
      case 'fill':
        if(this.filling){this.filling=false;return true;}
        if(!this.power||!this.supplyPower)return this._deny('no-power');
        if(!this.pouch||this.pouch.location!=='dispenser')return this._deny('connect-package');
        if(this.pouch.waterKg>=this.pouch.targetKg-1e-10)return this._deny('package-full');
        if((this.hotMode?this.hotKg:this.reserveKg)<=1e-10)return this._deny('no-water');
        this.filling=true;return true;
      case 'lid':
        if(this.warming)return this._deny('stop-warmer');
        this.lid.command(this.lid.target>.5?0:1);return true;
      case 'place-warmer':
        if(this.filling)return this._deny('stop-dispensing');
        if(!this.pouch||this.pouch.kind!=='meal')return this._deny('meal-required');
        if(this.lid.position<.999||this.lid.moving)return this._deny('open-warmer');
        if(this.pouch.waterKg<.2)return this._deny('rehydrate-meal');
        this.pouch.location='warmer';return true;
      case 'warm':
        if(this.warming){this.warming=false;return true;}
        if(!this.power||!this.supplyPower)return this._deny('no-power');
        if(!this.pouch||this.pouch.location!=='warmer')return this._deny('place-meal');
        if(this.lid.position>1e-6||this.lid.moving)return this._deny('close-warmer');
        this.warming=true;return true;
      case 'take':
        if(!this.pouch)return this._deny('no-package');
        if(this.filling||this.warming)return this._deny('stop-appliance');
        if(this.pouch.location==='warmer'&&(this.lid.position<.999||this.lid.moving))return this._deny('open-warmer');
        this.lastTaken=this.pouch;this.pouch=null;this.lastTaken.location='crew';this.deliveredKg+=this.lastTaken.waterKg;this.deliveredDryKg+=this.lastTaken.dryKg;this.exportedEnergyJ+=this.lastTaken.energyJ;
        if(this.lastTaken.kind==='meal')this.mealsTaken++;else this.drinksTaken++;return true;
      default:return this._deny('unknown-command');
    }
  }
  _flow(kg,fromHot) {
    const p=this.pouch;if(!p)return;
    const temperature=fromHot?this.hotTemperatureC:this.reserveTemperatureC,energy=kg*WATER_CP*temperature;
    if(fromHot){this.hotKg-=kg;this.hotEnergyJ-=energy;}else{this.reserveKg-=kg;this.reserveEnergyJ-=energy;}
    p.waterKg+=kg;p.energyJ+=energy;this.dispensedKg+=kg;
  }
  update(dt,environment) {
    if(!(dt>0&&Number.isFinite(dt)))return;
    if(environment){this.supplyPower=environment.supplyPower!==false;if(Number.isFinite(environment.ambientC))this.ambientC=clamp(environment.ambientC,5,35);}
    let used=0,heated=0;const steps=Math.ceil(dt/(1/120)),h=dt/steps;
    for(let i=0;i<steps;i++){
      if(this.lidObstructed)this.lid.velocity=0;else this.lid.step(h);const enabled=this.power&&this.supplyPower;let coldDrawKg=0;
      if(!enabled){this.filling=false;this.warming=false;}
      if(this.filling&&enabled){
        const p=this.pouch;
        if(!p||p.location!=='dispenser')this.filling=false;
        else {
          const available=this.hotMode?this.hotKg:this.reserveKg;
          const kg=Math.min(this.flowKgS*h,available,Math.max(0,p.targetKg-p.waterKg));this._flow(kg,this.hotMode);if(!this.hotMode)coldDrawKg=kg;
          if(p.waterKg>=p.targetKg-1e-10||available-kg<=1e-10)this.filling=false;
        }
      }
      // A bladder-fed hot tank replaces the withdrawn water with actual cold reserve water.
      if(enabled&&this.hotEnabled&&this.hotKg<this.hotCapacityKg&&this.reserveKg>0){
        const kg=Math.min(Math.max(0,this.flowKgS*h-coldDrawKg),this.reserveKg,this.hotCapacityKg-this.hotKg),e=kg*WATER_CP*this.reserveTemperatureC;
        this.reserveKg-=kg;this.reserveEnergyJ-=e;this.hotKg+=kg;this.hotEnergyJ+=e;
      }
      const loss=.22*(this.hotTemperatureC-this.ambientC)*h;this.hotEnergyJ-=loss;this.roomHeatJ+=loss;
      if(enabled&&this.hotEnabled&&this.hotKg>1e-9){
        const capacity=this.hotKg*WATER_CP+HOT_TANK_C,e=Math.min(this.heaterWatts*h,Math.max(0,capacity*this.hotSetpointC-this.hotEnergyJ));
        this.hotEnergyJ+=e;used+=e;heated+=e;
      }
      if(this.pouch){
        const p=this.pouch,c=p.dryHeatCapacityJPerK+p.waterKg*WATER_CP,loss=.08*(p.energyJ/c-this.ambientC)*h;
        p.energyJ-=loss;this.roomHeatJ+=loss;
        if(this.warming&&enabled&&p.location==='warmer'&&this.lid.position<1e-6&&!this.lid.moving){
          const gain=Math.min(this.warmerWatts*h*this.warmerEfficiency,Math.max(0,c*60-p.energyJ));
          const electrical=gain/this.warmerEfficiency;p.energyJ+=gain;used+=electrical;heated+=gain;this.roomHeatJ+=electrical-gain;
        }
      }
      const auxiliaries=enabled?(3+(this.light?4:0)+(this.filling?10:0)):0;
      used+=auxiliaries*h;this.roomHeatJ+=auxiliaries*h;this.timeS+=h;
    }
    this.energyJ+=used;this.powerWatts=used/dt;this.heatingWatts=heated/dt;
  }
}
