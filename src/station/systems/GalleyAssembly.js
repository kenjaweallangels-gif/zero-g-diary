import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {batchStatic,atlasDecals} from '../../core/StaticBatcher.js';
import {cloneMaterial} from '../../core/Materials.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {formedCover} from './FormedCover.js';
import {buildGalleyFrame} from './GalleyFrame.js';
import {buildGalleyUtilities} from './GalleyUtilities.js';
import {GALLEY_UTILITY as U} from './GalleyUtilityLayout.js';
import {portedPlate} from './PortedPlate.js';
import {HeaterCoil,buildHeaterSupports} from './GalleyHeater.js';
import {buildSealedGalleyCommand,GALLEY_COMMAND} from './SealedGalleyCommand.js';
import {panelBolt,roundedPanel,rectangularRing} from './GalleyPanelMounts.js';
import {GALLEY_READOUTS,readoutPanelBores,readoutFeedCutout,buildGalleyReadout} from './GalleyReadoutFront.js';
const LABELS={power:'Питание камбуза',hot:'Нагрев воды',temperature:'Комнатная / горячая вода',fill:'Начать / остановить дозирование',
 light:'Рабочий свет',drink:'Установить пакет напитка',meal:'Установить пакет еды',lid:'Открыть / закрыть подогреватель',warm:'Начать / остановить подогрев',
 'place-warmer':'Закрепить пакет в подогревателе',take:'Забрать подготовленный пакет',supply:'Пополнить резерв от ВЕКТОРА'};

/** Authored two-bay microgravity galley, metres, front +Z. No decorative instruments.
 * The coil/retained-package interface follows the PWD hardware class, not a replica/certified design.
 * Internal insulation, fittings, heaters and load paths exist behind opaque removable skins. */
export class GalleyAssembly {
 constructor(ctx,model,{batch=true}={}){
  this.ctx=ctx;this.model=model;this.parts=new ServiceParts(ctx,{name:'MERIDIAN GALLEY'});this.group=this.parts.root;
  // Reference conductor F0 in linear RGB (Epic PBR metal table); roughness remains an authored satin finish.
  // This is not a measurement of a flight alloy or a colour picked from the differently lit NASA photograph.
  const aluminium=new T.Color().setRGB(.913,.921,.925,T.LinearSRGBColorSpace);
  for(const [key,name,options] of [
   ['paint','cleanable powder-coated covers',{family:'paint',color:0xd5d7d1,roughness:.52}],
   ['metal','satin aluminium rails',{family:'metal',color:aluminium,roughness:.34}],
   ['steel','stainless fluid hardware',{family:'metal',color:0xc2c7c9,roughness:.29}],
   // Neutral dielectric finishes; these authored values are not sampled BRDFs from NASA photos.
   ['rubber','elastomer seals',{family:'rubber',color:0x30312f,roughness:.68,profile:{strength:.6,roughness:.45}}],
   ['button','moulded command caps',{family:'plastic',color:0x626968,roughness:.36,profile:{strength:.7,roughness:.5}}],
   ['pcb','controller circuit laminate',{family:'plastic',color:0x254c3b,roughness:.64,profile:{strength:.3,roughness:.3}}],
  ]){const material=manufacturedSurface(ctx,`MERIDIAN GALLEY ${name}`,options);this.parts.mats[key]=material;this.parts.materials.add(material);}
  this.targets=new Map();this.controls=[];this.commandInstallations=[];this.readoutModules=[];this.carrierMounts=[];this.readouts=[];this._labelAt=-Infinity;this._readoutPowered=null;this._packetPosition=new T.Vector3();
  const B=this.parts,M=B.mats,g=this.bay=B.assembly('meridian-galley','Дозатор, подогреватель и запас пакетов','galley',null,
   {mounting:'Four captured rail shoes, closed cross-frame, bulkhead supply/return',serviceAccess:'Local isolation, retained covers; no access through the heater',role:'Food preparation in sealed packages'});
  buildGalleyFrame(B,g);
  for(const x of [-.525,.525]){
   for(const y of [-.72,.7]){B.box(g,[x,y,-.36],[.16,.08,.09],M.metal,'Appliance load saddle to returned backplane');B.cylinder(g,[x,y,-.30],.009,.025,M.steel,'Captive appliance mount screw','z');}
   for(const sx of [-1,1])B.box(g,[x+sx*.45,-.65,-.18],[.022,.24,.32],M.paint,'Food cassette returned side wall');
   for(const y of [-.77,-.53]){
    if(x>0&&y>-.6){const roof=B.mesh(g,portedPlate(.92,.32,.022,[{x:-.025,y:.152,r:.0045}]),M.paint,'Food cassette roof with actual bladder outlet port');roof.position.set(x,y,-.18);roof.rotation.x=-Math.PI/2;}
    else B.box(g,[x,y,-.18],[.92,.022,.32],M.paint,'Closed food cassette shelf');
   }
   const inlet=x>0?U.waterInlet:U.powerInlet,back=B.mesh(g,portedPlate(.92,.24,.016,[{x:inlet.x-x,y:inlet.y+.65,r:inlet.r}]),M.paint,'Food cassette retained rear wall with actual bulkhead bore');back.position.set(x,-.65,-.345);
   const mountPorts=[-1,1].flatMap(sx=>[-1,1].map(sy=>({x:sx*.405,y:sy*.080,r:.00225})));
   this._cover(g,[x,-.65,-.006],[.92,.24,.018],M.paint,'Food cassette captive thin-sheet access face',{ports:mountPorts});
   const ports=(x<0?[-.78,-.29]:[.53]).map(px=>({x:px-x,y:0,r:GALLEY_COMMAND.portRadius}));
   this._cover(g,[x,-.65,.027],[.86,.21,.048],M.dark,'Returned cassette command carrier with actual command and tie bores',{radius:.008,ports:[...ports,...mountPorts]});
   for(const p of mountPorts)this.carrierMounts.push(panelBolt(B,g,x+p.x,-.65+p.y,{front:.051,rear:.001,spacerBack:.003,spacerFront:.049,name:'Cassette command carrier'}));
  }
  this._dispenser(g);this._warmer(g);this._packet(g);this._stores(g);this.utilities=buildGalleyUtilities(B,g);
  this._button(g,[.20,.17,.112],'power','ПИТ.');this._button(g,[.49,.17,.112],'hot','НАГРЕВ');this._button(g,[.79,.17,.112],'temperature','ХОЛ/ГОР');
  this._button(g,[.84,-.15,.17],'fill','ДОЗА',.082);this._button(g,[.84,-.41,.17],'light','СВЕТ',.082);
  this._button(g,[-.78,-.65,.051],'drink','НАПИТОК');this._button(g,[-.29,-.65,.051],'meal','ЕДА');
  this._button(g,[.53,-.65,.051],'supply','ПОДАЧА ВОДЫ');
  const taskMaterial=new T.MeshBasicMaterial({name:'Galley task light diffuser',color:0xc3d8d0,toneMapped:false});B.materials.add(taskMaterial);
  this.taskStrip=B.box(g,[.525,.73,.08],[.73,.025,.025],taskMaterial,'Retained task light diffuser');this.taskStrip.userData.noBatch=true;
  this.taskLight=new T.PointLight(0xd9e5d9,.5,1.5,2);this.taskLight.position.set(.525,.62,.25);g.add(this.taskLight);
  g.updateMatrixWorld(true);this.inventory=B.inventory;
  if(typeof document!=='undefined'){
   atlasDecals(this.group,{cellWidth:1008,atlasWidth:2048,native:true,pad:8});
   this.group.traverse(mesh=>{if(mesh.isMesh&&mesh.userData.staticMarking){mesh.material.transparent=false;B.materials.add(mesh.material);B.textures.add(mesh.material.map);B.geometries.add(mesh.geometry);}});
   const used=new Set();this.group.traverse(mesh=>{if(mesh.isMesh)used.add(mesh.material);});for(const material of [...B.materials])if(!used.has(material)){if(material.map){B.textures.delete(material.map);material.map.dispose();}B.materials.delete(material);material.dispose();}
  }
  this.batching=batch?batchStatic(this.group,()=>{}):null;
  this.group.traverse(mesh=>{if(mesh.isMesh)B.geometries.add(mesh.geometry);});this.update(true);
 }
 _button(parent,p,action,text,legendWidth=null){
  const B=this.parts,installation=buildSealedGalleyCommand(B,parent,p,`${LABELS[action]} command head`),head=installation.head;
  installation.action=action;this.commandInstallations.push(installation);
  this.targets.set(head,{action,label:LABELS[action]});this.controls.push({mesh:head,action});
  if(text)B.label(parent,[p[0],p[1]+.058,p[2]+.0006],[legendWidth??Math.max(.15,text.length*.026),.038],text);
  return head;
 }
 _dispenser(g){
  const B=this.parts,M=B.mats,x=.525;
  // Returned enclosure panels surround service hardware; the display face has no random graphics.
  for(const side of [-1,1])B.box(g,[x+side*.435,.385,-.125],[.002,.632,.43],M.paint,'Water heater thin-sheet enclosure side');
  B.box(g,[x,.700,-.125],[.868,.002,.43],M.paint,'Water heater thin upper cover');
  const floor=B.mesh(g,portedPlate(.868,.43,.002,U.heaterBasePorts),M.paint,'Water heater lower skin with actual supply and return bores');floor.position.set(x,.070,-.125);floor.rotation.x=-Math.PI/2;
  for(const side of [-1,1]){
   B.box(g,[x,.385+side*.293,.089],[.872,.046,.002],M.metal,'Heater removable-cover receiving flange');
   B.box(g,[x+side*.413,.385,.089],[.046,.54,.002],M.metal,'Heater side receiving flange');
  }
  const readout=GALLEY_READOUTS.water,feed=readoutFeedCutout(readout);
  this._cover(g,[x,.385,.101],[.85,.61,.022],M.paint,'Removable heater and controller front cover',
   {ports:[...[.20,.49,.79].map(px=>({x:px-x,y:.17-.385,r:GALLEY_COMMAND.portRadius})),...readoutPanelBores(readout).map(p=>({...p,x:p.x-x,y:p.y-.385}))],
    cutouts:[{...feed,x:feed.x-x,y:feed.y-.385}]});
  this._coverFasteners(g,x,.385,.85,.61,.112);
  for(const radius of [.105,.155]){
   const coil=B.mesh(g,new T.TubeGeometry(new HeaterCoil(radius),256,.0095,8,false),M.steel,'Closed stainless hot-water coil, 19 mm outer diameter');coil.position.set(x,.445,-.13);
  }
  for(const side of [-1,1]){
   B.box(g,[x+side*.185,.445,-.13],[.018,.22,.38],M.cloth,'Heater jacket side, clear of wet coils');
   if(side<0){const pad=B.mesh(g,portedPlate(.352,.22,.018,U.jacketPorts),M.cloth,'Heater rear insulation pad with two actual wet-tail bores');pad.position.set(x,.445,-.315);}
   else B.box(g,[x,.445,-.13+side*.185],[.352,.22,.018],M.cloth,'Heater jacket returned face, clear of wet coils');
   if(side<0){const pad=B.mesh(g,portedPlate(.388,.388,.018,U.jacketBasePorts),M.cloth,'Heater lower insulation pad with retained support-post bores');pad.position.set(x,.327,-.13);pad.rotation.x=-Math.PI/2;}
   else B.box(g,[x,.445+side*.118,-.13],[.388,.018,.388],M.cloth,'Heater jacket retained end cap');
   B.box(g,[x,.445,-.13+side*.20],[.028,.255,.012],M.metal,'External heater jacket retaining strap');
   B.box(g,[x,.445+side*.13,-.13],[.028,.012,.412],M.metal,'Heater jacket strap return');
  }
  B.pipe(g,[[x+.155,.535,-.13],[x+.155,.535,-.09],[x+.105,.535,-.09],[x+.105,.535,-.13]],.0095,M.steel,'Series connection between concentric heater coils',{precise:true});
  buildHeaterSupports(B,g);
  const module=buildGalleyReadout(B,g,'water');this.readoutModules.push(module);if(module.lcd)this.readouts.push({kind:'water',...module.lcd});
  B.box(g,[.88,.30,.0875],[.04,.05,.030],M.dark,'Dispenser controller power termination');
  this.dispenserUtility=this._cover(g,[x,-.24,-.12],[.55,.55,.31],M.paint,'Dispenser returned utility enclosure with real metering-line port',{ports:[{x:0,y:.22,r:.0045}]});
  this.captureRails=[];
  for(const sx of [-1,1]){
   const rail=B.mesh(g,rectangularRing(.035,.075,.45,.029,.069,{radius:.006,innerRadius:.003}),M.metal,'Hollow package capture rail seated on actual dispenser skin');rail.position.set(x+sx*.260,-.24,.0725);rail.rotation.x=Math.PI/2;
   this.captureRails.push({mesh:rail,center:[x+sx*.260,-.24,.0725],half:[.0175,.225,.0375]});
  }
  B.pipe(g,[[x,-.02,-.10],[x,-.02,.17],[x,-.09,.17]],.004,M.steel,'8 mm metered dispensing line to retained needle carrier');
  const outlet=B.band(g,[x,-.02,.038],.0042,.009,.006,M.steel,'Metering outlet flange seated on actual utility-cover port');outlet.rotation.x=Math.PI/2;
  B.box(g,[x,-.02,-.15],[.09,.08,.08],M.steel,'Actual temperature-selector and dosing valve body');
  B.cylinder(g,[x,-.02,-.105],.008,.01,M.steel,'Metering valve outlet boss to visible 8 mm line','z');
  B.cylinder(g,[x,-.02,-.225],.018,.07,M.dark,'Sealed metering-valve actuator attached to valve stem','z');
  B.box(g,[x,-.065,-.15],[.14,.01,.08],M.metal,'Valve support shelf contacting body and cover brackets');
  for(const side of [-1,1]){
   B.cylinder(g,[x+side*.0575,-.02,-.15],.012,.025,M.steel,'Cold/hot selector inlet boss','x');
   B.box(g,[x+side*.065,-.065,-.0385],[.012,.01,.143],M.metal,'Valve bracket ending at inner cover skin');
  }
  B.cylinder(g,[x,-.10,.17],.022,.045,M.dark,'Package interlock and septum capture socket');
  B.cylinder(g,[x,-.13,.17],.0016,.025,M.steel,'Guarded 3.2 mm rehydration needle');
  this.captureArms=[];
  for(const sx of [-1,1]){
   const px=x+sx*.092,y=-.3405;
   B.box(g,[px,y,.036],[.026,.034,.002],M.metal,'Welded package-cradle load pad on actual dispenser skin');
   const arm=B.mesh(g,rectangularRing(.014,.024,.086,.010,.020,{radius:.003,innerRadius:.001}),M.metal,'Hollow cradle arm from load pad to real jaw backer');arm.position.set(px,y,.080);
   B.box(g,[px,y,.124],[.022,.13,.002],M.metal,'Package jaw backer connected to hollow load arm');
   B.box(g,[px,y,.155],[.022,.13,.06],M.rubber,'Soft package restraint jaw');
   this.captureArms.push({mesh:arm,center:[px,y,.080],half:[.007,.012,.043]});
  }
  B.box(g,[x,-.418,.155],[.23,.025,.07],M.metal,'Package lower capture ledge');
  this._cover(g,[.84,-.27,.14],[.095,.56,.06],M.paint,'Returned dispenser command carrier with actual command bores',
   {radius:.008,ports:[-.15,-.41].map(y=>({x:0,y:y+.27,r:GALLEY_COMMAND.portRadius}))});
 }
 _warmer(g){
  const B=this.parts,M=B.mats,x=-.525;
  for(const side of [-1,1])B.box(g,[x+side*.425,-.22,-.12],[.022,.56,.43],M.paint,'Food warmer returned side');
  for(const y of [-.50,.06])B.box(g,[x,y,-.12],[.85,.022,.43],M.paint,'Warmer closed thermal enclosure header');
  B.box(g,[x,-.22,-.325],[.85,.56,.022],M.paint,'Warmer closed rear wall');
  B.box(g,[x,-.22,-.24],[.73,.45,.035],M.metal,'Contact heating plate attached to insulated rear');
  for(const y of [-.42,-.23,-.04])B.box(g,[x,y,-.19],[.64,.025,.035],M.rubber,'Retained food package contact-pressure strip');
  this.lid=new T.Group();this.lid.name='Galley captured food-warmer door';this.lid.position.set(x,-.50,.12);this.lid.userData.animated=true;g.add(this.lid);
  const door=this._cover(this.lid,[0,.28,0],[.85,.56,.027],M.paint,'Closed folded food-warmer door');door.userData.noBatch=true;
  B.box(this.lid,[0,.28,-.001],[.76,.47,.017],M.cloth,'Captured food-warmer door insulation');
  for(const sx of [-1,1]){
   B.box(this.lid,[sx*.411,.28,-.009],[.024,.52,.009],M.metal,'Door seal carrier captured to return flange');
   B.box(this.lid,[sx*.408,.28,-.018],[.018,.52,.015],M.rubber,'Warmer door perimeter seal');
   B.box(this.lid,[sx*.16,.48,.0195],[.04,.03,.012],M.metal,'Latch pull foot seated on door face');
  }
  for(const y of [.013,.547])B.box(this.lid,[0,y,-.009],[.80,.022,.009],M.metal,'Door end seal carrier to folded return');
  for(const y of [.011,.549])B.box(this.lid,[0,y,-.018],[.82,.018,.015],M.rubber,'Warmer door end seal');
  for(const sx of [-1,1]){B.cylinder(g,[x+sx*.34,-.50,.12],.018,.10,M.steel,'Captured warmer hinge pin','x');B.box(g,[x+sx*.34,-.49,.07],[.11,.05,.10],M.metal,'Warmer hinge bracket to fixed enclosure');}
  const latch=B.pipe(this.lid,[[-.16,.48,.025],[-.16,.48,.075],[.16,.48,.075],[.16,.48,.025]],.012,M.yellow,'Captive manual warmer latch and pull',{precise:true});latch.userData.noBatch=true;this.targets.set(latch,{action:'lid',label:LABELS.lid});
  this.targets.set(door,{action:'lid',label:LABELS.lid});
  // The return ends at the real upright's +0.08 m front skin, clear of the warmer door.
  this._cover(g,[-.99,-.34,.10],[.076,.17,.04],M.paint,'Returned package-transfer carrier seated on fixed frame',
   {radius:.005,ports:[{x:0,y:0,r:GALLEY_COMMAND.portRadius}]});
  this._button(g,[-.24,.17,.12],'warm','ПОДОГРЕВ');this._button(g,[-.99,-.34,.12],'place-warmer','ПАКЕТ',.068);
  const readout=GALLEY_READOUTS.warmer,feed=readoutFeedCutout(readout);
  this._cover(g,[x,.46,-.10],[.85,.39,.38],M.paint,'Warmer isolated thin-sheet controller enclosure',
   {ports:readoutPanelBores(readout).map(p=>({...p,x:p.x-x,y:p.y-.46})),cutouts:[{...feed,x:feed.x-x,y:feed.y-.46}]});
  const rear=B.mesh(g,roundedPanel(.846,.386,.002,{radius:.010,ports:[{x:-.82-x,y:.30-.46,r:.0081}]}),M.paint,'Welded warmer controller rear sheet with actual power entry bore');rear.position.set(x,.46,-.289);
  this._coverFasteners(g,x,.46,.85,.39,.09);
  this.commandRail=this._cover(g,[x,.17,-.09],[.85,.19,.42],M.paint,'Returned warmer command rail with actual command bore',
   {ports:[{x:-.24-x,y:0,r:GALLEY_COMMAND.portRadius}]});
  const module=buildGalleyReadout(B,g,'warmer');this.readoutModules.push(module);if(module.lcd)this.readouts.push({kind:'warmer',...module.lcd});
 }
 _cover(parent,p,size,material,name,options={}){const mesh=this.parts.mesh(parent,formedCover(...size,options),material,name);mesh.position.set(...p);return mesh;}
 _coverFasteners(g,x,y,width,height,z){
  const B=this.parts,M=B.mats;
  for(const sx of [-1,1])for(const sy of [-1,1]){
   const px=x+sx*(width/2-.025),py=y+sy*(height/2-.025);
   B.cylinder(g,[px,py,z+.001],.006,.002,M.metal,'Captive service-cover screw washer seated on cover','z');
   const shape=new T.Shape();shape.absarc(0,0,.0045,0,Math.PI*2,false);const socket=new T.Path();for(let i=0;i<6;i++){const a=-i*Math.PI/3;if(i)socket.lineTo(.0018*Math.cos(a),.0018*Math.sin(a));else socket.moveTo(.0018*Math.cos(a),.0018*Math.sin(a));}socket.closePath();shape.holes.push(socket);
   const head=B.mesh(g,new T.ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false,curveSegments:12}),M.steel,'Captive M4 fastener with actual recessed hex socket');head.position.set(px,py,z+.002);
  }
 }
 _packet(g){
  const B=this.parts,foil=manufacturedSurface(this.ctx,'MERIDIAN sealed food laminate',{family:'foil',color:0xc8c4ae,roughness:.65,metalness:1});B.materials.add(foil);
  this.packet=new T.Group();this.packet.name='Actual connected galley package';this.packet.userData.animated=true;g.add(this.packet);
  const body=B.box(this.packet,[0,0,0],[.15,.22,.024],foil,'Sealed flexible food-pouch body',.009);body.userData.noBatch=true;this.targets.set(body,{action:'take',label:LABELS.take});
  for(const sx of [-1,1])B.box(this.packet,[sx*.079,0,0],[.008,.235,.003],B.mats.paint,'Thermally welded pouch edge seam');
  for(const y of [-.116,.116])B.box(this.packet,[0,y,0],[.165,.008,.003],B.mats.paint,'Thermally welded pouch end seam');
  B.cylinder(this.packet,[0,.13,0],.012,.025,B.mats.rubber,'Self-sealing pouch septum');
  const label=B.label(this.packet,[0,0,.013],[.12,.13],'',{live:true});this.packetLabel=label;
 }
 _stores(g){
  const B=this.parts,M=B.mats,matrix=new T.Matrix4();
  const stock=(name,count,size,material,place)=>{
   const geometry=new RoundedBoxGeometry(...size,2,.004),mat=cloneMaterial(material);B.geometries.add(geometry);B.materials.add(mat);
   const mesh=new T.InstancedMesh(geometry,mat,count);mesh.name=name;mesh.userData.noBatch=true;g.add(mesh);
   for(let i=0;i<count;i++){place(i,matrix);mesh.setMatrixAt(i,matrix);}mesh.instanceMatrix.needsUpdate=true;
   B.inventory.push({...g.userData.assembly,id:`meridian-galley.stock-${name}`,function:name,connectedSystem:'finite galley inventory',location:'Closed lower galley cassette',mounting:'Captured shelf dividers and retained cassette face',powerAndData:'Passive; visible instance count follows remaining real packages',serviceAccess:'Cassette access after local isolation',materialAndScale:{material:mat.name,units:'metres',packageEnvelope:size},quantity:count,verificationEvidence:[]});return mesh;
  };
  this.mealStock=stock('Stowed sealed meal packages',24,[.134,.185,.055],M.cloth,(i,m)=>m.makeTranslation(-.525+(i%6-2.5)*.145,-.65,-.285+Math.floor(i/6)*.067));
  B.box(g,[-.525,-.754,-.18],[.87,.02,.28],M.rubber,'Food cassette shock-isolating support pad');
  for(let i=0;i<4;i++)B.box(g,[-.525,-.55,-.285+i*.067],[.90,.02,.018],M.cloth,'Sealed food package retaining strap to cassette sides');
  this.drinkStock=stock('Folded dry beverage packages',12,[.15,.18,.002],M.paint,(i,m)=>m.makeTranslation(.525,-.65,-.070+i*.0025));
  B.box(g,[.525,-.65,-.145],[.82,.21,.006],M.paint,'Food and drinking-water stock separation panel');
  this.reserveBag=B.box(g,[.525,-.65,-.2475],[.76,.18,.145],M.rubber,'Finite 18 kg potable-water bladder in retained cradle',.028);this.reserveBag.userData.noBatch=true;
  for(const x of [.136,.914]){
   B.box(g,[x,-.65,-.24],[.018,.20,.16],M.metal,'Water-bladder restraint strap to cassette frame');
   B.box(g,[x,-.65,-.33],[.018,.08,.045],M.metal,'Water-bladder strap foot to retained rear wall');
  }
 }
 update(force=false){
  const m=this.model;this.lid.rotation.x=m.lid.position*1.35;this.packet.visible=!!m.pouch;
  if(m.pouch){this._packetPosition.set(m.pouch.location==='warmer'?-.525:.525,m.pouch.location==='warmer'?-.22:-.285,m.pouch.location==='warmer'?-.16:.17);this.packet.position.copy(this._packetPosition);this.packet.scale.z=.45+.55*Math.min(1,m.pouch.waterKg/.25);}
  this.mealStock.count=m.mealPackages;this.drinkStock.count=m.drinkPackages;
  const fullness=Math.max(.08,Math.min(1,m.reserveKg/m.reserveCapacityKg));this.reserveBag.scale.z=fullness;this.reserveBag.position.z=-.32+.0725*fullness;
  const lit=m.power&&m.supplyPower&&m.light;this.taskStrip.visible=lit;this.taskLight.visible=lit;
  const powered=m.power&&m.supplyPower;
  // Power transitions must not wait for the ordinary five-Hz telemetry refresh.
  const now=typeof performance==='undefined'?0:performance.now();if(!force&&now-this._labelAt<200&&powered===this._readoutPowered)return;this._labelAt=now;this._readoutPowered=powered;
  for(const r of this.readouts)r.draw(r.kind==='water'?[`Резерв ${m.reserveKg.toFixed(2)} кг · бак ${m.hotKg.toFixed(2)} кг`,`Бак ${m.hotTemperatureC.toFixed(1)} °C · выдача ${(m.hotMode?m.hotTemperatureC:m.reserveTemperatureC).toFixed(1)} °C`,`${m.hotMode?'ГОРЯЧАЯ':'КОМНАТНАЯ'} · доза ${((m.pouch?.waterKg||0)*1000).toFixed(0)} / 250 мл`,`120 В ном. · ${m.powerWatts.toFixed(0)} Вт`]
   :[m.warming?'ПОДОГРЕВ ВКЛЮЧЁН':'Подогрев выключен',m.pouch?.location==='warmer'?`Пакет ${m.pouchTemperatureC.toFixed(1)} °C`:'Пакета в подогревателе нет',`Напитки ${m.drinkPackages} · еда ${m.mealPackages}`,m.lidObstructed?'Освободите ход крышки':m.lid.position>.99?'Крышка открыта':'Крышка закрыта / в ходе'],powered);
  if(this.packetLabel&&m.pouch)this.packetLabel.draw([m.pouch.kind==='meal'?'ЕДА':'НАПИТОК',`${(m.pouch.waterKg*1000).toFixed(0)} мл`,`${m.pouchTemperatureC.toFixed(1)} °C`]);
 }
 dispose(){this.parts.dispose();}
}
