// Current authored package profiles, not nutritional or certified flight hardware data.
export const CREW_PACKAGE_PROFILE=Object.freeze({drink:Object.freeze({dryKg:.02,targetKg:.25,dryHeatCapacityJPerK:36}),meal:Object.freeze({dryKg:.18,targetKg:.25,dryHeatCapacityJPerK:548})});
const LOCATIONS=['dispenser','warmer','crew','wardroom-0','wardroom-1','wardroom-2','wardroom-3'];
export function validateCrewPackage(p,locations=LOCATIONS){
 const fail=()=>{throw Error('Неверный пакет воды или питания');},keys=['kind','location','waterKg','dryKg','targetKg','dryHeatCapacityJPerK','energyJ'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k)))fail();
 const profile=typeof p.kind==='string'&&Object.hasOwn(CREW_PACKAGE_PROFILE,p.kind)?CREW_PACKAGE_PROFILE[p.kind]:null;if(!profile||!locations.includes(p.location)||p.location==='warmer'&&p.kind!=='meal')fail();
 for(const k of ['dryKg','targetKg','dryHeatCapacityJPerK'])if(p[k]!==profile[k])fail();
 if(!Number.isFinite(p.waterKg)||p.waterKg<0||p.waterKg>profile.targetKg+1e-9||!Number.isFinite(p.energyJ))fail();
 const capacity=p.dryHeatCapacityJPerK+p.waterKg*4184,temperature=p.energyJ/capacity;if(!Number.isFinite(temperature)||p.energyJ<=-273.15*capacity)fail();
}
