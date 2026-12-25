import {checkpointNear} from '../station/systems/ProcessCheckpointDomain.js';
import {validateCrewPackage} from '../station/systems/CrewPackageCheckpoint.js';

/** Current single-crew package accounting only. Galley is the sole source;
 * eating/dry disposal, other deliveries/NPC inventories require explicit ledgers. */
export function validateStationFoodCheckpoint(data){
 const fail=()=>{throw Error('Не совпадает учёт пакетов воды и питания');},models=data.models||{},galley=models.galley,inventory=data.player?.foodInventory||[],slots=models.wardroom?.slots||[],drinks=models.wardroomDrinks||{swallowedWaterKg:0,swallowedEnergyJ:0,roomHeatJ:0};
 const owned=[];for(const p of inventory){validateCrewPackage(p,['crew']);owned.push(p);}for(let i=0;i<slots.length;i++)if(slots[i]!==null){validateCrewPackage(slots[i],[`wardroom-${i}`]);owned.push(slots[i]);}
 if(!galley){if(owned.length||drinks.swallowedWaterKg||drinks.swallowedEnergyJ||drinks.roomHeatJ)fail();return;}
 let drinkCount=0,mealCount=0,water=0,dry=0,energy=0;
 for(const p of owned){if(p.kind==='drink')drinkCount++;else mealCount++;water+=p.waterKg;dry+=p.dryKg;energy+=p.energyJ;}
 if(drinkCount!==galley.drinksTaken||mealCount!==galley.mealsTaken)fail();
 checkpointNear(dry,galley.deliveredDryKg,fail);checkpointNear(water+drinks.swallowedWaterKg,galley.deliveredKg,fail);
 checkpointNear(energy+drinks.swallowedEnergyJ+drinks.roomHeatJ,galley.exportedEnergyJ,fail);
}
