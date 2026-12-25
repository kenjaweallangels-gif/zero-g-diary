import {validateStationFoodCheckpoint} from './StationFoodCheckpoint.js';
import {captureStationFoodLinks,validateStationFoodLinks,restoreStationFoodLinks} from './StationFoodLinks.js';
import {validateCrewPackage} from '../station/systems/CrewPackageCheckpoint.js';
import {captureTraffic,planTrafficRestore} from '../ships/TrafficCheckpoint.js';
import {SaveStore,checkSaveData} from './SaveStore.js';

// Explicit station roots only. Shared bus consumers/water and callbacks remain live bindings.
const SKIP=new Set(['water','consumers','assumptions','spec','readEnvironment','sweepClear']);
export function stationModelState(object){
 if(object===null||typeof object!=='object')return object;
 if(Object.isFrozen(object))return undefined;
 if(Array.isArray(object))return object.map(v=>stationModelState(v)??null);
 const result={};for(const [k,v]of Object.entries(object))if(!SKIP.has(k)&&typeof v!=='function'&&v!==undefined){const copy=stationModelState(v);if(copy!==undefined)result[k]=copy;}
 return result;
}
export function planStationModelRestore(target,data,writes){
 if(!data||typeof data!=='object'||Array.isArray(target)!==Array.isArray(data))throw Error('Несовместимая структура состояния');
 if(Array.isArray(target)&&target.length!==data.length)throw Error('Несовместимый размер состояния');
 for(const key of Object.keys(data)){
  if(SKIP.has(key)||!Object.hasOwn(target,key))throw Error('Неизвестное поле состояния');
  const a=target[key],b=data[key];
  if(key==='fixtureCount'||key==='ratedWatts'){if(a!==b)throw Error('Изменилась конфигурация цепи освещения; сохранение несовместимо');continue;}
  if(a===null||b===null){if(!['pouch','lastTaken','goal','0','1','2','3'].includes(key))throw Error('Недопустимое пустое состояние');if(b!==null&&typeof b!=='string')checkPackage(b);writes.push(()=>{target[key]=b===null?null:structuredClone(b);});}
  else if(typeof a==='object'){if(Object.isFrozen(a))throw Error('Изменение постоянных данных запрещено');planStationModelRestore(a,b,writes);}
  else{if(typeof a!==typeof b||typeof a==='function')throw Error('Несовместимый тип состояния');writes.push(()=>{target[key]=b;});}
 }
 const expected=stationModelState(target);if(Object.keys(expected).length!==Object.keys(data).length)throw Error('Неполное состояние модели');
}
function checkPackage(p){validateCrewPackage(p);}

const STATE=['mode','suited','inside','propellant','o2','power','suitPressure','airlockPressure','heartRate','suitTemp','rotationMode','stabilization','lampOn','tetherLength','tetherMax','tetherAttached','tetherStowed','reeling','autoLevel'];
const IVA=['frame','yaw','pitch','grounded','_groundTimer','lastPhi','movementMode','_headPoseReady'];
const VECS=['pL','vL','_bodyBack','_headBack','_bodyBackL','_headBackL'];
const QUATS=['attitudeL'];
const AIR=['progress','target','innerProgress','innerTarget'];
function roots(app){const I=app.station.interior,result={};for(const name of ['serviceWater','vectorSystems','galley','quarters','wardroom','commonLights','commonStowage','circulator','h1Hatch','windowCovers'])if(I[name]?.model)result[name]=I[name].model;if(I.wardroom?.drinks)result.wardroomDrinks=I.wardroom.drinks;if(I.quarters?.pouches)result.quarterPouches=I.quarters.pouches;if(I.quarters?.rest)result.quarterRest=I.quarters.rest;for(const [id,r]of I.roomLights?.rooms||[])if(r.model)result[`light:${id}`]=r.model;return result;}
const pick=(object,keys)=>Object.fromEntries(keys.filter(k=>object[k]!==undefined).map(k=>[k,object[k]]));
const finiteArray=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);

/** Station checkpoints with exact snapshot-local food aliases and legacy receipts. Pilot live dynamics, seated instruments,
 * grips, ladders and airlock suit/pressure sequences refuse rather than reset state. */
export class StationSave{
 constructor(app,{store=new SaveStore()}={}){this.app=app;this.store=store;this.busy=false;this.nextAuto=performance.now()+120000;}
 reason(){const a=this.app,p=a.player;if(a.entrySystem?.terminal)return 'Сеанс завершён: загрузите сохранение или начните новый полёт';if(a.entrySystem?.hasHotActors)return 'Сохранение во время атмосферного входа пока не поддерживается';if(!a.ready)return 'Дождитесь загрузки';if(a.station?.interior?.quarters?.restRoom>=0)return 'Завершите перерыв: закройте меню и нажмите E';if(a.pilotContext||a.pilotScenario||a.time._liveDynamicsOwner)return 'Сохранение пилотируемого полёта ещё не поддерживается';if(a.mode!=='play'||!['iva','eva','airlock'].includes(p.state.mode))return 'Вернитесь к персонажу';if(p.state.mode==='iva'&&p.iva.zone?.id==='observatory-gondola')return 'Для сохранения вернитесь из подвижной обсерватории в неподвижный отсек';if(p.state.sequence||p.state.holding||p.iva.ladder||a.observatory?.seated?.active)return 'Завершите действие и отпустите поручень или лестницу';return '';}
 capture(){
  const error=this.reason();if(error)throw Error(error);const a=this.app,p=a.player,I=a.station.interior;
  return {schema:2,compatibility:'station-checkpoint-2',savedAt:new Date().toISOString(),version:a.hud.version?.packageVersion||'development',scenario:'station',foodLinks:captureStationFoodLinks(I.galley?.model,p.foodInventory||[],I.wardroom?.model.slots||[]),
   time:{sim:a.time.sim,rate:a.time.rate,epochMs:a.time.epochMs},ringAngle:a.station.ringPart.angle,
   player:{state:pick(p.state,STATE),body:{position:p.position.toArray(),velocity:p.velocity.toArray(),quaternion:p.quaternion.toArray(),omega:p.body.omega.toArray(),propellant:p.body.propellant,rotationMode:p.body.rotationMode},
    iva:{...pick(p.iva,IVA),zone:p.iva.zone?.id||null,vectors:Object.fromEntries(VECS.map(k=>[k,p.iva[k].toArray()])),quaternions:Object.fromEntries(QUATS.map(k=>[k,p.iva[k].toArray()]))},airlock:p.airlock?.id||'main',wornSuit:p._wornSuit?I.zones.flatMap(z=>z.suitObjects||[]).indexOf(p._wornSuit):-1,foodInventory:structuredClone(p.foodInventory||[]),lampAuto:p.lampAuto,control:{killRequested:!!p._killRequested,reattachBlock:Math.max(0,p._reattachBlock)}},
   airlocks:[a.station.airlockPart,a.station.aftAirlockPart].map(part=>({...pick(part,AIR),pressureKpa:part.info.pressureKpa})),traffic:captureTraffic(a.ships),models:Object.fromEntries(Object.entries(roots(a)).map(([k,m])=>[k,stationModelState(m)]))};
 }
 validate(data){
  checkSaveData(data);const a=this.app,p=data?.player,b=p?.body,iva=p?.iva;
  if(![1,2].includes(data.schema)||data.compatibility!==`station-checkpoint-${data.schema}`||data.schema===1&&Object.hasOwn(data,'foodLinks')||data.scenario!=='station'||data.time?.epochMs!==a.time.epochMs||!Number.isFinite(data.time?.sim)||Math.abs(data.time.sim)>1e10||!Number.isFinite(data.time.rate)||data.time.rate<.1||data.time.rate>1e6||!Number.isFinite(data.ringAngle))throw Error('Несовместимое сохранение станции');
  if(!b||!Number.isFinite(b.propellant)||!['aah','free'].includes(b.rotationMode)||!finiteArray(b.position,3)||!finiteArray(b.velocity,3)||!finiteArray(b.omega,3)||!finiteArray(b.quaternion,4)||Math.abs(Math.hypot(...b.quaternion)-1)>1e-5||b.position.some(v=>Math.abs(v)>1e6)||b.propellant<0||b.propellant>1)throw Error('Неверное состояние персонажа');
  if(!['iva','eva','airlock'].includes(p.state?.mode)||!['station','ring'].includes(iva?.frame)||!['assisted','contact'].includes(iva.movementMode)||iva.zone!==null&&!a.station.interior.byId.has(iva.zone))throw Error('Неизвестный отсек или режим');
  if(p.state.mode==='iva'&&iva.zone==='observatory-gondola')throw Error('Сохранение внутри подвижной обсерватории пока не поддерживается');
  if(Object.keys(p.state).length!==STATE.length||STATE.some(k=>!Object.hasOwn(p.state,k)||typeof p.state[k]!==typeof a.player.state[k]))throw Error('Неполное состояние персонажа');
  for(const k of ['propellant','o2','power','suitPressure','airlockPressure'])if(p.state[k]<0||p.state[k]>1)throw Error('Неверный запас ресурса');
  if(typeof p.control?.killRequested!=='boolean'||!Number.isFinite(p.control.reattachBlock)||p.control.reattachBlock<0)throw Error('Неверное управление ранцем');
  if(!Array.isArray(p.foodInventory)||p.foodInventory.length>4)throw Error('Неверный инвентарь');for(const item of p.foodInventory)validateCrewPackage(item,['crew']);
  if(!['main','aft'].includes(p.airlock)||typeof p.lampAuto!=='boolean'||!Number.isInteger(p.wornSuit)||p.wornSuit< -1||p.wornSuit>=a.station.interior.zones.flatMap(z=>z.suitObjects||[]).length)throw Error('Неверный скафандр или шлюз');
  if(Object.keys(iva).some(k=>!IVA.includes(k)&&!['zone','vectors','quaternions'].includes(k)))throw Error('Неизвестное поле движения');for(const k of IVA)if(iva[k]!==undefined&&typeof iva[k]!==typeof a.player.iva[k])throw Error('Неверный тип движения');
  for(const k of VECS)if(!finiteArray(iva.vectors?.[k],3))throw Error('Неверная система координат');
  for(const k of QUATS)if(!finiteArray(iva.quaternions?.[k],4)||Math.abs(Math.hypot(...iva.quaternions[k])-1)>1e-5)throw Error('Неверная ориентация');
  if(!Array.isArray(data.airlocks)||data.airlocks.length!==2||data.airlocks.some(x=>AIR.some(k=>!Number.isFinite(x[k])||x[k]<0||x[k]>1)||!Number.isFinite(x.pressureKpa)||x.pressureKpa<0||x.pressureKpa>200))throw Error('Неверное состояние шлюза');
  const live=roots(a),writes=[],models=data.models||{},optional=['windowCovers','wardroomDrinks','quarterPouches','quarterRest'],missing=[...optional,'light:observatory-gondola'].filter(k=>Object.hasOwn(live,k)&&!Object.hasOwn(models,k));
  // Old station-checkpoint-1 saves predate blinds, drinks, removable pouches and rest history. Only these
  // named extensions (and the later two cabin lamps) retain fresh-world defaults; all other roots stay strict.
  if(Object.keys(live).length-missing.length!==Object.keys(models).length||Object.keys(models).some(k=>!Object.hasOwn(live,k)))throw Error('Изменился состав систем станции');
  for(const [key,model]of Object.entries(live)){if(missing.includes(key))continue;if(['serviceWater','vectorSystems','galley','wardroom','quarters','commonStowage','circulator','h1Hatch'].includes(key))model.validateCheckpoint(models[key]);if(optional.includes(key)){model.validateCheckpoint(models[key],models.quarters);}if(key==='commonLights'||key.startsWith('light:'))model.validateCheckpoint(models[key]);planStationModelRestore(model,models[key],writes);}
  validateStationFoodCheckpoint(data);if(data.schema===2)validateStationFoodLinks(data);writes.push(planTrafficRestore(a.ships,data.traffic));return writes;
 }
 restore(data){
  const writes=this.validate(data),a=this.app,p=a.player,s=data.player,I=a.station.interior;
  if(a.pilotContext||a.time._liveDynamicsOwner)throw Error('Для загрузки станции нужен новый сеанс');
  // Called before starting the render loop in a fresh ordinary world.
  for(const write of writes)write();a.time.sim=data.time.sim;a.time.setRate(data.time.rate);a.time.dt=0;a.time.markHitch();a.orbit.update(a.time.sim);a.universe.useStationFrame();a.universe.update();
  a.station.ringPart.angle=data.ringAngle;a.station.ringPart.update(0);I._ringUpdate();
  for(const [index,part]of [a.station.airlockPart,a.station.aftAirlockPart].entries()){Object.assign(part,pick(data.airlocks[index],AIR));part.info.pressureKpa=data.airlocks[index].pressureKpa;part._applyInner();part._applyHatch(0);}
  p.airlock=a.station.airlocks.find(x=>x.id===s.airlock)||a.station.airlock;p.tetherAnchor=p.airlock.tetherAnchor;p.hatchCenter=p.airlock.hatchCenter;
  p._wornSuit=I.zones.flatMap(z=>z.suitObjects||[])[s.wornSuit]||null;p._setSuited(s.state.suited);Object.assign(p.state,s.state);p.state.holding=null;p.state.sequence=null;p.state.onRails=false;
  for(const k of ['position','velocity','quaternion','omega'])p.body[k].fromArray(s.body[k]);p.body.propellant=s.body.propellant;p.body.rotationMode=s.body.rotationMode;
  Object.assign(p.iva,pick(s.iva,IVA));p.iva.zone=I.byId.get(s.iva.zone)||null;p.iva.ladder=null;p.iva._gripRequested=false;p.iva._alignActive=false;for(const k of VECS)p.iva[k].fromArray(s.iva.vectors[k]);for(const k of QUATS)p.iva[k].fromArray(s.iva.quaternions[k]);
  p.foodInventory=structuredClone(s.foodInventory);restoreStationFoodLinks(I.galley?.model,p.foodInventory,I.wardroom?.model.slots||[],data.foodLinks,data.models.galley?.lastTaken);p.lampAuto=s.lampAuto;p._killRequested=s.control.killRequested;p._reattachBlock=s.control.reattachBlock;p.suit.setLamp(s.state.lampOn);p.camQuat.copy(p.quaternion);p._refreshColliders(true);p.applyCamera(0);p._updateTether(0);I.update(0,a.ctx);a.time.setPaused(false);
 }
 async save(slot='manual'){if(this.busy)throw Error('Сохранение уже выполняется');this.busy=true;try{const data=this.capture();this.validate(data);await this.store.write(slot,data,{validatePrevious:data=>this.validate(data)});return data;}finally{this.busy=false;}}
 async import(text){if(this.busy)throw Error('Дождитесь завершения сохранения');this.busy=true;try{const data=await this.store.decode(text);this.validate(data);await this.store.write('manual',data,{validatePrevious:old=>this.validate(old)});return data;}finally{this.busy=false;}}
 async inspect(slot){const result=await this.store.inspect(slot);if(result.state!=='readable')return result;try{this.validate(result.payload);return{state:'valid',savedAt:result.payload.savedAt,version:result.payload.version};}catch(error){return{state:'incompatible',message:error.message};}}
 async load(slot='manual'){if(this.busy)throw Error('Дождитесь завершения сохранения');const data=await this.store.read(slot);this.validate(data);const url=new URL(location.href);url.searchParams.delete('scenario');url.searchParams.delete('view');url.searchParams.delete('shot');url.searchParams.delete('autostart');for(const key of ['shipff','shipshow','shipanim'])url.searchParams.delete(key);url.searchParams.set('loadslot',slot);location.assign(url);}
 tick(){if(performance.now()<this.nextAuto||this.busy)return;this.nextAuto=performance.now()+120000;if(!this.app.hud.started||this.reason())return;this.save('auto').catch(error=>this.app.hud.notify(`Автосохранение не выполнено: ${error.message}`,{kind:'warn'}));}
}
