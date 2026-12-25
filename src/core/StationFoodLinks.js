// Snapshot-local object references, never value-based identity guesses or another mass owner.
const FIELDS=['kind','location','waterKg','dryKg','targetKg','dryHeatCapacityJPerK','energyJ'];
export function captureStationFoodLinks(galley,inventory,slots){
 const packet=galley?.lastTaken;if(packet==null)return{lastTaken:{owner:'none'}};
 const crew=inventory.indexOf(packet);if(crew>=0)return{lastTaken:{owner:'crew',index:crew}};
 const retained=slots.indexOf(packet);if(retained>=0)return{lastTaken:{owner:'wardroom',index:retained}};
 // Legacy snapshots retain a detached receipt. Equal numbers do not establish an alias.
 return{lastTaken:{owner:'receipt'}};
}
export function validateStationFoodLinks(data){
 const fail=()=>{throw Error('Неверная связь истории с пакетом питания');},links=data.foodLinks,ref=links?.lastTaken,history=data.models?.galley?.lastTaken;
 if(!links||Array.isArray(links)||Object.keys(links).length!==1||!Object.hasOwn(links,'lastTaken')||!ref||Array.isArray(ref)||!Object.hasOwn(ref,'owner'))fail();
 if(ref.owner==='none'||ref.owner==='receipt'){
  if(Object.keys(ref).length!==1||(ref.owner==='none')!==(history==null))fail();return;
 }
 if(!['crew','wardroom'].includes(ref.owner)||Object.keys(ref).length!==2||!Object.hasOwn(ref,'index')||!Number.isInteger(ref.index)||ref.index<0)fail();
 const owned=ref.owner==='crew'?data.player?.foodInventory:data.models?.wardroom?.slots,packet=owned?.[ref.index];
 if(!Array.isArray(owned)||ref.index>=owned.length||!packet||!history||FIELDS.some(k=>packet[k]!==history[k]))fail();
}
export function restoreStationFoodLinks(galley,inventory,slots,links,history){
 if(!galley)return;const ref=links?.lastTaken;
 if(!ref||ref.owner==='receipt'){galley.lastTaken=history==null?null:structuredClone(history);return;}
 galley.lastTaken=ref.owner==='none'?null:ref.owner==='crew'?inventory[ref.index]:slots[ref.index];
}
