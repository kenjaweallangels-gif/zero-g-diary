import {SaveMenu} from './SaveMenu.js';
import { el, add, setText, show, setClass } from './dom.js';
import { loadControls, controlsTable, FALLBACK_CONTROLS } from './Controls.js';
import { TimeControls } from './TimeControls.js';
import {PILOT_CONTROL_HELP} from '../shuttle/PilotControls.js';
import {pilotScenarioSearch,pilotScenarioEntryAllowed} from '../shuttle/PilotScenarioEntry.js';

const QUALITIES = [['ultra', 'Ультра'], ['high', 'Высокое'], ['medium', 'Среднее'], ['low', 'Низкое']];
const VOLUME_KEY = 'hud.volume';

/** Start menu / pause overlay and the help overlay (H). */
export class Menu {
  constructor(root, ctx, hud) {
    this.ctx = ctx;
    this.hud = hud;
    this.visible = false;
    this.paused = false;        // true when shown as the pause overlay
    this.el = el('div', 'menu hidden');
    const card = el('div', 'menu-card');
    this.el.append(card);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());

    // title
    const name = typeof ctx.station?.name === 'string' ? ctx.station.name.trim() : '';
    const title = name ? (name.includes('«') ? `Станция ${name}` : `Станция «${name.toUpperCase()}»`) : 'Орбитальная станция';
    this.h1 = el('h1');
    this.kicker = el('small', '', 'НИЗКАЯ ОКОЛОЗЕМНАЯ ОРБИТА · 410 KM · 51.6°');
    this.h1Text = document.createTextNode(title);
    this.h1.append(this.kicker, this.h1Text);
    this.title = title;
    this.versionEl=el('div','menu-version','Версия…');
    card.append(this.h1,this.versionEl);

    // left column
    const left = el('div', 'menu-left');
    this.desc = el('p', 'menu-desc', 'Вы — бортинженер станции. Проплывите по модулям — лаборатории, узлам, жилым отсекам, оранжерее, куполу — или поднимитесь по спице во вращающееся кольцо с искусственной тяжестью. Чтобы выйти наружу, наденьте скафандр в шлюзе, закройте внутренний люк, сбросьте давление и откройте наружный люк: страховочный трос, поручни и ранец SAFER — ваши единственные средства передвижения. Внизу — Земля, за 92 минуты станция делает полный виток.');
    left.append(this.desc);
    this.stationDescription=this.desc.textContent;
    const actions = el('div', 'menu-actions');
    this.startBtn = el('button', 'btn primary', 'НАЧАТЬ'); this.startBtn.type = 'button';
    this.startBtn.addEventListener('click', () => this.hud.startFromMenu());
    this.observerBtn = el('button', 'btn', 'КАМЕРА ОБЗОРА'); this.observerBtn.type = 'button';
    this.observerBtn.addEventListener('click', () => { this.hud.hideMenu(); try { if (ctx.mode === 'free') ctx.app?.leaveFreeCamera?.('observer'); else if (ctx.app?.mode !== 'observer') ctx.app?.toggleMode?.(); } catch (e) { console.warn(e); } });
    this.freeBtn = el('button', 'btn', 'СВОБОДНАЯ КАМЕРА'); this.freeBtn.type = 'button';
    this.freeBtn.title = 'Полёт куда угодно: вокруг станции, над Землёй, к Луне (F7)';
    this.freeBtn.addEventListener('click', () => { this.hud.hideMenu(); try { if (ctx.mode !== 'free') ctx.app?.toggleFreeCamera?.(); } catch (e) { console.warn(e); } });
    this.guideBtn=el('button','btn','СИСТЕМЫ И УПРАВЛЕНИЕ · F1');this.guideBtn.type='button';
    this.guideBtn.addEventListener('click',()=>this.hud.openGuide());
    this.flightBtn=el('button','btn','ПИЛОТИРУЕМЫЙ ПОЛЁТ');this.flightBtn.type='button';this.flightBtn.dataset.action='new-pilot-flight';
    this.flightBtn.addEventListener('click',()=>{if(!pilotScenarioEntryAllowed(ctx.app))return;show(this.flightEntry,true);this.flightLaunch.focus();});
    add(actions, this.startBtn, this.observerBtn, this.freeBtn,this.flightBtn,this.guideBtn);
    this.quitBtn=el('button','btn','ВЫЙТИ ИЗ ИГРЫ');this.quitBtn.type='button';this.quitBtn.dataset.action='quit-game';
    this.quitBtn.onclick=()=>this._confirmQuit();actions.append(this.quitBtn);
    this.quitConfirm=el('section','menu-field hidden');this.quitConfirm.setAttribute('role','alertdialog');this.quitConfirm.setAttribute('aria-label','Выход из игры');
    const quitNote=el('p','menu-note','Несохранённый прогресс будет потерян. Выйти из игры?');
    const quitYes=el('button','btn','ВЫЙТИ БЕЗ СОХРАНЕНИЯ');quitYes.type='button';quitYes.dataset.action='confirm-quit';
    const leave=()=>{if(window.orbitalDesktop?.quit)window.orbitalDesktop.quit();else{window.close();quitNote.textContent='Если вкладка осталась открыта, закройте её средствами браузера.';}};quitYes.onclick=leave;
    this.saveQuit=el('button','btn','СОХРАНИТЬ И ВЫЙТИ');this.saveQuit.type='button';this.saveQuit.dataset.action='save-and-quit';this.saveQuit.onclick=()=>this.saves.run(async()=>{await ctx.app.saves.save();leave();return 'Прогресс сохранён';});
    const quitNo=el('button','btn','ОСТАТЬСЯ');quitNo.type='button';quitNo.onclick=()=>{show(this.quitConfirm,false);this.quitBtn.focus();};this.quitConfirm.append(quitNote,this.saveQuit,quitYes,quitNo);
    left.append(actions,this.quitConfirm);
    this.flightEntry=el('section','menu-field hidden');this.flightEntry.setAttribute('aria-label','Новый пилотируемый полёт');
    const flightNote=el('p','menu-note','Новый полёт начнётся в кресле закрытого корабля у H1. Текущий сеанс станции будет завершён. Отстыковка, манёвры и возврат — под вашим управлением.');
    const flightActions=el('div','menu-actions');this.flightLaunch=el('button','btn primary','НАЧАТЬ НОВЫЙ ПОЛЁТ');this.flightLaunch.type='button';this.flightLaunch.dataset.action='launch-pilot-flight';
    const flightCancel=el('button','btn','НАЗАД');flightCancel.type='button';flightCancel.dataset.action='cancel-pilot-flight';flightCancel.onclick=()=>{show(this.flightEntry,false);this.flightBtn.focus();};
    this.flightLaunch.onclick=()=>{if(!pilotScenarioEntryAllowed(ctx.app))return;location.search=pilotScenarioSearch(location.search);};
    flightActions.append(this.flightLaunch,flightCancel);this.flightEntry.append(flightNote,flightActions);left.append(this.flightEntry);

    const recovery = el('div', 'menu-field');
    recovery.append(el('label', '', 'ВОЗВРАТ ПЕРСОНАЖА'));
    const recoveryActions = el('div', 'menu-actions');
    for (const [where, label] of [['outside', 'К шлюзу станции'], ['inside', 'Внутрь станции']]) {
      const b = el('button', 'btn', label); b.type = 'button';
      b.addEventListener('click', () => ctx.app.recoverPlayer(where)); recoveryActions.append(b);
    }
    recovery.append(recoveryActions); left.append(recovery);
    this.recoveryField=recovery;

    const mapBtn = el('button', 'btn', 'КАРТА И ОБЗОР СТАНЦИИ'); mapBtn.type = 'button';
    mapBtn.addEventListener('click', () => this._showStationMap());
    left.append(mapBtn);

    // time controls (pause menu: the clock itself is paused by the menu; the chosen rate applies on return)
    this.timeField = el('div', 'menu-field');
    this.timeCtl = new TimeControls(ctx, { title: 'ХОД ВРЕМЕНИ', compact: true });
    this.timeField.append(this.timeCtl.el);
    left.append(this.timeField);

    // quality
    const qf = el('div', 'menu-field');
    const ql = el('label'); ql.append(el('span', '', 'КАЧЕСТВО ГРАФИКИ'), el('span', '', 'перезапуск сцены'));
    const seg = el('div', 'seg');
    const cur = ctx.quality?.preset;
    for (const [id, label] of QUALITIES) {
      const b = el('button', id === cur ? 'on' : '', label); b.type = 'button';
      b.addEventListener('click', () => { if (id === cur) return; const p = new URLSearchParams(location.search); p.set('quality', id); location.search = p.toString(); });
      seg.append(b);
    }
    add(qf, ql, seg);
    left.append(qf);

    const presentation=el('div','menu-field');presentation.append(el('label','','ВИД И ИНТЕРФЕЙС'));
    const presentationActions=el('div','menu-actions');
    this.cleanViewBtn=el('button','btn');this.cleanViewBtn.type='button';this.cleanViewBtn.dataset.action='clean-view';
    this.cleanViewBtn.onclick=()=>hud.setCleanView(!hud.cleanView);
    this.fpsBtn=el('button','btn');this.fpsBtn.type='button';this.fpsBtn.dataset.action='show-fps';this.fpsBtn.onclick=()=>hud.setShowFps(!hud.showFps);
    presentationActions.append(this.cleanViewBtn,this.fpsBtn);
    presentation.append(presentationActions,el('p','menu-note','F4 — убрать или вернуть интерфейс для съёмки. Предупреждения и авторство неба сохраняются. Esc — меню, F1 — справочник.'));
    left.append(presentation);this.syncPresentation();

    const pf = el('div', 'menu-field');
    pf.append(el('label', '', 'ДВИЖЕНИЕ В НЕВЕСОМОСТИ'));
    const pseg = el('div', 'seg');
    this.physicsButtons = [];
    for (const [id, label] of [['contact', 'Естественное (инерция)'], ['assisted', 'Упрощённое']]) {
      const b = el('button', ctx.player?.iva?.movementMode === id ? 'on' : '', label); b.type = 'button';
      b.addEventListener('click', () => {
        ctx.player?.iva?.setMovementMode(id);
        for (const [mode, button] of this.physicsButtons) setClass(button, 'on', mode === id);
      });
      this.physicsButtons.push([id, b]); pseg.append(b);
    }
    pf.append(pseg, el('div', 'menu-note', 'Естественное: движение и тормоз V требуют достижимой опоры; после толчка сохраняется инерция. Упрощённое: WASD и V помогают разгоняться и тормозить без опоры. Space — вверх, без дополнительного случайного толчка вперёд.'));
    left.append(pf);
    this.physicsField=pf;

    // Start location is offered only before starting a new station session.
    const sf = el('div', 'menu-field');
    const sl = el('label'); sl.append(el('span', '', 'НАЧАЛО'));
    const sseg = el('div', 'seg');
    this.startChoice = ['airlock','interior-suit'].includes(ctx.player?.startView) ? ctx.player.startView : 'inside';
    this.startButtons = [];
    for (const [id, label] of [['inside', 'Внутри станции'], ['airlock', 'В шлюзе, в скафандре'], ['interior-suit', 'У стенда скафандров']]) {
      const b = el('button', id === this.startChoice ? 'on' : '', label); b.type = 'button';
      b.addEventListener('click', () => { this.startChoice = id; for (const [bid, bb] of this.startButtons) setClass(bb, 'on', bid === id); });
      this.startButtons.push([id, b]);
      sseg.append(b);
    }
    add(sf, sl, sseg);
    this.startField = sf;
    left.append(sf);

    this.saves=new SaveMenu(this,ctx);

    // volume
    const vf = el('div', 'menu-field');
    const vl = el('label'); const vlab = el('span', '', 'ГРОМКОСТЬ'); this.volVal = el('span', '', '100%'); vl.append(vlab, this.volVal);
    this.vol = el('input'); this.vol.type = 'range'; this.vol.min = '0'; this.vol.max = '1'; this.vol.step = '0.05';
    let v0 = 1; try { const s = localStorage.getItem(VOLUME_KEY); if (s !== null && Number.isFinite(parseFloat(s))) v0 = Math.max(0, Math.min(1, parseFloat(s))); } catch (_) { /* storage blocked */ }
    this.vol.value = String(v0);
    this.vol.addEventListener('input', () => this._applyVolume(parseFloat(this.vol.value), true));
    const muteRow = el('div', 'menu-note');
    this.muteBtn = el('button', 'btn-s', ''); this.muteBtn.type = 'button'; this.muteBtn.style.cssText = 'padding:4px 10px;background:rgba(12,24,40,.6);border:1px solid var(--line);border-radius:2px;font-size:11px';
    this.muteBtn.addEventListener('click', () => { const a = ctx.audio; if (!a) return; try { a.muted = !a.muted; } catch (_) { /* stub */ } this._renderMute(); });
    muteRow.append(this.muteBtn);
    add(vf, vl, this.vol, muteRow);
    left.append(vf);
    this._applyVolume(v0, false);
    this._renderMute();

    this.note = el('div', 'menu-note', 'Esc — меню · H — помощь · F6 — камера обзора · F7 — свободная камера · T, [ ] — ход времени · P — пауза');
    left.append(this.note);

    // right column: controls
    const right = el('div', 'menu-right');
    right.append(el('h3', '', 'УПРАВЛЕНИЕ'));
    this.ctlWrap = el('div', 'menu-scroll');
    this.ctlWrap.append(controlsTable(FALLBACK_CONTROLS));
    right.append(this.ctlWrap);
    add(card, left, right);

    // help overlay
    this.help = el('div', 'help hidden');
    const hh = el('h2'); hh.append(el('span', '', 'УПРАВЛЕНИЕ'), el('small', '', 'H / Esc — закрыть')); this.help.append(hh);
    this.helpTable = el('div'); this.helpTable.append(controlsTable(FALLBACK_CONTROLS)); this.help.append(this.helpTable);
    this.help.append(el('p', '', 'Трос ограничивает удаление от шлюза 25 м. Для возвращения подтяните трос (R) или держитесь за поручни. Расход топлива ранца растёт при форсаже — следите за индикатором.'));
    const systems=el('button','btn','Назначение систем, кнопок и рычагов · F1');systems.type='button';systems.onclick=()=>this.hud.openGuide();this.help.append(systems);
    root.append(this.el, this.help);

    loadControls().then((list) => {
      this.stationControls=list;
      if(ctx.mode==='pilot')return;
      this.ctlWrap.replaceChildren(controlsTable(list));
      this.helpTable.replaceChildren(controlsTable(list));
    });
  }

  _confirmQuit(){this.saveQuit.disabled=!this.ctx.app.saves||!!this.ctx.app.saves.reason();this.saveQuit.title=this.ctx.app.saves?.reason()||'';show(this.quitConfirm,true);this.quitConfirm.querySelector('[data-action=confirm-quit]').focus();}

  _showStationMap() {
    if (!this.mapOverlay) {
      const overlay = el('div');
      overlay.style.cssText = 'position:fixed;inset:12px;z-index:1000;background:#0a101b;border:1px solid #40546c;border-radius:10px;display:flex;flex-direction:column;overflow:hidden';
      overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-label', 'Карта станции');
      const close = el('button', 'btn-s', 'ЗАКРЫТЬ КАРТУ · Esc'); close.type = 'button';
      close.style.cssText = 'align-self:flex-end;margin:8px';
      const frame = el('iframe'); frame.src = './station-map-app.html'; frame.title = 'Интерактивный атлас станции Аврора';
      frame.style.cssText = 'width:100%;flex:1;border:0;background:#0a101b';
      const hide = () => { overlay.style.display = 'none'; this.startBtn.focus(); };
      close.addEventListener('click', hide);
      window.addEventListener('message', e => { if (e.source === frame.contentWindow && e.data === 'aurora:close-map') hide(); });
      overlay.append(close, frame); document.body.append(overlay);
      this.mapOverlay = overlay;
    }
    this.mapOverlay.style.display = 'flex';
    this.mapOverlay.querySelector('iframe').focus();
  }

  _applyVolume(v, persist) {
    const vol = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    setText(this.volVal, `${Math.round(vol * 100)}%`);
    try { this.ctx.audio?.setParam?.('volume', vol); } catch (_) { /* stub audio */ }
    if (persist) { try { localStorage.setItem(VOLUME_KEY, String(vol)); } catch (_) { /* storage blocked */ } }
  }

  _renderMute() {
    let m = false; try { m = !!this.ctx.audio?.muted; } catch (_) { /* ignore */ }
    const shortcut=this.ctx.mode==='pilot'?'':' (M)';
    setText(this.muteBtn, (m ? 'Звук: выкл' : 'Звук: вкл')+shortcut);
  }

  syncPresentation(){
    setText(this.cleanViewBtn,this.hud.cleanView?'Вернуть интерфейс · F4':'Чистый кадр · F4');
    this.cleanViewBtn.setAttribute('aria-pressed',String(this.hud.cleanView));
    setText(this.fpsBtn,this.hud.showFps?'Счётчик FPS: вкл':'Счётчик FPS: выкл');
    this.fpsBtn.setAttribute('aria-pressed',String(this.hud.showFps));
  }

  /** show({pause}) — pause overlay shows «ПРОДОЛЖИТЬ». */
  syncMode(){
    const pilot=this.ctx.mode==='pilot';if(this.pilotMode===pilot)return;this.pilotMode=pilot;
    show(this.flightBtn,!pilot);show(this.flightEntry,false);
    this.observerBtn.disabled=pilot;this.freeBtn.disabled=pilot;show(this.recoveryField,!pilot);show(this.physicsField,!pilot);show(this.startField,!this.paused&&!pilot);
    const list=pilot?PILOT_CONTROL_HELP.map(([key,ru])=>({key,ru})):this.stationControls||FALLBACK_CONTROLS;
    this.ctlWrap.replaceChildren(controlsTable(list));this.helpTable.replaceChildren(controlsTable(list));
    setText(this.desc,pilot?'Вы уже закреплены в кресле закрытого корабля. U — отстыковка, W/S, A/D, R/F — перемещение реактивными двигателями, стрелки и Q/E — вращение. Следите за топливом и приборами своего порта. B — местный возврат, C — захват у порта.':this.stationDescription);
    setText(this.note,pilot?'Esc — меню · мышь — осмотр кабины · P — пауза · H — удержание ориентации · F1 — системы': 'Esc — меню · H — помощь · F6 — камера обзора · F7 — свободная камера · T, [ ] — ход времени · P — пауза');
  }
  show({ pause = false } = {}) {
    this.syncMode();show(this.quitConfirm,false);
    show(this.flightEntry,false);this.flightBtn.disabled=!pilotScenarioEntryAllowed(this.ctx.app);
    this.paused = pause;
    setText(this.startBtn, pause ? 'ПРОДОЛЖИТЬ' : 'НАЧАТЬ');
    this.h1Text.nodeValue = pause ? 'ПАУЗА' : this.title;
    setText(this.kicker, pause ? this.title.toUpperCase() : 'НИЗКАЯ ОКОЛОЗЕМНАЯ ОРБИТА · 410 KM · 51.6°');
    show(this.desc, !pause);
    show(this.startField, !pause&&!this.pilotMode);
    this._renderMute();this.saves.refresh();show(this.saves.confirmation,false);
    for (const [mode, button] of this.physicsButtons) setClass(button, 'on', mode === this.ctx.player?.iva?.movementMode);
    show(this.el, true);
    this.visible = true;
  }

  hide() { show(this.el, false); this.visible = false; }

  /** ~10 Hz while the menu is open. */
  updateText() { if (this.visible){this.saves.sync();this.timeCtl.update();this.flightBtn.disabled=this.flightLaunch.disabled=!pilotScenarioEntryAllowed(this.ctx.app);} }

  get helpVisible() { return !this.help.classList.contains('hidden'); }
  showHelp(on) { show(this.help, on); }
}
