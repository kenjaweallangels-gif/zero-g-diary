import {el,setText,show,setClass} from './dom.js';
import {ContextTelemetry} from './ContextTelemetry.js';
import './context-indicators.css';
const f=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—';
const PHASE={docked:'Пристыкован',unlatching:'Расстыковка',free:'Свободный полёт',capturing:'Мягкий захват',relatching:'Закрытие замков'};
const HOST={ship:'Кабина',station:'Станция',space:'Космос',unknown:'Неизвестно',none:'Нет данных'};
const SPEED={станции:'Отн. станции',кольца:'Отн. кольца',гондолы:'Отн. гондолы'};
const attribute=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
function metric(parent){
 const row=el('div','context-metric'),label=el('span','context-metric-label'),reading=el('span','context-metric-reading'),value=el('span','context-metric-number','—'),unit=el('span','context-metric-unit');
 reading.append(value,unit);row.append(label,reading);parent.append(row);return{row,label,value,unit};
}
function reading(m,label,value,unit,precision=1){
 setText(m.label,label);setText(m.value,f(value,precision));setText(m.unit,unit);attribute(m.row,'data-known',String(Number.isFinite(value)));attribute(m.row,'aria-label',`${label}: ${Number.isFinite(value)?`${f(value,precision)} ${unit}`:'нет данных'}`);
}
function describe(card,status,detail,tone='quiet'){
 setText(card.status,status);setText(card.detail,detail);attribute(card.card,'data-tone',tone);attribute(card.card,'aria-description',detail);attribute(card.status,'title',status);attribute(card.detail,'title',detail);setClass(card.card,'context-alert',tone==='alert');
}

/** Peripheral overview and an explicit instrument drawer. The centre stays
 * available for the actual scene. Existing panels and commands retain ownership.
 */
export class ContextDeck{
 constructor(root,ctx,hud){
  this.ctx=ctx;this.hud=hud;this.expanded=false;this.visible=false;this.telemetry=new ContextTelemetry();this.sample={};this.el=el('section','context-deck context-indicators');this.el.setAttribute('aria-label','Обзор станции, персонажа и корабля');
  this.helmetDrawer=el('div','context-helmet-instruments');this.helmetDrawer.setAttribute('aria-label','Приборы персонажа');for(const p of hud.helmet.el.querySelectorAll('.hp'))this.helmetDrawer.append(p);hud.helmet.el.append(this.helmetDrawer);
  this.rail=el('div','context-rail');this.cards={};
  for(const[id,title]of[['station','СТАНЦИЯ'],['actor','ПЕРСОНАЖ'],['ship','КОРАБЛЬ']]){
   const card=el('section','context-card'),header=el('div','context-card-header'),heading=el('h2','context-card-title',title),status=el('span','context-card-status','Нет данных'),value=el('div','context-card-value'),detail=el('div','context-card-detail','Нет данных');card.dataset.subject=id;card.setAttribute('aria-label',title);header.append(heading,status);card.append(header,value,detail);this.rail.append(card);this.cards[id]={card,status,value,detail,primary:metric(value),secondary:metric(value)};
  }
  this.camera=el('div','context-camera','');this.rail.append(this.camera);this.actions=el('nav','context-actions');this.actions.setAttribute('aria-label','Приборы и быстрые команды');
  this.toggle=el('button','context-action context-instruments','Приборы');this.toggle.type='button';this.toggle.setAttribute('aria-expanded','false');this.toggle.title='Tab — перейти к кнопкам; Enter — открыть приборы';this.toggle.onclick=e=>{this.setExpanded(!this.expanded);if(e.detail)this.toggle.blur();};this.actions.append(this.toggle);this.quick=[];
  for(const[code,label,tip,optional]of[['KeyU','Отстыковка','Начать расстыковку · U',true],['KeyB','Возврат','Местный возврат к своему узлу · B',true],['KeyC','Захват','Начать мягкий захват · C',true],['KeyX','Тяга 0','Отключить основную тягу · X',false],['KeyV','Вид','Кабина / внешний вид · V',false],['KeyJ','Рукоятка','Курсор рукоятки в кабине · J',false]]){
   const b=el('button','context-action'+(optional?' context-optional':'')+(code==='KeyX'?' context-cut':''),label);b.type='button';b.dataset.quickCommand=code;b.title=tip;const key=el('kbd','context-shortcut',code.slice(3));key.setAttribute('aria-hidden','true');b.append(key);b.onclick=e=>{if(hud.pilot.queueCommand(code)&&e.detail)b.blur();};this.actions.append(b);this.quick.push([code,b]);
  }
  this.menu=el('button','context-action','Меню');this.menu.type='button';this.menu.onclick=()=>hud.showMenu({pause:true});this.actions.append(this.menu);this.el.append(this.rail,this.actions);root.append(this.el);root.classList.add('deck-active');
  this._escape=e=>{if(e.code==='Escape'&&this.visible&&this.expanded&&!hud.alerts?.expanded&&ctx.input?.enabled){e.preventDefault();e.stopImmediatePropagation();this.setExpanded(false);ctx.input.leaveKeyboardFocus();}};window.addEventListener('keydown',this._escape,true);
 }
 setExpanded(on){
  if(on)this.ctx.app?.pilotContext?.gripInteraction?.setActive(false);
  this.expanded=!!on;this.hud.pilot.releaseManualHolds();if(!this.expanded&&this.ctx.input?.keyboardFocusPanel===this.hud.root)this.ctx.input.leaveKeyboardFocus();setClass(this.hud.root,'panels-open',this.expanded);this.toggle.setAttribute('aria-expanded',String(this.expanded));this.hud._layers();
 }
 setVisible(on){this.visible=on;show(this.el,on);this.el.inert=!on;this.el.setAttribute('aria-hidden',String(!on));this.syncFocus();}
 syncFocus(){
  const input=this.ctx.input;if(!input||input.textFocusActive)return;const alerts=this.hud.alerts;const own=(this.visible||alerts?.enabled&&alerts.model.active.length>0)&&!this.ctx.observatory?.opened&&!this.ctx.observatory?.viewing;
  if(own)input.keyboardFocusPanel=this.hud.root;
  else if(input.keyboardFocusPanel===this.hud.root){input.leaveKeyboardFocus?.();input.keyboardFocusPanel=null;}
 }
 updateText(){
  const s=this.telemetry.sample(this.ctx,this.sample),c=this.ctx.app?.pilotContext,input=this.ctx.input;
  const station=this.cards.station,actor=this.cards.actor,ship=this.cards.ship;
  reading(station.primary,'Высота',s.stationAltitudeKm,'км');reading(station.secondary,'Скорость',s.stationSpeedKms,'км/с',3);
  describe(station,Number.isFinite(s.stationAltitudeKm)&&Number.isFinite(s.stationSpeedKms)?'Орбита':'Нет данных',s.environmentKnown?`Сервисный отсек · ${f(s.pressureKpa)} кПа`:'Давление: нет данных');
  reading(actor.primary,SPEED[s.actorSpeedReference]||'Скорость',s.actorSpeedMps,'м/с',2);
  if(s.actorSuited)reading(actor.secondary,'O₂ скаф.',s.actorOxygenPercent,'%',0);
  else if(s.actorHost==='ship')reading(actor.secondary,'Давление',s.cabinPressureKpa,'кПа');
  else reading(actor.secondary,'Тяжесть',s.actorGravityG,'g',2);
  describe(actor,HOST[s.actorHost],`${s.actorLocation}${s.actorSuited?` · заряд скаф. ${Number.isFinite(s.actorPowerPercent)?`${f(s.actorPowerPercent,0)}%`:'неизвестен'}`:''}${s.actorSpeedReference==='—'?' · система скорости неизвестна':''}`);attribute(actor.card,'data-host',s.actorHost);
  reading(ship.primary,'Топливо',s.shipFuelKg,'кг');reading(ship.secondary,'Свой узел',s.shipRangeM,'м',2);
  const powerWarning=!s.shipPowerKnown?'Питание приборов: нет данных':s.shipPowerStatus==='reserve'?`Приборы: малый остаток ${f(s.shipPowerPercent,0)}%`:s.shipPowerStatus==='depleted'?'Батарея приборов разряжена':s.shipPowerStatus==='off'?'Экраны и свет выключены':'';
  const powerStatus=s.shipPowerKnown?(s.shipPowerStatus==='depleted'?'Разряд':s.shipPowerStatus==='reserve'?'Резерв':s.shipPowerStatus==='off'?'Экраны выкл.':''):'';
  const fault=typeof s.shipFault==='string'?s.shipFault:'';
  const descentReason=fault.startsWith('Низкий полёт:')||fault.startsWith('Предел расчёта снижения:')||fault.startsWith('Предел сближения с рельефом:')?fault:'';
  const destroyed=s.shipPhase==='destroyed';
  describe(ship,!s.shipPresent?'Нет корабля':destroyed?'Разрушен':s.shipFault?'Пауза полёта':!s.shipValid?'Нет данных':powerStatus||PHASE[s.shipPhase]||'Нет состояния',destroyed?'Сеанс завершён · теплозащиты нет':!s.shipPresent?'Нет корабля под управлением':descentReason||powerWarning||`Сближение ${f(s.shipClosingMps,2)} м/с`,destroyed||s.shipFault?'alert':s.shipPowerKnown&&['reserve','depleted'].includes(s.shipPowerStatus)?'warning':'quiet');
  setText(this.camera,s.camera);setText(this.toggle,this.expanded?'Убрать приборы':'Приборы');
  const pilot=this.ctx.mode==='pilot',free=s.shipPhase==='free',active=pilot&&!!c?.active&&!c.fault&&!!input?.enabled;
  for(const[code,b]of this.quick){show(b,pilot);b.disabled=!active||(code==='KeyJ'?!c.gripInteraction||c.cameraMode!=='cockpit':code==='KeyV'?!c.cameraRig:code==='KeyU'?!['docked','relatching'].includes(s.shipPhase):!free);if(code==='KeyJ')b.setAttribute('aria-pressed',String(!!c?.gripInteraction?.active));}
  this.syncFocus();
 }
 dispose(){window.removeEventListener('keydown',this._escape,true);if(this.ctx.input?.keyboardFocusPanel===this.hud.root){this.ctx.input.leaveKeyboardFocus?.();this.ctx.input.keyboardFocusPanel=null;}this.el.remove();}
}
