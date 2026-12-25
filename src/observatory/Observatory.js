import { ObservatorySound } from './ObservatorySound.js';
import * as THREE from 'three';
import { ObservationCatalog, CATEGORIES } from './Catalog.js';
import { BODY_DATA, PLANETS } from '../core/Ephemeris.js';
import { INTERIOR_LAYER } from '../station/interior/Materials.js';
import { cloneMaterial } from '../core/Materials.js';
import { TelescopeDrive } from './TelescopeDrive.js';
import { RotatingTelescope } from './RotatingTelescope.js';
import { GondolaClearance } from './GondolaClearance.js';
import { GondolaController } from './GondolaController.js';
import { GondolaCabin } from './GondolaCabin.js';
import { GondolaInterior } from './GondolaInterior.js';
import { GondolaDock } from './GondolaDock.js';
import { SeatedObserver } from '../player/SeatedObserver.js';
import { GONDOLA_LAYOUT as GONDOLA } from '../station/ObservatoryGondolaLayout.js';
import { OpticalResponse } from './OpticalResponse.js';
import {createSaturnRings,planetFramingFov,TELESCOPE_MIN_FOV} from './SaturnRings.js';
import {planetIllumination} from './PlanetIllumination.js';
import {PlanetTextureDetail,planetDiscPixels} from './PlanetTextureDetail.js';
import { OBSERVATORY_LAYOUT as SCIENCE } from '../station/ObservatoryLayout.js';
import { SurfaceRayOcclusion } from '../core/SurfaceRayOcclusion.js';
import { opticalSurfaceRange } from './OpticalRange.js';
import { sectorAccess, accessLabel, TargetAccessForecast } from './TargetAccess.js';
import { ScreenFootprint } from './ScreenFootprint.js';
import {DeepSkySurvey,createArchiveMaterial,setArchiveImage} from './DeepSkySurvey.js';
import {archiveFieldGeometry} from './DsoProjection.js';
import {SkyNativeDetail} from './SkyNativeDetail.js';
import './observatory.css';

const D=Math.PI/180, v=new THREE.Vector3(), w=new THREE.Vector3(), eye=new THREE.Vector3(), aim=new THREE.Vector3();
const up=new THREE.Vector3(), q=new THREE.Quaternion(), matrix=new THREE.Matrix4();
const viewport=new THREE.Vector4();
const OPTICAL_BLOCK_NAMES=Object.freeze({shutter:'затвор закрыт',parked:'телескоп припаркован','solar-filter':'готовится солнечный канал','sun-interlock':'сработала защита от Солнца','solar-mode':'нужен солнечный режим','mechanism-moving':'переключаются механизмы','gondola-interlock':'гондола подготавливается','gondola-docked':'модуль пристыкован'});
const labelWorld=new THREE.Vector3();
const rangeCentre=new THREE.Vector3();
const PLANET_MAPS={mercury:'mercury_2048.jpg',venus:'venus_clouds_2048.jpg',mars:'mars_2048.jpg',
  jupiter:'jupiter_cassini_3600.jpg',saturn:'saturn_2048.jpg',uranus:'uranus_2048.jpg',neptune:'neptune_2048.jpg'};
const LABEL_KINDS=['city','country','continent','island','river','mountain','region','landmark','lunar'];
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
const button=(text,fn)=>{const b=el('button','',text);b.type='button';b.onclick=fn;return b;};

/** Suit-only coordinate labels and a station-mounted digital/optical observation instrument.
 * The display is a second, bounded-rate far-scene camera, never a static picture of Earth/Moon.
 * DSO source photographs are explicitly archived imagery, not claimed simulated live photons. */
export class Observatory {
  constructor(ctx) {
    this.ctx=ctx;ctx.observatory=this;
    this.catalog=new ObservationCatalog(ctx);this.viewing=false;this.opened=false;this.helmet=false;
    this._visibleArchive=entry=>this.catalog.visible(entry,this.camera.position);this._fieldInView=null;
    this.layers=new Set(['city','country','continent','island','river','mountain','lunar']);
    this.tracking=false;this.autofocus=true;this.digital=true;this.fov=30;this.aimEci=new THREE.Vector3(1,0,0);this.target=null;
    this.survey=new DeepSkySurvey(ctx);this._archiveToken=0;this._archiveState='idle';this._archiveBlend=0;this._archiveAt=-Infinity;this._archiveEci=new THREE.Vector3();this._archiveRequested=null;this._archiveRetryAt=0;
    this.camera=new THREE.PerspectiveCamera(this.fov,16/9,20,2.5e6);
    this.feed=new THREE.WebGLRenderTarget(640,360,{type:THREE.HalfFloatType,depthBuffer:true});
    this.captureTarget=new THREE.WebGLRenderTarget(640,360);
    this.captureCanvas=document.createElement('canvas');this.captureCanvas.width=640;this.captureCanvas.height=360;
    this.captureCtx=this.captureCanvas.getContext('2d');this.captureBytes=new Uint8Array(640*360*4);
    this.captureImage=this.captureCtx.createImageData(640,360);
    this._feedAt=-Infinity;this._labelsAt=-Infinity;this._catalogAt=-Infinity;this._statusAt=-Infinity;this._labelsPainted=false;
    this._lastSize='';this._ray=new THREE.Raycaster();this._pointer=new THREE.Vector2();
    this._hits=[];this._pickMeshes=[];this._planets=[];this._boxes=[];this._saved=null;this._recording=null;
    this.drive=new TelescopeDrive({minAz:GONDOLA.minAz,maxAz:GONDOLA.maxAz,minEl:GONDOLA.minEl,maxEl:GONDOLA.maxEl,
      maxSpeed:GONDOLA.maxSpeed,maxAcceleration:GONDOLA.maxAcceleration});
    this.gondola=new GondolaController(this.drive,{initialDocked:true});this.clearance=new GondolaClearance(ctx);this.opticalResponse=new OpticalResponse();this.external=new RotatingTelescope(ctx,this.drive);
    this.rawFeed=this.feed.clone();this.sound=new ObservatorySound(ctx);this._baseInverse=this.gondola.baseQuaternion.clone().invert();
    this.access=new TargetAccessForecast(ctx.orbit);this._resultRows=[];this._accessAt=-Infinity;this._targetAccess={};
    this._accessDirection=new THREE.Vector3();this._accessInverse=new THREE.Quaternion();
    this._stationDirection=new THREE.Vector3();
    this._feedSizeAt=-Infinity;
    this._observerCrew={active:false,position:new THREE.Vector3(),attitude:new THREE.Quaternion(),velocity:new THREE.Vector3(),bodyBack:new THREE.Vector3(),headBack:new THREE.Vector3()};
    this._buildUI();this._buildInstrument();this._screenFootprint=new ScreenFootprint(this.cabin.liveScreen.mesh);this._buildPlanets();this.catalog.update();
    const previous=ctx.farScene.onBeforeRender,scope=this;
    ctx.farScene.onBeforeRender=function(renderer,scene,camera,target){
      previous?.call(this,renderer,scene,camera,target);scope._prepareFarView(camera);
    };
    window.addEventListener('keydown',event=>{if(this.viewing&&event.code==='Escape'){if(this.opened)this.toggle(false);else this.exit();event.preventDefault();event.stopImmediatePropagation();}},true);
    // Capture contextual commands at key-down, before camera/time hotkeys and before a later
    // mode change can reinterpret the same queued press. Text fields retain their normal input.
    window.addEventListener('keydown',event=>{
      if(ctx.hud?.guide?.visible)return;
      if(event.repeat||['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName))return;
      const cabin=this._canUsePanel(),entry=ctx.mode==='play'&&ctx.player.iva?.zone?.id===SCIENCE.zone;
      let used=true;
      if(event.code==='KeyT'&&cabin){this.viewing?this.exit():this.enter();}
      else if(event.code==='KeyZ'&&cabin)this.toggle();
      else if(event.code==='KeyE'&&cabin){this.seated.active?this.leaveSeat():this.seat();}
      else if(event.code==='KeyH'&&(cabin||entry))this.toggleHatches();
      else if(event.code==='F9'&&cabin){this.autofocus=true;this.drive.focusAt();}
      else if(event.code==='F8'&&cabin)this.snapshot();
      else used=false;
      if(used){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    ctx.renderer.domElement.addEventListener('click',e=>this._interact(e));
    // One ready-time geometry tree serves labels and interior solar visibility.
    ctx.events.on('ready',()=>{this._registerInteriorSolids();this.labelOcclusion=ctx.surfaceOcclusion=new SurfaceRayOcclusion(ctx.stationRoot,ctx.station.interior?.carveU);const post=ctx.app.renderer.post;if(post.composer){post.composer.insertPass(this.opticalResponse.pass,post.composer.passes.indexOf(post.outputPass));}});
    ctx.events.on('mode',()=>{this._syncObserverCrew();this._pendingView=false;if(!this.seated.active)this._boardRequested=false;if(this.viewing)this.exit(false);this._syncPanelAccess();});
    ctx.events.on('view',()=>{this._pendingView=false;if(!this.seated.active)this._boardRequested=false;if(this.viewing)this.exit(false);this._syncPanelAccess();});
  }
  async load() { await this.catalog.load();await this.survey.load(this.catalog.images);this.target=this.catalog.byId.get('earth');this.access.focus(this.target);this._refreshResults();this._status(); }
  _buildUI() {
    const root=this.ctx.uiRoot;
    this.launch=button('Обсерватория · Z',()=>this.toggle());this.launch.className='obs-launch';this.launch.hidden=true;root.append(this.launch);
    this.labels=el('canvas','obs-labels');root.append(this.labels);
    this.panel=el('section','obs-panel');this.panel.hidden=true;root.append(this.panel);
    const title=el('div','obs-title','Кормовая обсерватория');title.append(button('×',()=>this.toggle(false)));this.panel.append(title);
    this.panel.append(el('p','obs-note','E — кресло · H — закрыть/вернуть переход · T — изображение · Z — закрыть панель и осмотреться · WASD в кресле / стрелки — наведение · ± — зум · F9 — автофокус · F8 — снимок.'));
    const layers=el('div','obs-layers');
    for(const [text,prop] of [['Метки надетого шлема','helmet']]) {
      const label=el('label'),input=document.createElement('input');input.type='checkbox';input.onchange=()=>{this[prop]=input.checked;};label.append(input,text);layers.append(label);this[`${prop}Input`]=input;
    }
    for(const kind of LABEL_KINDS) {
      const label=el('label'),input=document.createElement('input');input.type='checkbox';input.checked=this.layers.has(kind);
      input.onchange=()=>{if(input.checked)this.layers.add(kind);else this.layers.delete(kind);};label.append(input,CATEGORIES[kind]);layers.append(label);
    }
    this.panel.append(layers);
    const controls=el('div','obs-controls');
    this.observeButton=button('Закрыть люки · подготовить',()=>this.startObserve());
    controls.append(this.observeButton,
      button('Изображение · T',()=>this.viewing?this.exit():this.enter()),button('Сесть / встать · E',()=>this.seated.active?this.leaveSeat():this.seat()),
      button('Вернуть к тоннелю · H',()=>{this.tracking=false;this.gondola.requestReturn();}),
      button('Стоп привода',()=>this.gondola.emergencyStop()));
    this.track=button('Сопровождение: вкл.',()=>{this.tracking=!this.tracking;this.track.textContent=`Сопровождение: ${this.tracking?'вкл.':'выкл.'}`;});controls.append(this.track);
    this.modeButton=button('Режим: цифровой / атлас DSO',()=>{this.digital=!this.digital;this.modeButton.textContent=`Режим: ${this.digital?'цифровой / атлас DSO':'оптический'}`;this._loadArchive();});controls.append(this.modeButton);
    controls.append(button('−',()=>this.zoom(1.4)),button('+',()=>this.zoom(1/1.4)),button('Снимок',()=>this.snapshot()));
    this.recordButton=button('Запись видео',()=>this.record());controls.append(this.recordButton);this.panel.append(controls);this._buildOpticsControls();
    this.summary=el('p','obs-readout');this.panel.append(this.summary);
    const telemetry=el('details','obs-optics');telemetry.append(el('summary','','Подробная телеметрия и ограничения'));
    this.readout=el('p','obs-readout');telemetry.append(this.readout);this.panel.append(telemetry);
    this.viewStatus=el('div','obs-view-status');this.viewStatus.style.cssText='position:fixed;left:50%;bottom:5%;transform:translateX(-50%);padding:10px 18px;background:#06141cce;color:#dbe8ed;pointer-events:none;z-index:30;white-space:pre-line;text-align:center';this.viewStatus.hidden=true;root.append(this.viewStatus);
    this.filter=el('select');for(const [id,name] of Object.entries(CATEGORIES)){const o=el('option','',name);o.value=id;this.filter.append(o);}
    const imagesOnly=el('option','','Дальний космос · есть фотография');imagesOnly.value='dso-image';this.filter.append(imagesOnly);
    this.search=el('input');this.search.type='search';this.search.placeholder='Поиск: Москва, Copernicus, Сириус, M42…';
    this.search.oninput=()=>this._refreshResults();this.filter.onchange=()=>this._refreshResults();this.panel.append(this.filter,this.search);
    this.results=el('div','obs-results');this.panel.append(this.results);
    this.panel.append(el('p','obs-note','Сектор привода: азимут ±135°, наклон −5°…+85°. «До границы» — угол до доступного направления. Окно учитывает Землю и Луну; время игровое, прогноз на 2 витка с шагом 15 с. Привод, защита от Солнца и перекрытие станцией проверяются при наведении.'));
    this.panel.append(el('p','obs-note','Земля и Луна: текущая сцена и реальное положение. Подписи — координатные ориентиры, не карта границ. Архив DSO имеет отдельную маркировку и атрибуцию.'));
    this.archiveCredit=el('p','obs-note');this.panel.append(this.archiveCredit);
    this.archiveViewCredit=el('div','obs-archive-credit');this.archiveViewCredit.style.cssText='position:fixed;left:12px;bottom:10px;max-width:75vw;color:#b4c5d0;text-shadow:0 1px 3px #000;font:12px/1.3 sans-serif;pointer-events:none;z-index:30';this.archiveViewCredit.hidden=true;root.append(this.archiveViewCredit);
  }
  _buildOpticsControls() {
    const details=el('details','obs-optics'),title=el('summary','','Привод · зеркала · фокус · фильтры');details.append(title);this.opticsControls=details;
    const buttons=el('div','obs-controls');
    const crank=button('Ручной возврат · удерживать',()=>{});
    crank.onpointerdown=e=>{e.preventDefault();crank.setPointerCapture(e.pointerId);this._cranking=true;};
    crank.onpointerup=crank.onpointercancel=()=>{this._cranking=false;};details.append(crank);
    buttons.append(button('Парковка',()=>{this.tracking=false;this.gondola.requestReturn();}),button('Автофокус · F9',()=>{this.autofocus=true;this.drive.focusAt();this.focusInput.value=this.drive.focusMm;this.focusInput.dispatchEvent(new Event('input'));}),button('Коллимация: ноль',()=>{this.drive.setOptics({mirrorXArcsec:0,mirrorYArcsec:0});for(const input of this.mirrorInputs){input.value=0;input.dispatchEvent(new Event('input'));}}));
    this.shutterButton=button('Заслонка: открыта',()=>this.drive.setOptics({shutterOpen:!this.drive.shutterOpen}));buttons.append(this.shutterButton);details.append(buttons);
    const directions=el('div','obs-controls');
    for(const [text,x,y]of [['←',-1,0],['→',1,0],['↓',0,-1],['↑',0,1]]){
      const b=button(text,()=>{});b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);this._manualX=x;this._manualY=y;};
      b.onpointerup=b.onpointercancel=()=>{this._manualX=0;this._manualY=0;};directions.append(b);
    }
    directions.append(button('Схема луча',()=>{this.external.diagnosticRay.visible=!this.external.diagnosticRay.visible;}));details.append(directions);
    const slider=(name,field,min,max,step)=>{
      const label=el('label','obs-slider'),text=el('span','',name),input=el('input'),output=el('output');input.type='range';input.min=min;input.max=max;input.step=step;input.value=this.drive[field];
      input.oninput=()=>{this.drive.setOptics({[field]:Number(input.value)});output.textContent=Number(input.value).toFixed(2);};input.oninput();label.append(text,input,output);details.append(label);return input;
    };
    this.focusInput=slider('Фокус, мм от ∞','focusMm',-2,30,.01);
    this.focusInput.addEventListener('pointerdown',()=>{this.autofocus=false;});this.focusInput.addEventListener('input',event=>{if(event.isTrusted)this.autofocus=false;});
    this.mirrorInputs=[slider('Зеркало X, угл. с','mirrorXArcsec',-120,120,.5),slider('Зеркало Y, угл. с','mirrorYArcsec',-120,120,.5)];
    this.exposureInput=slider('Экспозиция, EV','exposure',-12,24,.05);
    this.filterSelect=el('select');for(const [id,text]of [['clear','Широкополосный'],['nd','Нейтральный ND1'],['solar-white','Солнечный: белый свет, ND5']]){const option=el('option','',text);option.value=id;this.filterSelect.append(option);}
    this.filterSelect.onchange=()=>{
      const solar=this.filterSelect.value==='solar-white';this.drive.setOptics({filter:this.filterSelect.value,solarMode:solar});this.drive.update(0);
      this.drive.setOptics({exposure:solar?this.drive.optics.recommendedExposure:0});this.exposureInput.value=this.drive.exposure;this.exposureInput.dispatchEvent(new Event('input'));
    };details.append(this.filterSelect);
    details.append(button('Солнце · солнечный канал',()=>{this.filterSelect.value='solar-white';this.filterSelect.onchange();this.select('sun');this.drive.focusAt(Infinity);this.focusInput.value=0;this.focusInput.dispatchEvent(new Event('input'));}));
    details.append(el('p','obs-note','Крупная апертура закрывается в солнечном режиме: свет идёт через отдельную субапертуру 0,5 м и входную теплозащиту. Белый свет, без имитации H-alpha красной окраской. PSF и экспозиция приближённые.'));
    this.panel.append(details);
  }
  _buildInstrument() {
    this._panelCanvas=document.createElement('canvas');this._panelCanvas.width=1024;this._panelCanvas.height=640;
    const c=this._panelCanvas.getContext('2d');c.fillStyle='#08191f';c.fillRect(0,0,1024,640);
    c.fillStyle='#b9d9d7';c.font='bold 38px sans-serif';c.fillText('ОБСЕРВАТОРИЯ · ПУЛЬТ',34,62);
    c.font='34px sans-serif';['Каталог / привод','Оптика и светофильтры','Сопровождение / ручное','Кадр слева · запись справа'].forEach((text,i)=>{
      c.strokeStyle='#42666c';c.strokeRect(28,110+i*122,968,104);c.fillText(text,48,174+i*122);
    });
    this._panelTexture=new THREE.CanvasTexture(this._panelCanvas);this._panelTexture.colorSpace=THREE.SRGBColorSpace;
    this.cabin=new GondolaCabin(this.ctx,this.external.moving,{feedTexture:this.feed.texture,panelTexture:this._panelTexture});
    this.cabin.setHatches(this.gondola.hatches.gondola.position);this.cabin.setChair(this.gondola.chair.position);
    this.dock=new GondolaDock(this.ctx,this.gondola);
    this.dock.group.traverse(o=>o.layers.enable(INTERIOR_LAYER));
    this.seated=new SeatedObserver(this.ctx,this.gondola,this.cabin);
    this.instrument=this.cabin.group;this.ocularLens=this.cabin.ocularLens;
    this.liveScreen=this.cabin.liveScreen;this.controlScreen=this.cabin.controlScreen;
    this._pickMeshes.push(...this.cabin.pickMeshes,...(this.dock.pickMeshes||[]));
  }
  _registerInteriorSolids() {
    // The moving pressure capsule and chair have their own explicit gondola-local collision data.
    // Static science-zone fixtures must never be left behind when the gondola rotates.
    const I=this.ctx.station.interior,z=I.byId.get(SCIENCE.zone);
    if(z){z.solids.push(...(this.dock.extraColliders||[]));for(const zone of I.zones)delete zone._sol_station;}
    this.interiorAdapter=new GondolaInterior(I,this.gondola,this.cabin,z);this.cabinZone=this.interiorAdapter.zone;
    I.roomLights.registerExternal(this.cabinZone,this.gondola.cabinLights);
    this.ctx.station.gondola={zone:this.cabinZone,controller:this.gondola,group:this.external.moving,cabin:this.cabin,dock:this.dock};
    this.ctx.station.colliders.push({type:'sphere',center:new THREE.Vector3(...GONDOLA.pivot),radius:GONDOLA.sphereRadius,name:'observatory spherical pressure hull',opticalAssembly:true,gondolaAssembly:true});
  }
  _buildPlanets() {
    const geometry=new THREE.SphereGeometry(1,48,24);
    this.planetDetail=new PlanetTextureDetail({assetUrl:p=>this.ctx.assetUrl(p),maxAnisotropy:this.ctx.renderer.capabilities.getMaxAnisotropy()});
    this._planetViewDirection=new THREE.Vector3();
    this._planetLowGeometry=geometry;this._planetDetailGeometry=new THREE.SphereGeometry(1,128,96);
    for(const name of PLANETS) {
      const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1});
      const mesh=new THREE.Mesh(geometry,material);mesh.name=`ObservatoryPlanet-${name}`;mesh.scale.set(BODY_DATA[name].radius,BODY_DATA[name].polarRadius,BODY_DATA[name].radius);
      const rings=name==='saturn'?createSaturnRings(this.ctx,mesh):null,illumination=planetIllumination(material);
      this.ctx.farScene.add(mesh);this._planets.push({name,mesh,rings,illumination});
      this.planetDetail.register(name,material,PLANET_MAPS[name]);
    }
    // Emission adds to the common celestial field; black source pixels never cover live stars.
    // Both detail levels use the same source-support mask and complementary blend weights.
    this.archive=new THREE.Mesh(new THREE.PlaneGeometry(1,1),createArchiveMaterial());
    this.nativeDetail=new SkyNativeDetail({material:this.archive.material,assetUrl:p=>this.ctx.assetUrl(p)});
    this.archive.name='DigitalArchiveDSO';this.archive.visible=false;this.ctx.farScene.add(this.archive);
  }
  _refreshResults() {
    this.results.replaceChildren();this._resultRows.length=0;
    const imagesOnly=this.filter.value==='dso-image',entries=this.catalog.find(this.search.value,imagesOnly?'dso':this.filter.value,imagesOnly?1000:70).filter(e=>!imagesOnly||this.survey.byId.has(e.id));this.access.setEntries(entries);
    for(const e of entries) {
      const b=button(`${e.name} · ${e.local?`${e.lat.toFixed(2)}°, ${e.lon.toFixed(2)}°`:e.ra!==undefined?`RA ${e.ra.toFixed(2)}° / Dec ${e.dec.toFixed(2)}°`:'эфемериды'}`,()=>this.select(e.id));
      b.dataset.target=e.id;
      const photo=this.survey.byId.get(e.id),label=el('span','obs-access'),source=e.kind==='dso'?(photo?(photo.survey==='2MASS-J'?`Архив 2MASS · ${photo.spectralBand} · не видимый свет`:photo.archiveComposite?photo.spectralBand:'Цифровой архив доступен · оптика: звёздное поле'):'Только координаты · отдельного изображения пока нет'):e.kind==='star'?(Number.isInteger(e.telescopicRenderIndex)?'Телескопический каталог · точечный источник':e.renderIndex===null?'Только координаты · связь с точкой не подтверждена':'Живое звёздное поле · точечный источник'):'';
      const distance=el('span','obs-source');
      b.append(distance,label);if(source)b.append(el('span','obs-source',source));
      this.results.append(b);this._resultRows.push({entry:e,button:b,label,distance,access:{}});
    }
    this._updateAccess();
  }
  _accessFor(entry,out) {
    const dir=this.catalog.direction(entry,this._accessDirection,this.camera.position);
    out.solar=dir.dot(this.ctx.orbit.sunDir)>Math.cos(this.drive.sunAvoidanceRad)&&!this.drive.solarMode;
    dir.applyQuaternion(this._accessInverse.copy(this.ctx.stationRoot.quaternion).invert()).applyQuaternion(this._baseInverse);
    sectorAccess(dir,GONDOLA,out);out.occluder=this.catalog.occluder(entry,this.camera.position);return out;
  }
  _updateAccess() {
    this.access.prepare();const now=this.ctx.orbit.simTime||0;
    for(const row of this._resultRows) {
      const a=this._accessFor(row.entry,row.access);
      row.distance.textContent=this.catalog.distanceLabel(row.entry,this.camera.position)+(row.entry.kind==='body'?' · до центра':'');
      row.distance.title=row.entry.distanceRecord?.source|| (row.entry.kind==='star'?'HYG: приблизительное каталожное расстояние от Солнца':'От текущего положения наблюдателя');
      row.label.textContent=accessLabel(a,this.access.result(row.entry),now,this.access.version)+(a.solar?' · нужна защита от Солнца':'');
      row.button.dataset.access=a.reachable&&!a.occluder&&!a.solar?'open':'outside';row.button.setAttribute('aria-pressed',String(row.entry===this.target));
    }
  }
  _targetSource() {
    if(this.target?.kind==='dso'){
      if(!this.survey.byId.has(this.target.id))return 'Объект пока содержит только координаты; отдельного изображения нет';
      if(!this.digital)return 'Оптика: звёздное поле; фотография объекта доступна в цифровом атласе';
      return `Цифровой архив DSO${this.survey.byId.get(this.target.id)?.spectralBand?' · '+this.survey.byId.get(this.target.id).spectralBand:''} · не текущая экспозиция${this._archiveState==='loading'?' · подробный кадр загружается':this._archiveState==='error'?' · подробный кадр недоступен, показан уменьшенный':''}`;
    }
    if(this.target?.kind==='star'){if(Number.isInteger(this.target.telescopicRenderIndex))return this.ctx.quality?.lite?'Телескопический каталог недоступен в облегчённом режиме':this.ctx.sky.telescopic.state==='ready'?'Телескопический каталог: точечный источник, без разрешённого диска':this.ctx.sky.telescopic.state==='error'?'Телескопическое звёздное поле временно недоступно':'Телескопическое звёздное поле подгружается при увеличении';return this.target.renderIndex===null?'Только координаты: связь с отображаемой звездой не подтверждена':'Звезда — точечный источник, без разрешённого диска';}
    return '';
  }
  _traceSelection(id,phase,serial) {
    if(!globalThis.orbitalDesktop?.isDesktop)return;
    // Local native breadcrumb only: distinguish a completed selection from a stalled next render.
    console.info('[Aurora telescope] '+JSON.stringify({at:new Date().toISOString(),target:id,phase,serial,
      drive:this.drive.state,gondola:this.gondola.state,fov:this.fov,viewing:this.viewing,
      blocked:this._opticalBlocked,reason:this.drive.optics.reason,errorDeg:this.drive.trackingErrorRad/D,
      paused:!!this.ctx.time.paused,rate:this.ctx.time.rate,sim:this.ctx.orbit.simTime}));
  }
  select(id) { const e=this.catalog.byId.get(id);if(!e)return false;
    const serial=this._selectionSerial=(this._selectionSerial||0)+1;this._traceSelection(id,'begin',serial);
    this.target=e;this.access.focus(e);this.tracking=true;this.autofocus=true;if(this._canUsePanel())this.startObserve();this.fov=e.id==='earth'?50:e.id==='moon'?.70:e.id==='sun'?1.0:e.local?(e.body==='moon'?.06:3):e.kind==='dso'?Math.max(.1,(e.maj||30)/60*1.6):e.kind==='body'?.10:1;
    if(e.kind==='body'&&PLANETS.includes(e.body)){this.catalog.point(e,v);this.fov=planetFramingFov(BODY_DATA[e.body],v.distanceTo(this.camera.position));}
    // A catalogue photograph is an explicit digital channel, never an invisible optical target.
    if(e.kind==='dso'&&this.catalog.images.some(i=>i.id===e.id)){this.digital=true;this.modeButton.textContent='Режим: цифровой / атлас DSO';}
    this._loadArchive();this._updateAccess();this._status();this._traceSelection(id,'selected',serial);
    if(globalThis.orbitalDesktop?.isDesktop&&this.ctx.app?.renderFrames)this.ctx.app.renderFrames(1).then(()=>{
      if(serial===this._selectionSerial)this._traceSelection(id,'first-frame',serial);
    });
    return true; }
  _loadArchive() {
    this._loadArchiveImage(this.survey.byId.get(this.target?.id));
  }
  _loadArchiveImage(image) {
    const now=performance.now();
    if(this.digital&&image?.id===this._archiveRequested?.id&&(this._archiveState==='loading'||(this._archiveState==='error'&&now<this._archiveRetryAt)))return;
    const token=++this._archiveToken;this._archiveRequested=image||null;
    if(!this.digital){
      this.nativeDetail.clear();this.archive.visible=false;this._archiveEntry=null;this._loadedArchiveId=null;this._archiveRequested=null;this._archiveState='idle';this._archiveBlend=0;
      this.archive.material.map?.dispose();this.archive.material.alphaMap?.dispose();this.archive.material.map=null;this.archive.material.alphaMap=null;this.archive.material.needsUpdate=true;this.archiveCredit.textContent='';return;
    }
    // One displayed frame is also a bounded cache. Briefly losing its field or
    // reselecting it must not discard its ready texture or restart the fade.
    if(!image||image.id===this._loadedArchiveId&&this.archive.material.map){this._archiveState=this.archive.material.map?'ready':'idle';return;}
    const id=image.id;this._archiveState='loading';
    new THREE.TextureLoader().load(this.ctx.assetUrl(`textures/dso/${image.detailFile||image.file}`),texture=>{
      if(token!==this._archiveToken||!this.digital){texture.dispose();return;}
      // Commit texture, source and plate together. A slow/failed successor never
      // destroys the currently displayed sky field; stale loads cannot replace it.
      this._archiveEntry=image;
      this.archiveCredit.textContent=`Архив: ${image.credit} · ${image.licence} · ${image.source}`;
      this.archive.geometry.dispose();this.archive.geometry=archiveFieldGeometry(image);
      this._loadedArchiveId=id;this._archiveState='ready';this._archiveBlend=0;setArchiveImage(this.archive.material,texture,image);
    },undefined,()=>{if(token===this._archiveToken){this._archiveState='error';this._archiveRetryAt=performance.now()+5000;}});
  }
  _canUsePanel() { return this.ctx.mode==='play'&&(this.seated?.active||this.ctx.player.iva?.zone?.id==='observatory-gondola'); }
  _syncObserverCrew() {
    const held=this._observerCrew,p=this.ctx.player,c=this.gondola;
    if(this.ctx.mode!=='play'&&!held.active&&!this.seated.active&&p.iva?.zone?.id==='observatory-gondola'){
      // A spectator camera is not a crew relocation command. Hold an unseated observer in
      // cabin coordinates, just as the occupied chair follows its rotating parent frame.
      c.pointToLocal(p.position,held.position);q.copy(c.quaternion).invert();
      held.attitude.copy(q).multiply(p.quaternion);
      held.bodyBack.copy(p.iva._bodyBack).applyQuaternion(q);
      held.headBack.copy(p.iva._headPoseReady?p.iva._headBack:v.set(0,0,1).applyQuaternion(p.quaternion)).applyQuaternion(q);
      c.pointVelocity(held.position,v);held.velocity.copy(p.velocity).sub(v).applyQuaternion(q);held.active=true;
    }else if(this.ctx.mode==='play'&&held.active){
      this._applyObserverCrew();held.active=false;p.camQuat.copy(p.quaternion);p.applyCamera(0);
    }
  }
  _applyObserverCrew() {
    const held=this._observerCrew;if(!held.active)return;
    const p=this.ctx.player,c=this.gondola;c.pointToStation(held.position,p.position);
    p.quaternion.copy(c.quaternion).multiply(held.attitude);
    p.iva._bodyBack.copy(held.bodyBack).applyQuaternion(c.quaternion);
    p.iva._headBack.copy(held.headBack).applyQuaternion(c.quaternion);p.iva._headPoseReady=true;
    c.pointVelocity(held.position,p.velocity);p.velocity.add(v.copy(held.velocity).applyQuaternion(c.quaternion));
  }
  _syncPanelAccess() {
    const available=this._canUsePanel();this.launch.hidden=!available||this.viewing;
    if(!available&&this.opened)this.toggle(false);
  }
  toggle(force) {
    const wasOpen=this.opened;
    this.opened=(force??!this.opened)&&this._canUsePanel();this.panel.hidden=!this.opened;
    if(this.opened)this.ctx.input.exitPointerLock();
    else {if(this.panel.contains(document.activeElement))document.activeElement.blur();this._manualX=0;this._manualY=0;this._cranking=false;if(wasOpen)this._resumeSceneInput();}
  }
  _resumeSceneInput() {
    if(this.ctx.mode==='play'&&!this.opened&&!this.viewing&&!this.ctx.hud?.menu?.visible&&this.ctx.input.enabled)this.ctx.input.requestPointerLock();
  }
  seat() {
    if(this.seated.active)return true;
    if(this.ctx.mode!=='play')return false;
    if(this.seated.board())return true;
    this.ctx.hud?.notify?.('Подплывите к креслу с любой стороны; E — сесть. Оставьте свободный путь над спинкой.');return false;
  }
  leaveSeat() {
    if(!this.seated.active)return false;
    if(this.viewing)this.exit();this.toggle(false);return this.seated.beginExit();
  }
  startObserve() {
    if(!this._canUsePanel())return false;
    this.gondola.pointToLocal(this.ctx.player.position,v);
    // Do not close a hatch on a body passing through the floor shaft.
    if(!this.seated.active&&Math.hypot(v.x,v.z)<1.35&&v.y<-.9){this.ctx.hud?.notify?.('Освободите проход над люком, затем H — закрыть.');return false;}
    return this.gondola.requestObserve();
  }
  toggleHatches(){
    if(this.gondola.canBoard)return this.startObserve();
    this.tracking=false;return this.gondola.requestReturn();
  }
  enter() {
    if(this.ctx.mode!=='play')return;
    if(!this.target)return;
    if(!this._canUsePanel())return;
    this.startObserve();
    if(this.viewing)return;
    this._saved={fov:this.ctx.camera.fov,quaternion:this.ctx.camera.quaternion.clone(),position:this.ctx.camera.position.clone(),controls:this.ctx.app.orbitControls.enabled};
    this.ctx.app.orbitControls.enabled=false;this.viewing=true;this.ctx.input.exitPointerLock();this.viewStatus.hidden=false;
    this.catalog.direction(this.target,aim,this.camera.position);this.ctx.universe.renderDirToEci(aim,this.aimEci);
    this._loadMoonDetail();
  }
  exit(restore=true) {
    if(!this.viewing)return;this.viewing=false;this.viewStatus.hidden=true;this.archiveViewCredit.hidden=true;
    const s=this._saved,c=this.ctx.camera;
    c.fov=restore?s.fov:(this.ctx.mode==='observer'?this.ctx.app.observerFov:70);c.updateProjectionMatrix();
    if(restore){c.quaternion.copy(s.quaternion);c.position.copy(s.position);}
    this.ctx.app.orbitControls.enabled=restore?s.controls:this.ctx.mode==='observer';this.archive.visible=false;this.opticalResponse.pass.enabled=false;this.ctx.earth.setObservationRay?.(null);this.seated.apply();
    if(restore)this._resumeSceneInput();
  }
  zoom(factor) { this.fov=THREE.MathUtils.clamp(this.fov*factor,TELESCOPE_MIN_FOV,60);this._status(); }
  _loadMoonDetail() {
    if(this._moonLoading)return;this._moonLoading=true;
    new THREE.TextureLoader().load(this.ctx.assetUrl('textures/moon/moon_color_8192.jpg'),texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(8,this.ctx.renderer.capabilities.getMaxAnisotropy());
      const uniform=this.ctx.earth.moonMaterial.uniforms.tMoon;const old=uniform.value;uniform.value=texture;this.ctx.earth.textures.moon=texture;if(old)old.dispose();this._moonDetail=true;
    });
  }
  _interact(event) {
    if(this.ctx.mode!=='play'||this.viewing)return;
    const rect=this.ctx.renderer.domElement.getBoundingClientRect();
    this._pointer.set(this.ctx.input.pointerLocked?0:(event.clientX-rect.left)/rect.width*2-1,this.ctx.input.pointerLocked?0:-(event.clientY-rect.top)/rect.height*2+1);
    this._ray.setFromCamera(this._pointer,this.ctx.camera);this._ray.far=2.8;this._hits.length=0;
    this._ray.intersectObjects(this._pickMeshes,false,this._hits);
    if(!this._hits.length)return;
    const hit=this._hits[0],action=this.cabin.pickActions.get(hit.object)||this.dock.getPickAction(hit.object);
    if(action==='seat'){this.seated.active?this.leaveSeat():this.seat();return;}
    if(action==='hatches'){this.toggleHatches();return;}
    if(action==='zoom-in'){this.zoom(1/1.4);return;}if(action==='zoom-out'){this.zoom(1.4);return;}
    if(action==='autofocus'){this.autofocus=true;this.drive.focusAt();return;}
    if(action==='emergency-stop'){this.gondola.emergencyStop();return;}
    if(!action)return;
    if(!this._canUsePanel())return;
    if(hit.object===this.liveScreen.mesh||hit.object===this.ocularLens){this.enter();return;}
    const row=Math.floor(((1-hit.uv.y)*640-110)/122);
    if(row===1){this.toggle(true);this.opticsControls.open=true;this.opticsControls.scrollIntoView({block:'nearest'});}
    else if(row===2)this.track.click();else if(row===3){if(hit.uv.x<.5)this.snapshot();else this.record();}else this.toggle(true);
  }
  update(dt) {
    const now=performance.now(),inp=this.ctx.input,rdt=Math.min(.05,this.ctx.time.realDt||1/60);this._mountDt=(this.ctx.time.paused||this.ctx.time.rate>10)?0:Math.max(0,Math.min(.25,dt));
    this._syncPanelAccess();
    const inEntry=this.ctx.player.iva?.zone?.id===SCIENCE.zone;
    const inCabin=this.ctx.player.iva?.zone?.id==='observatory-gondola';
    const typing=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
    if(!typing&&inp.wasPressed('KeyE')&&this.ctx.mode==='play'&&(this.seated.active||inCabin)){
      if(this.seated.active)this.leaveSeat();else this.seat(false);inp.pressed.KeyE=false;
    }
    if(!typing&&inp.wasPressed('KeyH')&&this.ctx.mode==='play'&&(inEntry||inCabin||this.seated.active)){this.toggleHatches();inp.pressed.KeyH=false;}
    if(!typing&&this._canUsePanel()){
      if(inp.wasPressed('KeyT')){this.viewing?this.exit():this.enter();inp.pressed.KeyT=false;}
      if(inp.wasPressed('F9')){this.autofocus=true;this.drive.focusAt();inp.pressed.F9=false;}
      if(inp.wasPressed('F8')){this.snapshot();inp.pressed.F8=false;}
    }
    if(this._cranking&&this._mountDt>0)this.gondola.crankReturn(this._mountDt);
    if(!typing&&inp.wasPressed('KeyZ')&&this._canUsePanel())this.toggle();
    if(inp.wasPressed('KeyJ')){this.helmet=!this.helmet;this.helmetInput.checked=this.helmet;}
    const liveBody=this.target?.kind==='body'&&(this.viewing||this.seated.active||this.ctx.player.iva?.zone?.id==='observatory-gondola');
    if(now-this._catalogAt>100||liveBody){this.catalog.update();this._catalogAt=now;}
    for(const p of this._planets){const r=this.catalog.ephemeris.bodies[p.name].rot;matrix.set(r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,0,0,0,1);p.mesh.quaternion.setFromRotationMatrix(matrix).premultiply(this.ctx.universe.frame.quat).multiply(q.setFromAxisAngle(up.set(1,0,0),Math.PI/2));}
    if(this._canUsePanel()&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){
      if(this.viewing&&inp.wasPressed('Escape'))this.exit();
      if(this.viewing&&inp.mouse.wheel)this.zoom(Math.exp(inp.mouse.wheel*.12));
      if(inp.isDown('Equal')||inp.isDown('NumpadAdd'))this.zoom(Math.exp(-1.2*rdt));
      if(inp.isDown('Minus')||inp.isDown('NumpadSubtract'))this.zoom(Math.exp(1.2*rdt));
    }
    const drag=this.viewing&&!this.opened&&(inp.mouse.buttons&1);
    const seatedKeys=!typing&&this._canUsePanel()&&this.seated.phase==='seated';
    const x=this._manualX||(!typing&&this._canUsePanel()?inp.axis('ArrowLeft','ArrowRight'):0)||(seatedKeys?inp.axis('KeyA','KeyD'):0)||(drag?THREE.MathUtils.clamp(inp.mouse.dragDx/(rdt*150),-1,1):0),y=this._manualY||(!typing&&this._canUsePanel()?inp.axis('ArrowDown','ArrowUp'):0)||(seatedKeys?inp.axis('KeyS','KeyW'):0)||(drag?THREE.MathUtils.clamp(-inp.mouse.dragDy/(rdt*150),-1,1):0);
    const manualSpeed=(inp.isDown('ShiftLeft')||inp.isDown('ShiftRight'))?3:Math.min(3,this.fov*.75);
    if((x||y)&&this.gondola.state==='STOPPED')this.startObserve();
    if((x||y)&&this.gondola.canRotate){this.tracking=false;this.drive.manual(-x*manualSpeed*D,y*manualSpeed*D);this._wasManual=true;}
    else if(this._wasManual){this.drive.manual(0,0);this._wasManual=false;}
  }
  lateUpdate() {
    this.survey.update(this.ctx.presentationDt??0);this.nativeDetail.update(this.ctx.presentationDt??0);
    if(this.archive.material.map)this._archiveBlend=Math.min(1,this._archiveBlend+Math.max(0,this.ctx.presentationDt??0)/.7);this.archive.material.opacity=this._archiveBlend;
    const ctx=this.ctx,d=this.drive;
    this.instrument.visible=true;this.seated.update(this._mountDt||0);
    if(this._exitRequested&&this.gondola.canBoard&&this.seated.phase==='seated'){this._exitRequested=false;this.seated.beginExit();}
    this.external.aperture(v);ctx.universe.stationToRender(v,this.camera.position).multiplyScalar(.001);
    if(this.target&&this.tracking&&this.gondola.canRotate){
      const distance=this.target.direction?Infinity:this.catalog.point(this.target,aim).distanceTo(this.camera.position);
      this.catalog.direction(this.target,aim,this.camera.position).applyQuaternion(q.copy(ctx.stationRoot.quaternion).invert());
      let range=distance;if(this.target.id==='earth')range=Math.max(1,distance-6371);else if(this.target.id==='moon')range=Math.max(1,distance-1737.4);
      aim.applyQuaternion(this._baseInverse);d.point(aim,range);
    }
    aim.copy(ctx.orbit.sunDir).applyQuaternion(q.copy(ctx.stationRoot.quaternion).invert()).applyQuaternion(this._baseInverse);d.setSunDirection(aim);
    const occupied=this.clearance.update();
    if(this.clearance.brakeRequired&&(this.gondola.state==='READY'||this.gondola.state==='RETURNING')){
      this._clearanceReturnHeld=this.gondola.state==='RETURNING';this.gondola.emergencyStop();
      ctx.hud?.notify?.('Привод тормозит: корабль приближается к зоне вращения');
    }
    this.gondola.setClearanceBlocked(occupied,this.clearance.reason);
    if(!occupied&&!this.clearance.brakeRequired&&this._clearanceReturnHeld&&this.gondola.state==='STOPPED'){
      this._clearanceReturnHeld=false;this.gondola.requestReturn();
    }
    this.gondola.crewPresent=this.seated.active||this._observerCrew.active||ctx.player.iva?.zone?.id==='observatory-gondola';this.gondola.update(this._mountDt||0);this.external.update(this._mountDt||0);
    this.cabin.setHatches(this.gondola.hatches.gondola.position);this.cabin.setChair(this.gondola.chair.position);this.interiorAdapter?.update();this.dock.update(this._mountDt||0);this.seated.apply();this._applyObserverCrew();
    this.cabin.setLightOutput(this.gondola.cabinLightOutput);
    this._syncPanelAccess();
    if(this._pendingView&&ctx.mode==='play'&&this.seated.phase==='seated'){
      if(this.gondola.canBoard)this.gondola.requestObserve();
      if(this.gondola.canRotate){this._pendingView=false;this.enter();}
    }
    if(this.seated.active&&ctx.mode==='play'){
      ctx.camera.layers.enable(0);ctx.camera.layers.enable(INTERIOR_LAYER);
      if(this.seated.inCabin)ctx.farCamera.layers.mask=1;
    }
    this.external.aperture(v);ctx.universe.stationToRender(v,this.camera.position).multiplyScalar(.001);
    this._stationDirection.copy(d.opticalDirection).applyQuaternion(this.gondola.baseQuaternion);
    aim.copy(this._stationDirection).applyQuaternion(ctx.stationRoot.quaternion).normalize();
    rangeCentre.copy(ctx.earth.moon.position).add(ctx.earth.group.position);
    d.setOpticalRange(opticalSurfaceRange(this.camera.position,aim,ctx.orbit.earthCenterFar,rangeCentre));
    if(this.autofocus)d.focusAt();
    this._lineBlocked=this.external.blocked(this._stationDirection);
    this._opticalBlocked=d.optics.blocked||this._lineBlocked;
    up.set(0,1,0).applyQuaternion(d.opticalQuaternion).applyQuaternion(this.gondola.baseQuaternion).applyQuaternion(ctx.stationRoot.quaternion);this.camera.up.copy(up);
    this.camera.lookAt(w.copy(this.camera.position).add(aim));this.camera.fov=this.fov;this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
    if(this.viewing){
      ctx.camera.position.copy(this.camera.position).multiplyScalar(1000);ctx.camera.quaternion.copy(this.camera.quaternion);ctx.camera.fov=this.fov;ctx.camera.updateProjectionMatrix();
      ctx.farCamera.layers.mask=1;
    }
    // The live screen uses the same optical footprint as the ocular. Without this, an astronaut
    // inspecting the monitor saw only the coarse global map even where 500 m tiles existed.
    const usingInstrument=this.viewing||(ctx.mode==='play'&&(this.seated.active||ctx.player.iva?.zone?.id==='observatory-gondola'));
    if(usingInstrument&&this.fov<10&&!this._opticalBlocked)ctx.earth.setObservationRay?.(this.camera.position,aim);else ctx.earth.setObservationRay?.(null);
    const response=this.opticalResponse;response.pass.enabled=this.viewing;
    response.update(d.optics,this.fov,ctx.renderer.domElement.width,ctx.renderer.domElement.height);
    response.pass.uniforms.uBlocked.value=this._opticalBlocked?1:0;
    this.archive.visible=!!(this.digital&&this._archiveEntry&&this._loadedArchiveId===this._archiveEntry.id&&this.archive.material.map&&this.viewing);
    const now=performance.now();if(this.opened||this.viewing){this.access.pump(1.5,this.opened);if(now-this._accessAt>500){this._updateAccess();this._accessAt=now;}}
    if(usingInstrument&&this.digital&&now-this._archiveAt>300){
      this._archiveAt=now;this._archiveEci.copy(aim).transformDirection(ctx.universe.frame.renderToEci);
      const image=this.survey.closest(this._archiveEci,this.fov,this._visibleArchive);this._fieldInView=image;
      this.survey.setField(image?.id);
      if(!this.tracking&&image?.id!==this._archiveRequested?.id)this._loadArchiveImage(image);
    }else if(!usingInstrument||!this.digital){this._fieldInView=null;this.survey.setField(null);}
    if(usingInstrument&&this.digital&&this._archiveState==='error'&&this._archiveRequested&&now>=this._archiveRetryAt)this._loadArchiveImage(this._archiveRequested);
    if(now-this._statusAt>250){this._status();this._statusAt=now;}
    if(ctx.mode==='play'&&!this.seated.active){const zone=ctx.player.iva?.zone?.id;if(zone==='observatory-gondola')ctx.player.state.prompt='E — сесть рядом с креслом · H — люки · T — изображение · Z — инструменты';else if(zone===SCIENCE.zone)ctx.player.state.prompt=`H — вызвать обсерваторию · ${this.procedureText||''}`;}
    this.sound.update(this.gondola,this._canUsePanel());
    this._drawLabels();
  }
  _prepareFarView(camera) {
    // The station instrument and a far-away free camera have different origins. Scale finite-body
    // proxies and centre the infinite star field for the actual render camera, including cube faces.
    camera.getWorldPosition(eye);
    const instrument=camera===this.camera||(this.viewing&&camera===this.ctx.farCamera);
    this.ctx.sky.setInstrumentView(instrument,camera.fov);
    this.survey.prepare(camera,instrument&&this.digital,this.archive.visible?this._loadedArchiveId:null,this._archiveBlend);
    this.archive.material.opacity=this._archiveBlend*this.survey.channelWeight(this._archiveEntry);
    this.nativeDetail.request(this._archiveEntry,{fov:camera.fov,height:Math.max(this.ctx.renderer.domElement.height,this.rawFeed.height),enabled:instrument&&this.digital&&this.archive.visible});
    // An entrance-filtered solar instrument does not inherit the unfiltered observer's glare quad.
    // Keep the limb-darkened photosphere within the simulated detector's range; absolute radiometry is open.
    const solarOptics=this.drive.solarMode&&(camera===this.camera||(this.viewing&&camera===this.ctx.farCamera));
    this.ctx.earth.corona.visible=!solarOptics;
    this.ctx.earth.sunDiscMaterial.uniforms.uIntensity.value=solarOptics?.9:28;
    const distance=Math.min(camera.far*.75,Math.max(1.1e6,camera.near*4));
    this.ctx.sky.group.position.copy(eye);this.ctx.sky.group.updateMatrixWorld(true);
    // One request per instrument render; cube/spectator passes never evict its map.
    // The largest visible detailed body wins, including manual pointing without a catalogue target.
    let detailName=null,detailPixels=0;
    if(instrument)camera.getWorldDirection(this._planetViewDirection);
    const diagonalHalf=Math.atan(Math.tan(camera.fov*D/2)*Math.hypot(1,camera.aspect)),imageHeight=Math.max(this.ctx.renderer.domElement.height,this.rawFeed.height);
    for(const p of this._planets){
      p.illumination.update(this.catalog.ephemeris.bodies[p.name],this.ctx.universe);
      this.ctx.universe.eciToRender(this.catalog.ephemeris.bodies[p.name].geo,v);v.sub(eye);
      const bodyDistance=v.length(),radius=BODY_DATA[p.name].radius,scale=distance/Math.max(bodyDistance,1);
      if(instrument&&!this._opticalBlocked&&this.planetDetail.supports(p.name)&&bodyDistance>radius&&v.dot(this._planetViewDirection)/bodyDistance>Math.cos(Math.min(Math.PI,diagonalHalf+Math.asin(radius/bodyDistance)))){
        const pixels=planetDiscPixels(radius,bodyDistance,camera.fov,imageHeight);if(pixels>detailPixels){detailPixels=pixels;detailName=p.name;}
      }
      p.mesh.position.copy(eye).addScaledVector(v,scale);
      p.mesh.scale.set(BODY_DATA[p.name].radius*scale,BODY_DATA[p.name].polarRadius*scale,BODY_DATA[p.name].radius*scale);
      p.mesh.geometry=camera.fov<.3?this._planetDetailGeometry:this._planetLowGeometry;
      p.rings?.update(this.catalog.ephemeris,this.ctx.universe,camera);
      p.mesh.updateMatrixWorld(true);
    }
    if(instrument&&!this._opticalBlocked)this.planetDetail.request(detailName,detailPixels);
    if(this._archiveEntry&&this._loadedArchiveId===this._archiveEntry.id){
      this.ctx.universe.eciDirToRender(this._archiveEntry.direction,v);
      this.archive.position.copy(eye).addScaledVector(v,distance);
      this.archive.up.set(0,0,1).transformDirection(this.ctx.universe.frame.eciToRender);
      this.archive.lookAt(eye);this.archive.scale.setScalar(this._archiveEntry.avm?distance:2*distance*Math.tan(this._archiveEntry.size_arcmin/60*D/2));
      this.archive.updateMatrixWorld(true);
    }
  }
  _renderOptical(target) {
    const gl=this.ctx.renderer,old=gl.getRenderTarget();gl.getViewport(viewport);
    const width=Math.max(this.feed.width,target.width),height=Math.max(this.feed.height,target.height);
    if(this.rawFeed.width!==width||this.rawFeed.height!==height)this.rawFeed.setSize(width,height);
    const visible=this.archive.visible;
    try{
      // The live feed and capture use the ocular's same cloud volume. A flat proxy is reserved
      // for the low-resolution environment cube, never an observable telescope image.
      if(this.digital&&this._archiveEntry&&this._loadedArchiveId===this._archiveEntry.id&&this.archive.material.map)this.archive.visible=true;
      gl.setRenderTarget(this.rawFeed);gl.clear();gl.render(this.ctx.farScene,this.camera);
      const response=this.opticalResponse;response.update(this.drive.optics,this.fov,target.width,target.height);response.material.uniforms.uBlocked.value=response.pass.uniforms.uBlocked.value=this._opticalBlocked?1:0;
      response.apply(gl,this.rawFeed.texture,target,target===this.captureTarget);
    }finally{this.archive.visible=visible;gl.setRenderTarget(old);gl.setViewport(viewport);}
  }
  renderFeed() {
    // Closed-capsule screens are not visible from the exterior camera. Avoid a redundant
    // far-scene render there, or while the full-screen ocular already renders the same view.
    if(this.viewing&&!this._recording)return;
    const near=this.ctx.station.interior?.cameraZone===this.cabinZone||(this.ctx.mode==='play'&&(this.seated.active||[SCIENCE.zone,'observatory-gondola'].includes(this.ctx.player.iva?.zone?.id)));
    const now=performance.now();if(!near&&!this.viewing&&!this._recording)return;
    if(this.viewing&&this._recording){
      if(now-this._feedAt>=66){this._feedAt=now;this._captureFrame();}
      this.opticalResponse.update(this.drive.optics,this.fov,this.ctx.renderer.domElement.width,this.ctx.renderer.domElement.height);
      this.opticalResponse.pass.uniforms.uBlocked.value=this._opticalBlocked?1:0;return;
    }
    const pixels=this._screenFootprint.measure(this.ctx.camera,this.ctx.renderer.domElement.width,this.ctx.renderer.domElement.height);
    if(pixels<=0){
      // An offscreen display cannot consume a second far render. Recording keeps its own fresh image.
      if(this._recording&&now-this._feedAt>=125){this._feedAt=now;this._captureFrame();}
      return;
    }
    let width=pixels>800?1280:pixels>540?960:640;
    const quality=this.ctx.quality;if(quality?.lite||quality?.preset==='low')width=640;else if(quality?.preset==='medium')width=Math.min(width,960);
    if(width!==this.feed.width&&now-this._feedSizeAt>1500){this.feed.setSize(width,width*9/16);this._feedSizeAt=now;}
    if(now-this._feedAt<66)return;this._feedAt=now;this._renderOptical(this.feed);
    if(this._recording)this._captureFrame(true);
    this.opticalResponse.update(this.drive.optics,this.fov,this.ctx.renderer.domElement.width,this.ctx.renderer.domElement.height);
    this.opticalResponse.pass.uniforms.uBlocked.value=this._opticalBlocked?1:0;
  }
  _status() {
    if(!this.readout)return;const d=this.drive,op=d.optics;
    this.track.textContent=`Сопровождение: ${this.tracking?'вкл.':'выкл.'}`;
    const target=this.target,mapWidth=this.ctx.earth.groundMaterial.uniforms.tDay.value?.image?.width||8192;
    const focus=this.ctx.earth.surfaceFocus;
    let limit=target?.body==='moon'||target?.id==='moon'?'Луна: карта ~1,33 км/тексель (8K); высокодетальный рельеф ещё в работе.':target?.body==='earth'||target?.id==='earth'?`Земля: глобальная карта ~${(40030/mapWidth).toFixed(1)} км/тексель; ${focus?.mode==='optical'&&focus?.hit?(focus.resolutionMeters?'тайлы 500 м загружены на оптической оси':focus.dayAvailable?'тайлы цели загружаются':'для цели нет локального тайла'):'детальные тайлы локальны'}. Здания не разрешаются.`:'';
    const names={parked:'припаркован',slewing:'идёт наведение',tracking:'сопровождение',manual:'ручное',blocked:'ограничение привода'};
    const gc=this.gondola,gn={CLOSING_FOR_SEAT:'Закрытие перед посадкой',SEALED_FOR_SEAT:'Посадка в закрытой капсуле',CHAIR_ALIGNING:'Кресло поворачивается к окуляру',CHAIR_EXIT:'Кресло поворачивается к проходу',PARKED:'Парковка',DOCK_EXTENDING:'Выдвигается переход',DOCK_CAPTURING:'Захват',EQUALIZING:'Наддув перехода',BRIDGE_RECOVERING:'Возврат воздуха из перехода',HATCHES_OPENING:'Открываются люки',BOARDING:'Люки открыты · H — закрыть',HATCHES_CLOSING:'Закрываются люки',DOCK_RELEASING:'Отстыковка',BRIDGE_RETRACTING:'Убирается переход',READY:'Наведение разрешено',RETURNING:'Возврат к станции',STOPPING:'Торможение',STOPPED:'Остановлен'};
    this.procedureText=gn[gc.state]||gc.state;
    this.observeButton.disabled=!gc.canBoard&&gc.state!=='STOPPED';
    this.observeButton.textContent=gc.state==='STOPPED'?'Продолжить наведение':gc.canRotate?'Наведение разрешено':this.observeButton.disabled?'Подготовка…':'Закрыть люки · подготовить';
    const distance=target?this.catalog.distanceLabel(target,this.camera.position)+(target.kind==='body'?' · до центра':''):'';
    this.summary.textContent=`${this.procedureText} · ${target?.name||'Ручное направление'}${distance?' · '+distance:''} · поле ${this.fov.toFixed(3)}° · ${this.autofocus?'автофокус':'ручной фокус'}${d._limitBlocked?' · цель вне механического сектора':''}`;
    if(target){this.summary.textContent+='\n'+accessLabel(this._accessFor(target,this._targetAccess),this.access.result(target),this.ctx.orbit.simTime||0,this.access.version);const source=this._targetSource();if(source)this.summary.textContent+='\n'+source;}
    if(target?.kind==='star'&&d.filter==='solar-white')this.summary.textContent+='\nСолнечный фильтр гасит звёзды: выберите широкополосный';
    this.viewStatus.textContent=this._opticalBlocked?`${this.procedureText} · ${this._lineBlocked?'направление перекрыто станцией':gc.reason==='session-reserve'?'возврат по резерву сеанса':OPTICAL_BLOCK_NAMES[op.reason]||'оптический канал недоступен'}`:`${this.tracking?target?.name||'Сопровождение':'Ручное наведение'} · ${this.fov.toFixed(3)}°${d._limitBlocked?' · цель вне механического сектора':''}`;
    if(this._opticalBlocked&&this.tracking&&target){
      this.viewStatus.textContent+=`\n${target.name} · ${names[d.state]||d.state} · до цели ${(d.trackingErrorRad/D).toFixed(1)}°`;
      if(op.reason==='sun-interlock')this.viewStatus.textContent+=` · от Солнца ${(op.sunSeparationRad/D).toFixed(1)}°`;
    }
    if(this.tracking&&target&&!this._opticalBlocked){
      if(!this._targetAccess.reachable||this._targetAccess.occluder)this.viewStatus.textContent+='\n'+accessLabel(this._targetAccess,this.access.result(target),this.ctx.orbit.simTime||0,this.access.version);
      else if(d.trackingErrorRad>this.fov*D*.25)this.viewStatus.textContent+=`\nИдёт наведение · до цели ${(d.trackingErrorRad/D).toFixed(1)}°`;
      if((target.kind==='dso'&&!this.digital)||target.renderIndex===null)this.viewStatus.textContent+='\n'+this._targetSource();
    }
    const field=this._fieldInView;
    if(this.tracking&&target&&!this._opticalBlocked)this.viewStatus.textContent+=' · '+distance;
    if(field&&!this.tracking&&!this._opticalBlocked)this.viewStatus.textContent+='\n'+(this.catalog.byId.get(field.id)?.name||field.id)+' · '+this.catalog.distanceLabel(this.catalog.byId.get(field.id),this.camera.position);
    if(this.digital&&field&&!this._opticalBlocked)this.viewStatus.textContent+=`\nЦИФРОВОЙ АТЛАС DSO · фотографии, не текущая экспозиция${!this.tracking||field.id!==target?.id?' · '+(this.catalog.byId.get(field.id)?.name||field.id):''}`;
    if(this.ctx.time.paused)this.viewStatus.textContent+='\nПауза · привод и механизмы остановлены';
    this.archiveViewCredit.hidden=!this.viewing||!this.digital||!field||this._opticalBlocked;
    if(!this.archiveViewCredit.hidden)this.archiveViewCredit.textContent=`${field.id}${field.spectralBand?' · '+field.spectralBand:''} · ${field.credit} · ${field.licence}${field.id===this._archiveEntry?.id&&this._archiveState==='loading'?' · подробный кадр загружается':field.id===this._archiveEntry?.id&&this._archiveState==='error'?' · уменьшенная карта':''}${this.nativeDetail.enabled&&this.nativeDetail.resident?.record.id===field.id?' · подробный центральный фрагмент':''}`;
    this._drawInstrumentStatus();
    this.readout.textContent=`${gn[gc.state]||gc.state} · переход ${(gc.bridgeFraction*100).toFixed(0)}% · люки ${(gc.hatchFraction*100).toFixed(0)}%
Капсула ${gc.pressureKpa.toFixed(1)} кПа · переход ${(gc.bridgePressureKpa??0).toFixed(1)} кПа · резерв ${gc.resources.backupWh.toFixed(0)} Вт·ч · сеанс ${(gc.resources.sessionRemainingSeconds/60).toFixed(0)} мин
Кресло ${(gc.chair.position/D).toFixed(0)}° · сектор ±135° · наклон −5°…+85° · ${this.seated.phase==='seated'?'кресло закреплено':'вход в парковке'}${this.ctx.time.rate>10?' · механизмы фиксированы при ходе выше ×10':''}
${target?.name||'Каталог'} · ${names[d.state]||d.state} · ошибка ${(d.trackingErrorRad/D).toFixed(3)}°
Азимут ${(d.actualAz/D).toFixed(2)}° / высота ${(d.actualEl/D).toFixed(2)}° · поле ${this.fov.toFixed(3)}°
Фокус ${d.actualFocusMm.toFixed(3)} мм → ${d.focusMm.toFixed(3)} (оптическая цель ${op.focusTargetMm.toFixed(3)}) · пятно ${op.blurArcsec.toFixed(2)}″
Зеркала ${d.actualMirrorXArcsec.toFixed(1)}″ / ${d.actualMirrorYArcsec.toFixed(1)}″ · фильтр ${({'clear':'широкополосный','nd':'ND1','solar-white':'солнечный ND5','transition':'переход'})[d.actualFilter]||d.actualFilter}
${this._lineBlocked?'Линия зрения перекрыта станцией':op.blocked?`Канал закрыт: ${({shutter:'заслонка',parked:'парковка','solar-filter':'подготовка солнечного канала','sun-interlock':'защита от Солнца','solar-mode':'выберите солнечный режим','mechanism-moving':'движение механизма','gondola-interlock':'подготовка гондолы','gondola-docked':'гондола соединена со станцией'})[op.reason]||op.reason}`:'Канал открыт'} · крышка ${(d.mechanisms.cover.position*100).toFixed(0)}% закрыта${d.solarMode?' · солнечная субапертура 0,5 м':' · апертура 6 м'}
${d.solarMode?`Вход ${(op.incidentWatts).toFixed(0)} Вт · отражено ${(op.heatRejectedWatts).toFixed(0)} Вт
`:''}${limit}${this.digital&&this._archiveEntry?`\nАРХИВ DSO, не текущая экспозиция`:''}`;
    this.shutterButton&&(this.shutterButton.textContent=`Заслонка ${(d.mechanisms.shutter.position*100).toFixed(0)}% · ${d.shutterOpen?'закрыть':'открыть'}`);
  }
  _drawInstrumentStatus() {
    if(!this._panelCanvas)return;
    const c=this._panelCanvas.getContext('2d'),g=this.gondola,d=this.drive;
    c.fillStyle='#08191f';c.fillRect(0,0,1024,640);c.fillStyle='#d5ebe6';c.font='bold 32px sans-serif';
    c.fillText(this.procedureText,30,48,965);c.font='22px sans-serif';c.fillStyle='#9bb8ba';
    c.fillText(`Капсула ${g.pressureKpa.toFixed(1)} кПа · переход ${g.bridgePressureKpa.toFixed(1)} кПа · кресло ${(g.chair.position/D).toFixed(0)}°`,30,83);
    const rows=[['Каталог / привод',this.target?.name||'Выберите объект'],['Оптика и светофильтры',`Фокус ${d.actualFocusMm.toFixed(2)} мм · ${d.solarMode?'Солнечный канал':'Основная апертура'}`],
      ['Сопровождение / ручное',`${this.tracking?'Автоматическое':'Ручное'} · азимут ${(d.actualAz/D).toFixed(1)}° · высота ${(d.actualEl/D).toFixed(1)}°`],['Кадр слева · запись справа',this._recording?'Запись идёт':'Запись выключена']];
    for(let i=0;i<rows.length;i++){
      const y=110+i*122;c.strokeStyle='#42666c';c.strokeRect(28,y,968,104);c.font='30px sans-serif';c.fillStyle='#c9e3df';c.fillText(rows[i][0],48,y+40);
      c.font='24px sans-serif';c.fillStyle='#8faeb3';c.fillText(rows[i][1],48,y+78,920);
    }
    this._panelTexture.needsUpdate=true;
  }
  _appendLabelCandidate(entry,camera) {
    if(!entry?.local||!this.layers.has(entry.kind)||this._labelCandidateSet.has(entry)||!this.catalog.visible(entry,eye))return;
    this.catalog.point(entry,v);v.multiplyScalar(1000).applyMatrix4(camera.matrixWorldInverse);
    if(v.z>=0)return;v.applyMatrix4(camera.projectionMatrix);
    if(Math.abs(v.x)>1.15||Math.abs(v.y)>1.15)return;
    this._labelCandidates.push(entry);this._labelCandidateSet.add(entry);
  }
  _drawLabels() {
    const canvas=this.labels;this.lastLabelCount=0;
    if(!this.helmet||this.ctx.mode!=='play'||!this.ctx.player.state.suited||this.viewing||this.ctx.farCamera.layers.mask===0){
      // This canvas is owned by the helmet layer. Erase a previous active pass
      // once; an already blank inactive layer needs no layout/context/paint work.
      if(this._labelsPainted){const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);this._labelsPainted=false;}
      return;
    }
    const c=canvas.getContext('2d'),width=this.ctx.renderer.domElement.clientWidth,height=this.ctx.renderer.domElement.clientHeight;
    const ratio=Math.min(2,globalThis.devicePixelRatio||1),pixelWidth=Math.round(width*ratio),pixelHeight=Math.round(height*ratio);
    if(canvas.width!==pixelWidth||canvas.height!==pixelHeight){canvas.width=pixelWidth;canvas.height=pixelHeight;}
    c.setTransform(ratio,0,0,ratio,0,0);
    c.clearRect(0,0,width,height);this._labelsPainted=true;
    const camera=this.ctx.camera;camera.updateMatrixWorld();eye.copy(camera.position).multiplyScalar(.001);
    this.labelOcclusion?.prepare(camera);
    c.save();
    c.font='13px sans-serif';c.lineWidth=3;c.strokeStyle='rgba(0,5,12,.85)';c.fillStyle='#a7fff1';
    this._labelCandidates??=[];this._labelPrevious??=new Set();this._labelNext??=new Set();this._labelCandidateSet??=new Set();
    this._labelRects??=new Float32Array(70*4);
    const now=performance.now();let layerMask=0;
    for(let i=0;i<LABEL_KINDS.length;i++)if(this.layers.has(LABEL_KINDS[i]))layerMask|=1<<i;
    if(now-(this._labelCatalogueAt||-Infinity)>150||layerMask!==this._labelLayerMask||this._labelTarget!==this.target) {
      const candidates=this._labelCandidates,seen=this._labelCandidateSet;candidates.length=0;seen.clear();
      this._appendLabelCandidate(this.target,camera);for(const entry of this._labelPrevious)this._appendLabelCandidate(entry,camera);
      for(const entry of this.catalog.entries){if(candidates.length>=320)break;this._appendLabelCandidate(entry,camera);}
      this._labelCatalogueAt=now;this._labelLayerMask=layerMask;this._labelTarget=this.target;
    }
    let count=0;this._labelNext.clear();
    // Existing labels get priority and a smaller separation margin. There are no hard screen-grid boundaries
    // at which a one-pixel head movement swaps a city for its neighbour.
    for(let pass=0;pass<3;pass++)for(const entry of this._labelCandidates) {
      const retained=this._labelPrevious.has(entry),priority=entry===this.target?0:retained?1:2;
      if(priority!==pass||count>=70||!this.layers.has(entry.kind)||!this.catalog.visible(entry,eye))continue;
      this.catalog.point(entry,v);labelWorld.copy(v).multiplyScalar(1000);v.copy(labelWorld).applyMatrix4(camera.matrixWorldInverse);
      if(v.z>=0)continue;v.applyMatrix4(camera.projectionMatrix);
      // Celestial points lie beyond the NEAR scene's 6 km far plane; clip directions, not far depth.
      if(Math.abs(v.x)>.98||Math.abs(v.y)>.94)continue;
      const x=(v.x+1)*width/2,y=(1-v.y)*height/2;
      if(!entry._labelText||now-(entry._distanceTextAt||-Infinity)>250){
        entry._labelText=`· ${entry.name} · ${this.catalog.distanceLabel(entry,eye)}`;entry._labelWidth=c.measureText(entry._labelText).width;entry._distanceTextAt=now;
      }
      const text=entry._labelText,x1=x+entry._labelWidth,y0=y-14,y1=y+5,margin=retained?2:9;
      if(x1>width-4)continue;
      let overlaps=false;for(let i=0;i<count;i++){const k=i*4,r=this._labelRects;if(x<r[k+2]+margin&&x1>r[k]-margin&&y0<r[k+3]+margin*.5&&y1>r[k+1]-margin*.5){overlaps=true;break;}}
      if(overlaps)continue;
      if(!this.viewing&&this.labelOcclusion?.occluded(labelWorld))continue;
      const k=count*4;this._labelRects[k]=x;this._labelRects[k+1]=y0;this._labelRects[k+2]=x1;this._labelRects[k+3]=y1;
      c.strokeText(text,x,y);c.fillText(text,x,y);this._labelNext.add(entry);count++;
    }
    const previous=this._labelPrevious;this._labelPrevious=this._labelNext;this._labelNext=previous;
    this.lastLabelCount=count;c.restore();
  }
  _captureFrame(reuseRaw=false) {
    const gl=this.ctx.renderer,old=gl.getRenderTarget();
    try{
      if(reuseRaw){const response=this.opticalResponse;response.update(this.drive.optics,this.fov,640,360);response.material.uniforms.uBlocked.value=response.pass.uniforms.uBlocked.value=this._opticalBlocked?1:0;response.apply(gl,this.rawFeed.texture,this.captureTarget,true);}
      else this._renderOptical(this.captureTarget);
      gl.readRenderTargetPixels(this.captureTarget,0,0,640,360,this.captureBytes);
    }
    finally{gl.setRenderTarget(old);}
    const src=this.captureBytes,dst=this.captureImage.data;
    for(let y=0;y<360;y++)for(let x=0;x<640;x++){const a=((359-y)*640+x)*4,b=(y*640+x)*4;dst[b]=src[a];dst[b+1]=src[a+1];dst[b+2]=src[a+2];dst[b+3]=255;}
    this.captureCtx.putImageData(this.captureImage,0,0);this.captureCtx.fillStyle='#8fffe6';this.captureCtx.font='14px monospace';
    const field=this.digital?this._fieldInView:null,name=field?(this.catalog.byId.get(field.id)?.name||field.id):this.tracking?this.target?.name||'':'Ручной обзор';
    this.captureCtx.fillText(`${field?'АРХИВ DSO':'ОПТИКА'} · ${name} · ${new Date(this.ctx.time.utcMs()).toISOString()}`,8,20);
  }
  snapshot() { this._captureFrame();const id=this.digital&&this._fieldInView?this._fieldInView.id:this.tracking?this.target?.id:'sky';this.captureCanvas.toBlob(blob=>this._download(blob,`aurora-${id||'sky'}.png`)); }
  record() {
    if(this._recording){this._recording.stop();this.recordButton.textContent='Запись видео';return;}
    if(!globalThis.MediaRecorder||!this.captureCanvas.captureStream){this.ctx.hud?.notify?.('Запись видео недоступна в этом браузере');return;}
    const stream=this.captureCanvas.captureStream(8),recorder=new MediaRecorder(stream),chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=()=>{this._download(new Blob(chunks,{type:recorder.mimeType}),'aurora-telescope.webm');stream.getTracks().forEach(t=>t.stop());this._recording=null;};
    recorder.start(1000);this._recording=recorder;this.recordButton.textContent='■ Остановить запись';
  }
  _download(blob,name) { if(!blob)return;const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000); }
}
