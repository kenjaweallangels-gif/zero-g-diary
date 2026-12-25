const WATER_CP=4184;
const SPEC=Object.freeze({flowKgS:.020,maxDrinkC:45,conductanceWK:.6});

/** Authored drink-water transfer, not nutrition, hydration or a swallowing animation.
 * Dry material is deliberately untouched: GalleyModel does not distinguish food from
 * wrapping. Heat/ingested enthalpy cross this boundary, never the galley's export twice.
 * Retained packages cool as uniform sealed lumps; carried packages remain adiabatic. */
export class WardroomDrinkModel {
 constructor(){this.spec=SPEC;this.swallowedWaterKg=0;this.swallowedEnergyJ=0;this.roomHeatJ=0;}
 temperature(packet){return packet.energyJ/(packet.dryHeatCapacityJPerK+packet.waterKg*WATER_CP);}
 reason(packet){
  if(!packet||packet.kind!=='drink')return 'drink-required';
  if(packet.waterKg<=0)return 'empty';
  if(this.temperature(packet)>SPEC.maxDrinkC)return 'hot';
  return '';
 }
 update(dt,slots,index=-1,ambientC=20){
  if(!(dt>0&&Number.isFinite(dt)))return;
  if(!Number.isFinite(ambientC))throw new TypeError('Invalid wardroom ambient temperature');
  const count=Math.ceil(dt*120),h=dt/count;
  for(let n=0;n<count;n++)for(let i=0;i<slots.length;i++){
   const p=slots[i];if(!p)continue;
   const capacity=p.dryHeatCapacityJPerK+p.waterKg*WATER_CP;
   if(!(capacity>0))continue;
   const before=p.energyJ;
   p.energyJ=capacity*ambientC+(before-capacity*ambientC)*Math.exp(-SPEC.conductanceWK*h/capacity);
   this.roomHeatJ+=before-p.energyJ;
   if(i!==index||this.reason(p))continue;
   const kg=Math.min(SPEC.flowKgS*h,p.waterKg),energy=kg*WATER_CP*this.temperature(p);
   p.waterKg-=kg;p.energyJ-=energy;this.swallowedWaterKg+=kg;this.swallowedEnergyJ+=energy;
  }
 }
 validateCheckpoint(data){
  if(!data||Object.keys(data).length!==3||!['swallowedWaterKg','swallowedEnergyJ','roomHeatJ'].every(k=>Number.isFinite(data[k]))||data.swallowedWaterKg<0||data.swallowedWaterKg===0&&data.swallowedEnergyJ!==0||data.swallowedWaterKg>0&&data.swallowedEnergyJ<=-273.15*data.swallowedWaterKg*WATER_CP||data.swallowedEnergyJ>data.swallowedWaterKg*WATER_CP*SPEC.maxDrinkC+1e-6)throw Error('Неверное состояние питьевой воды');
 }
}
