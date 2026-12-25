import {buildVectorControllerEnclosure,buildVectorControllerFeedSeats,VECTOR_CONTROLLER_FEED_Y} from './VectorControllerEnclosure.js';
import {accumulatorFeedthrough,accumulatorVesselFoot,lowerTankFeedthrough} from './AccumulatorFeedthrough.js';
import {COOLANT_HEADER_Y,COOLANT_HEADER_SPACING,buildCoolantHeaderClamp} from './CoolantHeaderLayout.js';
import {condenserDrainPort,condenserDrainRoute,condenserDrainRearRoute} from './CondenserDrainInterface.js';
import {gasRegulatorCableRoute} from './GasRegulatorCableRoute.js';
import {passiveMountingBox,buildPassivePadStandoffs} from './PassiveMountingSupports.js';
import * as T from 'three';
import {ServiceParts,SERVICE_COLLAR} from './ServiceParts.js';
import {portedPlate} from './PortedPlate.js';
import {electrolysisSeparatorPlate} from './ElectrolysisSeparatorPlate.js';
import {buildElectrolysisStackClosure} from './ElectrolysisStackClosure.js';
import {buildElectrolysisStackMounts} from './ElectrolysisStackMounts.js';
import {buildElectrolysisRailAnchors} from './ElectrolysisRailAnchors.js';
import {buildSorbentFeedManifolds} from './SorbentFeedManifolds.js';
import {buildCondenserReturnManifolds} from './CondenserReturnManifolds.js';
import {buildSorbentOutputCollector} from './SorbentOutputCollector.js';
import {sorbentCanisterShell} from './SorbentCanisterShell.js';
import {buildSorbentRetainingAssembly} from './SorbentRetainingAssembly.js';
import {SORBENT_SELECTOR_SHAFT,buildSorbentSelectorHousing,buildSorbentCommandHousing,buildSorbentShaftBearings} from './SorbentSelectorHousing.js';
import {fittedFanPlenumBox} from './FittedBayBackplate.js';
import {FAN_PORT_WASHER_M,fanElectricalCableRoute} from './FanBackplatePorts.js';
import {OVERHEAD_AIR_Y,RETURN_OXYGEN_OFFSET,RETURN_OXYGEN_PORT,overheadAirTapGeometry,buildOxygenReturnSupport} from './OverheadAirTaps.js';
import {RESERVE_BAG_PORTS,RESERVE_RAW_PORT,buildReserveWaterCollector,reserveRawUnion} from './ReserveWaterCollector.js';
import {VectorLifeSupport} from './VectorLifeSupport.js';
import {batchStatic,atlasDecals} from '../../core/StaticBatcher.js';
import {INTERIOR_LAYER} from '../interior/Materials.js';

const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
const wallFrame=(wall,u,depth=.29)=>{
 const normal=wall==='port'?Z.clone():wall==='stbd'?Z.clone().negate():wall==='overhead'?Y.clone().negate():Y.clone();
 const right=wall==='stbd'?X.clone().negate():X.clone(),up=new T.Vector3().crossVectors(normal,right);
 const p=new T.Vector3(27+u,-8,0);if(wall==='port'||wall==='stbd')p.z=(wall==='port'?-1:1)*(1.12-depth);else p.y+=(wall==='deck'?-1:1)*(1.12-depth);
 return new T.Matrix4().makeBasis(right,up,normal).setPosition(p);
};
export const VECTOR_BAYS=Object.freeze({
 port:['air-intake','air-fan','co2-bed-a','co2-bed-b','condenser','system-control','filter-spares','service-bench','service-tools','power-distribution','battery','gas-sampling'],
 stbd:['air-return','coolant-pump','heat-exchanger','coolant-accumulator','reserve-water','water-stores','water-processor','electrolyser','gas-separator','hydrogen-storage','oxygen-storage','gas-distribution'],
 overhead:Array.from({length:12},(_,i)=>i<6?'air-distribution-duct':'power-and-data-tray'),
 deck:Array.from({length:12},(_,i)=>i===5||i===6?'window-access':i<4?'mounted-service-spares':'liquid-line-access'),
});
const TITLES={'air-intake':'Забор воздуха · кассета частиц','air-fan':'Циркуляционный вентилятор','co2-bed-a':'CO₂ · сорбционная кассета А','co2-bed-b':'CO₂ · сорбционная кассета Б',condenser:'Конденсат · отделение влаги',
 'system-control':'Управление системами ВЕКТОРА','filter-spares':'Сменные комплекты фильтров','service-bench':'Рабочее место обслуживания','service-tools':'Закреплённый инструмент','power-distribution':'Распределение питания 120 В','battery':'Резерв питания · батарея','gas-sampling':'Отбор проб воздуха',
 'air-return':'Возврат очищенного воздуха','coolant-pump':'Циркуляция теплоносителя','heat-exchanger':'Жидкостный теплообменник','coolant-accumulator':'Компенсатор теплового контура','reserve-water':'Резерв исходной воды · 40 кг',
 'electrolyser':'Электролиз · получение кислорода','gas-separator':'Разделение газа и воды','hydrogen-storage':'Накопитель водорода','oxygen-storage':'Резерв кислорода','gas-distribution':'Регулятор подачи кислорода'};

/** Complete bay allocation, manufactured interior and connected controls for the VECTOR rework.
 * Hardware is authored future-station equipment; the ledger is exported before batching. */
export class VectorInterior {
 constructor(ctx,interior,zone,waterSystem){
  this.ctx=ctx;this.zone=zone;this.waterSystem=waterSystem;this.model=new VectorLifeSupport(waterSystem.model);waterSystem.lifeSupport=this.model;
  this.parts=new ServiceParts(ctx);this.group=this.parts.root;zone.group.add(this.group);this.controls=new Map();this.fans=[];this.readouts=[];this.switches=[];this.spareSets=[];this.sorbentKits=[];this.bags=[];this.connections=[];this._labelAt=-Infinity;
  const B=this.parts,M=B.mats;this.bayRecords=[];
  for(const wall of ['port','stbd','overhead','deck'])for(let i=0;i<12;i++){
   const id=VECTOR_BAYS[wall][i],u=-6.3+(i+.5)*1.05,frame=wallFrame(wall,u);
   this.bayRecords.push({id:`vector-${wall}-${i}`,wall,slot:i,purpose:id,centre:new T.Vector3().setFromMatrixPosition(frame).toArray()});
   if(id==='window-access'||id==='water-stores'||id==='water-processor')continue;
   const system=id==='system-control'?'power':id.includes('air')||id.includes('co2')||id==='condenser'?'air':id.includes('water')?'water':id.includes('power')||id==='battery'?'power':id.includes('coolant')||id.includes('heat')?'thermal':id.includes('gas')||id.includes('oxygen')||id==='electrolyser'||id.includes('hydrogen')?'oxygen':'structure';
   const g=B.assembly(`vector-${wall}-${i}`,TITLES[id]||id,system,frame);g.userData.bay={wall,i,id};
   if(wall==='overhead'||wall==='deck'){
    this._utilityBay(g,id,i,wall);continue;
   }
   B.railFrame(g,1,{fitMountingPanel:id==='system-control'||id==='air-fan'||id.startsWith('co2-bed')||['filter-spares','service-bench','service-tools','coolant-accumulator','hydrogen-storage','oxygen-storage','condenser','gas-distribution'].includes(id)});
   if(id==='system-control')this._panel(g);
   else if(id==='air-intake'||id==='air-fan'||id==='air-return'||id==='gas-sampling')this._air(g,id);
   else if(id.startsWith('co2-bed'))this._sorbent(g,id.endsWith('a')?0:1);
   else if(id==='condenser'||id==='heat-exchanger')this._exchanger(g,id);
   else if(id==='coolant-pump')this._pumps(g);
   else if(id==='coolant-accumulator'||id==='oxygen-storage'||id==='hydrogen-storage')this._tank(g,id);
   else if(id==='reserve-water')this._reserve(g);
   else if(id==='electrolyser'||id==='gas-separator'||id==='gas-distribution')this._oxygen(g,id);
   else if(id==='power-distribution'||id==='battery')this._power(g,id);
   else if(id==='filter-spares')this._spares(g);
   else if(id==='service-bench')this._bench(g);
   else if(id==='service-tools')this._tools(g);
   this._nameplate(g,TITLES[id]||id);
   this._connections(g,system);
   this._solid(g,[0,0,-.14],[.51,.82,.24],id);
  }
  this._trunks();
  this._loadPaths();
  for(const g of this.group.children)this.parts.sealBackplatePorts(g);
  this.group.updateMatrixWorld(true);
  // Capture locations before draw-call merging. No nameless, unaccounted ornament is generated.
  this.group.traverse(m=>{if(m.isMesh&&m.userData.detailId){const rec=B.inventory.find(r=>r.id===m.userData.detailId);const box=new T.Box3().setFromObject(m);rec.location={bay:rec.location,position:box.getCenter(new T.Vector3()).toArray(),bounds:{min:box.min.toArray(),max:box.max.toArray()}};}});
  if(typeof document!=='undefined'){
   atlasDecals(this.group,{cellWidth:1008,atlasWidth:2048,native:true,pad:8});
   this.group.traverse(m=>{if(m.isMesh&&m.userData.staticMarking){m.material.transparent=false;B.materials.add(m.material);B.textures.add(m.material.map);B.geometries.add(m.geometry);}});
   const used=new Set();this.group.traverse(m=>{if(m.isMesh)used.add(m.material);});for(const mat of [...B.materials])if(!used.has(mat)){if(mat.map){B.textures.delete(mat.map);mat.map.dispose();}B.materials.delete(mat);mat.dispose();}
  }
  this.batching=ctx.vectorBatching===false?null:batchStatic(this.group,()=>{});
  for(const material of B.materials)interior.mats.bindAssemblyMaterial(material,zone.set);
  this.group.traverse(m=>{if(m.isMesh){m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;}});
  waterSystem.registerControls(this.controls);
  for(const [mesh,control] of this.controls){const record=B.inventory.find(r=>r.id===mesh.userData.detailId);if(record){record.interactionOrPassiveRole=`Physical control: ${control.action}`;record.command=control.action;record.powerAndData='Mechanical command; electrical actuation remains gated by model bus/interlocks';}}
  this.update(0);
 }
 _solid(g,p,half,name){g.updateMatrix();const q=g.quaternion.clone(),c=new T.Vector3(...p).applyMatrix4(g.matrix);this.zone.solids.push({type:'box',name:`VECTOR ${name}`,center:c,halfSize:new T.Vector3(...half),quaternion:q});}
 _nameplate(g,text){const B=this.parts;for(const x of [-.40,.40])B.box(g,[x,.68,-.14],[.035,.10,.41],B.mats.metal,'Identification plate bracket to closed backplane');B.box(g,[0,.68,.065],[.88,.14,.016],B.mats.paint,'Attached assembly identification plate');B.label(g,[0,.68,.074],[.86,.12],text);}
 _control(g,p,action,label,property,{selectorHousing=false}={}){const B=this.parts,M=B.mats;
  if(selectorHousing)buildSorbentCommandHousing(B,g,p);else B.cylinder(g,[p[0],p[1],p[2]-.015],.033,.05,M.dark,'Sealed command shaft','z');
  const pivot=new T.Group();pivot.name=label;pivot.position.set(...p);pivot.userData.animated=true;g.add(pivot);
  const mesh=B.box(pivot,[0,.022,.015],[.033,.065,.025],M.yellow,`${label} physical operating lever`,.006);mesh.userData.noBatch=true;
  this.controls.set(mesh,{model:this.model,action,label});this.switches.push({pivot,property});return mesh;
 }
 _panel(g){const B=this.parts,M=B.mats;
  buildVectorControllerEnclosure(B,g);
  const live=B.label(g,[0,.37,.088],[.81,.37],'',{live:true,display:true});this.readouts.push({type:'central',...live});
  const actions=[['master','ПИТАНИЕ','master'],['fan','ВОЗДУХ','fanCommand'],['scrubber','CO₂','scrubCommand'],['cooling','ОХЛАЖДЕНИЕ','coolCommand'],['oxygen','КИСЛОРОД','oxygenCommand'],['battery','РЕЗЕРВ','batteryConnected']];
  for(let i=0;i<actions.length;i++){const [action,label,property]=actions[i],x=-.27+(i%3)*.27,y=-.02-Math.floor(i/3)*.25;
   B.label(g,[x,y+.068,.088],[.24,.052],label);this._control(g,[x,y,.12],action,label,property);
  }
  B.pipe(g,[[-.30,-.43,.08],[-.30,-.43,.16],[.30,-.43,.16],[.30,-.43,.08]],.012,M.metal,'Two-foot service control handhold');
 }
 _air(g,id){const B=this.parts,M=B.mats;
  for(const x of [-.40,.40])B.box(g,[x,-.02,-.18],[.035,1.02,.35],M.paint,'Duct plenum closed side wall');
  for(const y of [-.51,.47])B.box(g,[0,y,-.18],[.78,.035,.35],M.paint,'Duct plenum returned header wall');
  for(const x of [-.26,.26]){const fit=id==='air-fan'?fittedFanPlenumBox(g,[x,-.02,-.348],[.28,.98,.025]):null;B.box(g,fit?.position||[x,-.02,-.348],fit?.size||[.28,.98,.025],M.paint,'Plenum backplate beside air manifold opening');}
  // Closed plenum is behind the intake, fan throat and protective grille, not over their visible faces.
  for(const x of [-.36,.36])B.box(g,[x,-.03,.006],[.035,.83,.028],M.dark,'Filter retaining side frame');
  for(const y of [-.43,.37])B.box(g,[0,y,.006],[.70,.035,.028],M.dark,'Filter retaining frame header');
  if(id==='gas-sampling'){
   B.box(g,[0,.0,.065],[.68,.62,.10],M.paint,'Gas sensor sample cell enclosure',.02);
   for(const x of [-.19,.19]){B.cylinder(g,[x,-.38,.045],.023,.06,M.steel,'Sample tube bulkhead connector','z');B.pipe(g,[[x,-.38,.045],[x,-.48,.045],[x,-.50,-.30]],.009,M.steel,'Sample line to air return');}
   const r=B.label(g,[0,.0,.12],[.63,.48],'',{live:true});this.readouts.push({type:'air',...r});return;
  }
  if(id==='air-fan'){
   const shroud=B.band(g,[0,-.03,.06],.22,.25,.08,M.metal,'Fan shroud with returned edges');shroud.rotation.x=Math.PI/2;
   const rotor=new T.Group();rotor.name='Actual ventilation impeller';rotor.position.set(0,-.03,.05);rotor.rotation.x=Math.PI/2;rotor.userData.animated=true;g.add(rotor);
   B.cylinder(rotor,[0,0,0],.065,.055,M.dark,'Impeller hub on motor shaft');
   for(let i=0;i<7;i++){const blade=B.box(rotor,[Math.sin(i*2*Math.PI/7)*.13,0,Math.cos(i*2*Math.PI/7)*.13],[.07,.018,.17],M.metal,'Pitched impeller blade',.008);blade.rotation.y=i*2*Math.PI/7;blade.rotation.z=.22;}
   this.fans.push(rotor);
  }
  for(let i=0;i<14;i++)B.box(g,[-.325+i*.05,-.03,.125],[.012,.72,.018],M.metal,'Protective intake grille bar');
  for(const y of [-.405,.345])B.box(g,[0,y,.125],[.70,.025,.024],M.metal,'Grille cross-member and retained edge');
  for(const x of [-.34,.34])B.box(g,[x,-.03,.11],[.025,.76,.05],M.rubber,'Filter edge seal');
  if(id==='air-intake')for(let i=0;i<30;i++)B.box(g,[-.30+i*.02,-.03,.045],[.008,.67,.02],M.cloth,'Pleated particulate filter medium');
 }
 _sorbent(g,index){const B=this.parts,M=B.mats;
  for(const x of [-.22,.22]){
   const canister=B.mesh(g,sorbentCanisterShell({lowerPort:true}),M.dark,'Insulated replaceable CO2 sorption canister');canister.position.set(x,-.06,-.12);
   for(const y of [-.27,.15])buildSorbentRetainingAssembly(B,g,x,y);
  }
  buildSorbentSelectorHousing(B,g);
  buildSorbentOutputCollector(B,g);
  const handle=B.pipe(g,[[-.29,-.05,.06],[-.29,-.05,.14],[.29,-.05,.14],[.29,-.05,.06]],.013,M.yellow,'Sorbent service retaining handle');handle.userData.noBatch=true;
  this.controls.set(handle,{model:this.model,action:index?'sorbent-b':'sorbent-a',label:`Заменить кассету CO₂ ${index?'Б':'А'}`});
  B.pipe(g,SORBENT_SELECTOR_SHAFT,.010,M.steel,'Bed selector mechanical extension shaft',{precise:true});
  buildSorbentShaftBearings(B,g);
  this._control(g,[.40,.30,.10],index?'bed-b':'bed-a',`Включить кассету CO₂ ${index?'Б':'А'}`,()=>index?this.model.bedValve.position:1-this.model.bedValve.position,{selectorHousing:true});
  const r=B.label(g,[-.08,-.64,.011],[.46,.10],'',{live:true});this.readouts.push({type:'bed',index,...r});
 }
 _exchanger(g,id){const B=this.parts,M=B.mats;
  B.box(g,[0,.02,-.20],[.76,1.02,.22],M.dark,'Sealed plate heat exchanger body',.02);
  for(let i=0;i<25;i++)B.box(g,[-.34+i*.028,.02,-.045],[.012,.92,.10],M.metal,'Bonded heat transfer fin');
  for(const y of [-.47,.51])B.box(g,[0,y,-.05],[.78,.045,.12],M.steel,'Heat exchanger sealed header');
  for(const x of [-.30,.30]){B.pipe(g,[[x,-.49,-.05],[x,-.60,-.05],[x,-.64,-.31]],.020,x<0?M.blue:M.warm,'Coolant inlet/return to header');B.band(g,[x,-.56,-.05],.021,.029,.025,M.dark,'Hose coupling lock collar');}
  if(id==='condenser'){B.box(g,[0,-.70,-.08],[.62,.10,.20],M.paint,'Condensate collection separator');B.pipe(g,condenserDrainRoute(g),.010,M.steel,'Condensate drain to water recovery',{precise:true});}
 }
 _pumps(g){const B=this.parts,M=B.mats;
  for(const y of [-.28,.28]){
   B.cylinder(g,[0,y,-.08],.16,.55,M.dark,'Sealed coolant pump and motor','x');B.cylinder(g,[-.31,y,-.08],.18,.08,M.paint,'Volute pump casing','x');
   for(const x of [-.2,.2])B.box(g,[x,y-.18,-.20],[.08,.06,.24],M.rubber,'Pump vibration isolator to support bracket');
   for(const x of [-.34,.32]){if(y<0)B.pipe(g,[[x,y,-.08],[x,y-.12,.0],[x,-.64,-.31]],.024,M.steel,'Working coolant pump feed/return');else B.cylinder(g,[x,y,-.08],.03,.035,M.paint,'Sealed transit cap on spare pump','x');}
  }
  B.box(g,[0,.55,.06],[.73,.10,.018],M.paint,'Pump identification board');for(const x of [-.32,.32])B.box(g,[x,.55,-.16],[.04,.08,.43],M.metal,'Pump board mounting bracket');
  B.label(g,[0,.55,.070],[.7,.08],'Рабочий насос · запас изолирован');
 }
 _tank(g,id){const B=this.parts,M=B.mats,r=id==='coolant-accumulator'?.18:.19;
  B.vessel(g,[0,-.02,-.12],r,.84,id==='hydrogen-storage'?M.paint:M.steel,'Closed diaphragm or gas storage vessel');
  for(const y of [-.26,.22]){const strap=B.band(g,[0,y,-.12],r,r+.014,.035,M.dark,'Pressure vessel strap');const foot=accumulatorVesselFoot(g,strap,y);B.box(g,foot.position,foot.size,M.metal,'Vessel mounting foot');}
  B.cylinder(g,[0,-.66,-.12],.03,.12,M.steel,'Tank withdrawal and isolation stem');B.pipe(g,[[0,-.70,-.12],[.35,-.70,-.12],id==='coolant-accumulator'?accumulatorFeedthrough(g):lowerTankFeedthrough(g)],.015,M.steel,'Tank connection to fixed manifold');
  B.box(g,[0,.5,.05],[.72,.17,.05],M.paint,'Closed vessel readout bezel');for(const x of [-.32,.32])B.box(g,[x,.5,-.145],[.04,.12,.39],M.metal,'Readout bracket clearing the pressure vessel');
  const rdo=B.label(g,[0,.5,.08],[.67,.13],'',{live:true});this.readouts.push({type:id,...rdo});
 }
 _reserve(g){const B=this.parts,M=B.mats;
  for(const {x,y,portY} of RESERVE_BAG_PORTS){
   B.box(g,[x,y,-.29],[.39,.52,.10],M.metal,'Water bag supporting cradle',.02);
   const bag=B.box(g,[x,y,-.16],[.32,.44,.18],M.cloth,'Retained 10 kg reserve water bag',.045);this.bags.push(bag);
   for(const yy of [-.13,.13])B.box(g,[x,y+yy,-.055],[.35,.035,.025],M.dark,'Water bag restraint webbing');
   B.pipe(g,[[x,y-.22,-.16],[x,portY,-.16],[.412,portY,-.16]],.008,M.steel,'Reserve bag self-sealing feed hose',{precise:true});
  }
  buildReserveWaterCollector(B,g);
  const key=B.cylinder(g,[.33,-.69,.04],.035,.09,M.yellow,'Reserve transfer isolation control','z');key.userData.noBatch=true;this.controls.set(key,{model:this.model,action:'refill',label:'Перекачать резерв в WR-01'});
  B.box(g,[-.05,-.66,-.16],[.60,.18,.39],M.paint,'Reserve transfer monitor enclosure attached to backplane');
  const r=B.label(g,[-.05,-.66,.04],[.56,.14],'',{live:true});this.readouts.push({type:'reserve',...r});
 }
 _oxygen(g,id){const B=this.parts,M=B.mats;
  if(id==='electrolyser'){
   for(let i=0;i<22;i++)B.mesh(g,electrolysisSeparatorPlate(),i%2?M.dark:M.metal,'Electrolysis stack cell separator plate').position.set(-.33+i*.031,-.03,-.12);
   buildElectrolysisStackClosure(B,g);
   for(const y of [-.34,.28])for(const z of [-.25,.01])B.cylinder(g,[0,y,z],.012,.86,M.steel,'Cell stack tie rod','x');
   buildElectrolysisStackMounts(B,g);
   buildElectrolysisRailAnchors(B,g);
  }else if(id==='gas-separator'){
   for(const x of [-.23,.23]){B.vessel(g,[x,0,-.12],.12,.7,M.steel,'Membrane gas-liquid separator');for(const y of [-.2,.2]){B.band(g,[x,y,-.12],.12,.132,.03,M.dark,'Separator support strap');B.box(g,[x,y,-.30],[.06,.04,.12],M.metal,'Separator support to rear panel');}}
  }else{
   B.box(g,[0,.10,-.15],[.74,.7,.28],M.paint,'Oxygen regulator and non-return valve block',.02);
   for(const x of [-.24,0,.24])B.cylinder(g,[x,.10,.035],.07,.10,M.steel,'Regulator sealed diaphragm cover','z');
   B.pipe(g,[[-.28,-.4,-.1],[-.28,-.25,-.1],[.28,-.25,-.1],[.28,-.4,-.1]],.018,M.steel,'Regulated oxygen manifold');
  }
  for(const x of [-.30,.30])B.pipe(g,[[x,-.52,-.10],[x,-.67,-.10],[x,-.73,-.31]],.014,x<0?M.blue:M.steel,'Segregated water and gas connection');
 }
 _power(g,id){const B=this.parts,M=B.mats;
  if(id==='battery'){
   for(const y of [-.36,.23]){B.box(g,[0,y,-.13],[.80,.51,.38],M.dark,'Bolted finite-capacity UPS battery cassette',.025);B.box(g,[0,y,-.325],[.84,.53,.025],M.metal,'Battery cold plate');for(const x of [-.31,.31])B.box(g,[x,y,.072],[.035,.46,.02],M.metal,'Battery cassette restraint bar');}
   B.box(g,[0,.55,-.15],[.76,.10,.44],M.paint,'UPS charge monitor enclosure to backplane');
   const r=B.label(g,[0,.55,.075],[.72,.09],'',{live:true});this.readouts.push({type:'battery',...r});
  }else{
   B.box(g,[0,-.03,-.14],[.85,1.03,.36],M.paint,'Power contactor and fused distribution enclosure',.025);
   for(const x of [-.26,0,.26]){B.box(g,[x,-.05,.06],[.17,.56,.035],M.dark,'Touch-safe replaceable distribution fuse cover');B.cylinder(g,[x,-.38,.015],.025,.06,M.rubber,'Cable gland','z');}
   B.label(g,[0,.38,.051],[.73,.12],'120 В · контактор · предохранители');
  }
 }
 _spares(g){const B=this.parts,M=B.mats;
  for(let set=0;set<2;set++){
   const sg=new T.Group();sg.name=`Finite spare filter set ${set+1}`;sg.userData.animated=true;g.add(sg);this.spareSets.push(sg);
   for(let j=0;j<2;j++){const x=-.31+(set*2+j)*.205;B.vessel(sg,[x,-.03,-.11],.09,.60,M.steel,'Fresh sealed water cartridge');for(const y of [-.25,.19])B.band(sg,[x,y,-.11],.09,.104,.03,M.dark,'Captive spare cartridge retaining clip');const fit=passiveMountingBox(g,[x,-.40,-.11],[.18,.06,.25]);B.box(g,fit.position,fit.size,M.paint,'Spare cartridge base pocket');}
  }
  B.box(g,[0,-.59,-.12],[.78,.22,.32],M.cloth,'Closed return sleeve for used filter kits',.02);
  B.box(g,[0,-.58,.042],[.72,.19,.014],M.paint,'Return sleeve retained inventory tag');
  const r=B.label(g,[0,-.58,.05],[.7,.18],'',{live:true});this.readouts.push({type:'spares',...r});
 }
 _bench(g){const B=this.parts,M=B.mats;
  B.box(g,[0,-.12,-.15],[.85,.78,.20],M.paint,'Fixed service workplate with retained edges',.02);
  for(const x of [-.38,.38])B.box(g,[x,-.12,-.02],[.035,.75,.08],M.metal,'Workplate perimeter restraint');
  for(const y of [-.43,.19])B.pipe(g,[[-.34,y,.03],[-.34,y,.10],[.34,y,.10],[.34,y,.03]],.012,M.dark,'Workpiece retaining cross strap');
  B.box(g,[0,-.63,-.06],[.78,.19,.25],M.cloth,'Tool capture pouch below workplate',.04);
  B.box(g,[0,.44,.052],[.80,.16,.016],M.paint,'Service workplate procedure board');for(const x of [-.32,.32]){const fit=passiveMountingBox(g,[x,.44,-.155],[.04,.10,.40],{frontPartName:'Service workplate procedure board'});B.box(g,fit.position,fit.size,M.metal,'Procedure board bracket to rear panel');}
  buildPassivePadStandoffs(B,g,'Fixed service workplate with retained edges',[[-.34,-.38],[.34,-.38],[-.34,.14],[.34,.14]]);
  B.label(g,[0,.44,.061],[.78,.14],'Зона фиксации заменяемого блока\nПроход сохранять свободным');
 }
 _tools(g){const B=this.parts,M=B.mats;
  B.box(g,[0,0,-.20],[.85,1.05,.18],M.cloth,'Tool retention pad',.025);
  for(const [i,len] of [[0,.42],[1,.35],[2,.29],[3,.23]]){const x=-.30+i*.20;
   B.box(g,[x,-.15,-.07],[.06,len,.05],M.dark,'Insulated service tool grip',.012);B.cylinder(g,[x,-.15+len/2+.08,-.07],.012,.16,M.steel,'Captive service tool shaft');
   for(const y of [-.20,-.03])B.box(g,[x,y,-.025],[.10,.035,.02],M.metal,'Tool retention clip to padded panel');
  }
  B.box(g,[0,-.52,-.11],[.75,.13,.20],M.paint,'Retained small-parts tray',.015);
  buildPassivePadStandoffs(B,g,'Tool retention pad',[[-.34,-.35],[.34,-.35],[-.34,.35],[.34,.35]]);
 }
 _utilityBay(g,id,i,wall){const B=this.parts,M=B.mats;
  // Actual continuous utility routes are behind these removable closed panels, not empty lockers.
  B.box(g,[0,0,wall==='deck'?-.305:-.38],[1.035,1.64,.026],M.paint,'Closed removable utility access panel');
  for(const y of [-.77,.77])B.box(g,[0,y,wall==='deck'?-.33:-.40],[1.04,.05,.035],M.metal,'Access panel support rail');
  if(wall==='overhead'){
   for(const y of [-.18,.18]){const geometry=overheadAirTapGeometry(g,i,Math.sign(y));if(geometry){const wall=B.mesh(g,geometry,M.paint,'Air distribution duct side wall');wall.position.set(0,y,-.22);}else B.box(g,[0,y,-.22],[1.05,.012,.25],M.paint,'Air distribution duct side wall');}
   for(const z of [-.345,-.095])B.box(g,[0,0,z],[1.05,.36,.012],M.paint,'Air distribution duct returned skin');
   for(const x of [-.48,.48])B.box(g,[x,0,-.22],[.035,.39,.28],M.metal,'Duct flange supported on structural frame');
   for(const y of [-.52,.52])B.box(g,[0,y,-.27],[1.05,.12,.09],M.dark,'Covered segregated power/data cable tray');
  }else if(i<4){
   const sizes=[[.46,.32,.22],[.48,.36,.23],[.52,.31,.22],[.45,.37,.24]],p=[0,0,-.16];
   const spare=B.box(g,p,sizes[i],M.dark,['Spare coolant pump cassette','Spare valve block in transit cradle','Sealed sorbent refill kit A','Sealed sorbent refill kit B'][i],.025);if(i>=2){spare.userData.noBatch=true;this.sorbentKits.push(spare);}
   for(const x of [-.20,.20])B.box(g,[x,0,-.025],[.035,.44,.026],M.metal,'Service spare tiedown to floor rail');
   for(const x of [-.20,.20])for(const y of [-.22,.22])B.box(g,[x,y,-.16],[.035,.03,.27],M.metal,'Spare retention strap foot to deck panel');
   for(const x of [-.16,.16])B.box(g,[x,0,-.28],[.06,.23,.025],M.rubber,'Spare case vibration foot');
   B.label(g,[0,0,-.16+sizes[i][2]/2+.001],[.33,.17],['Насос · запас 1','Клапаны · запас 1','Сорбент · комплект 1','Сорбент · комплект 2'][i]);
   this._solid(g,[0,0,-.16],[.29,.25,.15],'mounted floor spare');
  }else B.label(g,[0,0,-.291],[.50,.07],i===4?'Подача воды · доступ':i<10?'Жидкостные линии · доступ':'Теплошина · доступ');
 }
 _connections(g,system){if(system==='structure')return;const B=this.parts,M=B.mats;
  // Separate keyed electrical and fluid interfaces; never reuse a coolant rail as a water pipe.
  const id=g.userData.bay.id,wall=g.userData.bay.wall;
  const port=(name,p,route,r=.012,material=M.steel)=>{
   if(id==='reserve-water'&&name==='raw-water')reserveRawUnion(B,g,p,r*1.8,.045);
   else B.cylinder(g,p,r*1.8,.045,M.dark,`${name} sealed bulkhead union`,'z');
   const world=new T.Vector3(...p).applyMatrix4(g.matrix),end=route(world);
   this.connections.push({assembly:g.userData.assembly.id,circuit:name,from:world.toArray(),to:end,localPort:p});
   g.userData.feedthroughs.push({x:p[0],y:p[1],r:r+.005});
  };
  g.updateMatrix();
  if(!['reserve-water','coolant-accumulator','hydrogen-storage','oxygen-storage'].includes(id)){
   for(let j=0;j<2;j++)port(j?'data':'power',[-.38+j*.76,id==='system-control'?VECTOR_CONTROLLER_FEED_Y:.61,-.335],w=>[w.x,-7.12+j*.055,wall==='port'?-.92:.92],.01,M.rubber);
  }
  if(id==='system-control')buildVectorControllerFeedSeats(B,g);
  if(['coolant-pump','heat-exchanger','condenser','electrolyser','battery'].includes(id))for(let j=0;j<2;j++)
   port(j?'coolant-return':'coolant-feed',[-.30+j*.6,-.64,-.31],w=>[w.x,COOLANT_HEADER_Y-j*COOLANT_HEADER_SPACING,wall==='port'?-.99:.99]);
  if(id==='coolant-accumulator')port('coolant-feed',accumulatorFeedthrough(g),w=>[w.x,COOLANT_HEADER_Y,.99]);
  if(id==='reserve-water')port('raw-water',[...RESERVE_RAW_PORT],w=>[w.x,-8.85,1.30]);
  if(id==='electrolyser')port('clean-water',[-.30,-.73,-.31],w=>[w.x,-8.85,1.36]);
  if(id==='condenser')port('condensate',condenserDrainPort(g),w=>[w.x,-8.85,1.30]);
  if(['electrolyser','gas-separator'].includes(id))for(let j=0;j<2;j++)
   port(j?'hydrogen':'oxygen',[-.25+j*.5,-.52,-.31],w=>[w.x,-8.72-j*.06,1.42+j*.06]);
  if(['oxygen-storage','gas-distribution','hydrogen-storage'].includes(id)){
   const hydrogen=id==='hydrogen-storage';port(hydrogen?'hydrogen':'oxygen',lowerTankFeedthrough(g),w=>[w.x,hydrogen?-8.78:-8.72,hydrogen?1.48:1.42]);
  }
 }
 _trunks(){const B=this.parts,M=B.mats,g=B.assembly('vector-trunks','Connected service distribution routes','structure',new T.Matrix4());
  const line=(name,a,b,r,material)=>B.pipe(g,[a,b],r,material,name);
  // Closed routes lie behind retained equipment, outside the unobstructed crew volume.
  for(const z of [-.92,.92])for(let j=0;j<2;j++)line(j?'Data loom':'120 V power loom',[20.55,-7.12+j*.055,z],[33.45,-7.12+j*.055,z],.012,M.rubber);
  for(const z of [-.99,.99])for(let j=0;j<2;j++)line(j?'Coolant return':'Coolant supply',[20.55,COOLANT_HEADER_Y-j*COOLANT_HEADER_SPACING,z],[33.45,COOLANT_HEADER_Y-j*COOLANT_HEADER_SPACING,z],.014,j?M.warm:M.blue);
  for(const [name,y,z,x0,x1] of [['Raw water',-8.85,1.30,25.0,27],['Clean water',-8.85,1.36,26.3,28.9],['Oxygen',-8.72,1.42,28.0,33.2],['Hydrogen',-8.78,1.48,28.0,31.2]]){
   line(name+' segregated distribution tube',[x0,y,z],[x1,y,z],.010,M.steel);
   for(const x of [x0,x1])B.cylinder(g,[x,y,z],.015,.04,M.dark,name+' capped header end','x');
  }
  for(const c of this.connections){
   const a=c.from,b=c.to,wall=a[2]<0?-1:1,back=wall*1.55;
   const mountedBay=this.group.children.find(o=>o.userData.assembly?.id===c.assembly),fittedCable=mountedBay?.userData.fitMountingPanel&&['power','data'].includes(c.circuit);
   // Condensate crosses under the floor forward of the observation window; no hose spans the window well.
   const shallowGas=['oxygen','hydrogen'].includes(c.circuit)&&(Math.abs(a[1]-b[1])<.05||!!mountedBay?.userData.lowerTankFeedthrough);
   // Near-height headers need a gentle run, not two impossible tight reversed elbows.
   const points=fittedCable?(mountedBay.userData.bay.id==='gas-distribution'?gasRegulatorCableRoute(mountedBay,c.localPort,b,back):fanElectricalCableRoute(mountedBay,c.localPort,b,back)):shallowGas?[a,[a[0],a[1],(a[2]+b[2])/2],b]:c.circuit==='condensate'?condenserDrainRearRoute(a,b):
    [a,[a[0],a[1],back],[a[0],b[1],back],b];
   B.pipe(g,points,c.circuit==='power'||c.circuit==='data'?.010:.012,c.circuit==='power'||c.circuit==='data'?M.rubber:M.steel,`${c.circuit} branch: ${c.assembly}`,shallowGas||fittedCable||c.circuit==='condensate'?{precise:true}:undefined);
   if(shallowGas){
    const bay=this.group.children.find(o=>o.userData.assembly?.id===c.assembly),plate=bay?.userData.backplate,depth=.085;
    if(!plate)throw new Error('Shallow gas clamp requires its actual mounted backplate');
    bay.updateMatrix();plate.updateMatrix();plate.geometry.computeBoundingBox();const bounds=plate.geometry.boundingBox.clone().applyMatrix4(bay.matrix.clone().multiply(plate.matrix)),collarEnds=[-1,1].map(sign=>new T.Vector3(c.localPort[0],c.localPort[1],SERVICE_COLLAR.centreZ+sign*SERVICE_COLLAR.lengthM/2).applyMatrix4(bay.matrix).z),rear=wall>0?Math.max(bounds.max.z,...collarEnds):Math.min(bounds.min.z,...collarEnds);
    const clamp=B.mesh(g,portedPlate(.045,.055,depth,[{x:0,y:0,r:.018}],{radius:0}),M.metal,'Service branch clamp at sealed rear penetration');clamp.position.set(a[0],a[1],rear+wall*(depth/2+(bay.userData.fitMountingPanel?FAN_PORT_WASHER_M:0)));
   }
   else if(mountedBay?.userData.fitMountingPanel){const plate=mountedBay.userData.backplate;plate.updateMatrix();plate.geometry.computeBoundingBox();const rear=plate.geometry.boundingBox.clone().applyMatrix4(mountedBay.matrix.clone().multiply(plate.matrix)),face=(wall<0?rear.min.z:rear.max.z)+wall*FAN_PORT_WASHER_M,clamp=B.mesh(g,portedPlate(.045,.055,.085,[{x:0,y:0,r:.0125}],{radius:0}),M.metal,'Service branch clamp at sealed rear penetration');clamp.position.set(a[0],a[1],face+wall*.085/2);}
   else B.box(g,[a[0],a[1],wall*1.24],[.045,.055,.085],M.metal,'Service branch clamp at sealed rear penetration');
  }
  // Real fill/draw ports extend the existing WR vessels; their lower fittings still feed the processor.
  for(const [name,x,y,z,side,end] of [['raw-water',26.795,-7.67,.96,26.99,[26.99,-8.85,1.30]],['clean-water',26.475,-7.605,.96,26.30,[26.30,-8.85,1.36]]]){
   B.cylinder(g,[x,y+.025,z],.018,.05,M.steel,`${name} tank top union`);
   B.pipe(g,[[x,y+.05,z],[side,y+.05,z],[side,-8.85,z],end],.010,M.steel,`${name} tank branch outside vessel envelope`);
   this.connections.push({assembly:'WR-01 vessels',circuit:name,from:[x,y,z],to:end});
  }
  // Process air stays separate from fluids and electrical harnesses. Two bed branches join at actual valve blocks.
  const air=(name,points,options)=>B.pipe(g,points,.045,M.paint,name,options);
  for(const bay of this.group.children){const id=bay.userData.bay?.id;if(!id)continue;const holes=bay.userData.feedthroughs;if(!holes)continue;
   if(['air-intake','air-fan','air-return'].includes(id))holes.push({x:0,y:0,r:.052});
   if(id==='air-return'){holes.push({...RETURN_OXYGEN_PORT});buildOxygenReturnSupport(B,bay);}
   if(id==='condenser')holes.push({x:0,y:.2,r:.052},{x:0,y:-.2,r:.052});
   if(id==='air-fan')holes.push({x:0,y:-.25,r:.052});
   if(id.startsWith('co2-bed'))holes.push({x:0,y:.55,r:.052},{x:0,y:-.62,r:.052});
  }
  air('Intake to fan rear plenum',[[21.225,-8,-1.18],[21.225,-8,-1.35],[21.225,-7.65,-1.40],[22.275,-7.65,-1.40],[22.275,-8,-1.35],[22.275,-8,-1.18]],{precise:true,bendLimit:.135});
  buildSorbentFeedManifolds(B,this.group.children.filter(b=>b.userData.bay?.wall==='port'));
  buildCondenserReturnManifolds(B,this.group.children.filter(b=>b.userData.bay?.wall==='port'));
  air('Dry-air outlet into overhead distribution duct',[[25.425,-8.2,-1.17],[25.425,-8.2,-1.35],[25.425,-7.65,-1.65],[25.425,OVERHEAD_AIR_Y,-1.65],[25.425,OVERHEAD_AIR_Y,0]],{precise:true,bendLimit:.135});
  air('Overhead duct to return diffuser',[[21.225,OVERHEAD_AIR_Y,0],[21.225,OVERHEAD_AIR_Y,1.65],[21.225,-8,1.65],[21.225,-8,1.18]],{precise:true,bendLimit:.135});
  for(const x of [20.7,33.3])B.box(g,[x,-6.95,0],[.025,.25,.36],M.dark,'Closed air duct terminal');
  const oxygenReturnX=21.225+RETURN_OXYGEN_OFFSET;
  B.pipe(g,[[33.1,-8.72,1.42],[33.1,-7.65,1.65],[oxygenReturnX,-7.65,1.65],[oxygenReturnX,-8,1.65],[oxygenReturnX,-8,1.18]],.010,M.steel,'Regulated oxygen injection into air return',{precise:true});
  for(const x of [20.55,33.45])for(const z of [-.92,.92])for(const y of [-7.10,-8.99])B.box(g,[x,y,z],[.09,.20,.13],M.dark,'Sealed end bulkhead service feedthrough');
  for(let i=0;i<12;i++)for(const side of [-1,1]){const x=21.225+i*1.05;
   B.box(g,[x,-7.13,side*.92],[.045,.12,.07],M.metal,'Upper trunk saddle on frame');buildCoolantHeaderClamp(B,g,x,side);
   for(const y of [-7.45,-8.62]){if(side===-1&&(y===-8.62&&i>=1&&i<=3||y===-7.45&&i>=2&&i<=4))continue;B.box(g,[x,y,side*1.43],[.045,.12,.09],M.dark,'Process line saddle on rear structural standoff');}
  }
 }
 _loadPaths(){const B=this.parts,M=B.mats,g=B.assembly('vector-load-path','Rack-to-pressure-frame load paths','structure',new T.Matrix4());
  const strut=(a,b,r,name)=>{const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);const m=B.cylinder(g,av.clone().add(bv).multiplyScalar(.5).toArray(),r,d.length(),M.metal,name);m.quaternion.setFromUnitVectors(Y,d.normalize());return m;};
  const angles=[];for(const y of [-.76,.76])for(const z of [-1.235,1.235])angles.push(Math.atan2(y,z));for(const y of [-1.235,1.235])for(const z of [-.76,.76])angles.push(Math.atan2(y,z));
  const ringX=[20.65,22.75,24.85,26.40,27.60,29.15,31.25,33.35];
  for(const x of ringX){
   const ring=B.mesh(g,new T.TorusGeometry(2.425,.025,8,96),M.metal,'Closed pressure-frame ring clear of window');ring.position.set(x,-8,0);ring.rotation.y=Math.PI/2;
   for(const angle of angles){const y=Math.sin(angle),z=Math.cos(angle);strut([x,-8+y*2.425,z*2.425],[x,-8+y*2.48,z*2.48],.035,'Pressure liner clip foot on structural ring');}
  }
  for(const angle of angles){const y=Math.sin(angle)*2.425,z=Math.cos(angle)*2.425;strut([20.55,-8+y,z],[33.45,-8+y,z],.025,'Continuous rack load stringer');}
  const wr=this.waterSystem.rack;if(wr){wr.group.updateMatrix();for(const slot of [0,1.05])for(const x of [-.475,.475])for(const y of [-.77,.77]){
   const p=new T.Vector3(slot+x,y,-.465).applyMatrix4(wr.group.matrix),d=new T.Vector3(0,p.y+8,p.z).normalize().multiplyScalar(2.425);strut(p.toArray(),[p.x,-8+d.y,d.z],.022,'WR-01 load strut from mounting rail to hull frame');
  }}
  for(const bay of this.group.children){if(!bay.userData.backplate)continue;bay.updateMatrix();
   for(const x of [-.45,.45])for(const y of [-.76,.76]){
    const p=new T.Vector3(x,y,-.405).applyMatrix4(bay.matrix),radial=new T.Vector3(0,p.y+8,p.z).normalize().multiplyScalar(2.425),end=[p.x,-8+radial.y,radial.z];
    strut(p.toArray(),end,.022,'Rack attachment strut to hull-frame stringer');
   }
  }
 }
 update(dt){
  const m=this.model,w=this.waterSystem.model;
  for(const f of this.fans)f.rotation.y=(f.rotation.y+dt*m.fan.position*12)% (Math.PI*2);
  for(const s of this.switches){const value=typeof s.property==='function'?s.property():m[s.property];s.pivot.rotation.x=.35-.70*Number(value);}
  for(let i=0;i<this.spareSets.length;i++)this.spareSets[i].visible=i<w.filterStock;
  for(let i=0;i<this.sorbentKits.length;i++)this.sorbentKits[i].visible=i<m.sorbentStock;
  if(m.timeS-this._labelAt<.5)return;this._labelAt=m.timeS;
  for(const r of this.readouts){let lines;
   switch(r.type){
    case 'central':lines=[`${m.busLive?'ШИНА ВКЛ':'НЕТ ПИТАНИЯ'} · ${m.busVoltage.toFixed(0)} В · ${m.loadW.toFixed(0)} Вт`,
     `Воздух ${(m.fan.position*100).toFixed(0)}% · CO₂ ${m.co2MmHg.toFixed(2)} мм рт.ст.`,
     `O₂ ${m.oxygenPercent.toFixed(2)}% · ${m.temperatureC.toFixed(1)} °C · RH ${m.humidityPercent.toFixed(0)}%`,
     `Вода ${w.productKg.toFixed(2)} кг · ${(m.loadJ/3.6e6).toFixed(3)} кВт·ч`,
     `Вентилятор ${(m.fanRunS/3600).toFixed(2)} ч · холод ${m.coolantC.toFixed(1)} °C`];break;
    case 'air':lines=[`ДАВЛЕНИЕ ${m.pressureKpa.toFixed(2)} кПа`,`O₂ ${m.oxygenPercent.toFixed(2)}%`,`CO₂ ${m.co2MmHg.toFixed(2)} мм рт.ст.`,`ВЛАЖНОСТЬ ${m.humidityPercent.toFixed(1)}%`];break;
    case 'bed':lines=[`${m.bedValve.moving?'ПЕРЕКЛЮЧЕНИЕ':!m.scrubCommand?'ОЧИСТКА ВЫКЛ':r.index===m.activeBed?'В РАБОТЕ':'РЕЗЕРВ'} · CO₂ ${m.bedLoadKg[r.index].toFixed(3)} / 2 кг`];break;
    case 'coolant-accumulator':lines=[`Контур ${m.coolantC.toFixed(1)} °C · отвод ${m.coolingW.toFixed(0)} Вт`];break;
    case 'oxygen-storage':lines=[`O₂ ${m.oxygenStoreKg.toFixed(3)} / 2 кг`,`${m.oxygenStoreKpa.toFixed(0)} кПа · регулятор`];break;
    case 'hydrogen-storage':lines=[`H₂ ${m.hydrogenKg.toFixed(3)} / 0,1 кг`,`${m.hydrogenStoreKpa.toFixed(0)} кПа`];break;
    case 'battery':lines=[`Резерв ${(m.batteryJ/3.6e6).toFixed(2)} / ${(m.batteryCapacityJ/3.6e6).toFixed(2)} кВт·ч`];break;
    case 'reserve':lines=[`Резерв ${m.reserveWaterKg.toFixed(2)} кг`,m.refillCommand?'ПЕРЕКАЧКА':'E — клапан справа'];break;
    case 'spares':lines=[`Новые комплекты: ${w.filterStock}`,`Возвращённые: ${w.usedFilters}`];break;
   }
   if(r.draw)r.draw(m.busLive?(lines||[]):[],m.busLive);
  }
 }
 dispose(){this.parts.dispose();}
}
