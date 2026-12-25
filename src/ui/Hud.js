import './hud.css';
import { el, setText, show } from './dom.js';
import {RoomLighting} from './RoomLighting.js';
import {resolveGameVersion} from './Version.js';
import { Loading } from './Loading.js';
import { Helmet } from './Helmet.js';
import { ObserverPanel } from './Observer.js';
import { FreePanel } from './FreePanel.js';
import {PilotPanel} from './PilotPanel.js';
import {ContextDeck} from './ContextDeck.js';
import {ContextAlerts} from './ContextAlerts.js';
import { rateLabel, rateMeaning } from '../core/Time.js';
import { Notifications } from './Notifications.js';
import {PilotDialogueView} from './PilotDialogueView.js';
import { Menu } from './Menu.js';
import { SystemGuide } from './SystemGuide.js';
import {SKY_BACKGROUND} from '../world/SkyBackground.js';

/**
 * HUD module (docs/ARCHITECTURE.md): loading screen, start/pause menu, helmet HUD (play mode),
 * observer panel (observer mode), help overlay (H), notifications, FPS counter.
 *
 *   hud.showLoading(text) / hideLoading() / setProgress(0..1)
 *   hud.showMenu({pause}) / hideMenu()          (App calls these; Esc / pointer-lock loss open the pause overlay)
 *   hud.notify(text, {kind: 'radio'|'info'|'warn'|'alert'})
 *   hud.toggleHelp()
 *   hud.update(dt, ctx)                          DOM text at <= 10 Hz, canvases / marker at <= 30 Hz
 * Debug: ?menu=1 shows the start menu even in shot mode.
 */
/** "3 ч 20 мин" / "2 сут 4 ч" for the jump notification. */
function fmtDuration(s) {
  if (s < 3600) return `${Math.round(s / 60)} мин`;
  if (s < 86400) { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return m ? `${h} ч ${m} мин` : `${h} ч`; }
  const d = Math.floor(s / 86400), h = Math.round((s % 86400) / 3600); return h ? `${d} сут ${h} ч` : `${d} сут`;
}

export class Hud {
  constructor(ctx) {
    this.ctx = ctx;
    this.root = el('div', 'hud');
    this.pilotDialogue=new PilotDialogueView(this.root);
    (ctx.uiRoot || document.body).appendChild(this.root);
    this.cleanView=ctx.params?.get?.('cleanview')==='1';
    this.showFps=ctx.params?.get?.('fps')==='1';
    this.root.classList.toggle('clean-view',this.cleanView);

    const name = typeof ctx.station?.name === 'string' ? ctx.station.name.trim() : '';
    this.loading = new Loading(this.root, { title: name ? `СТАНЦИЯ «${name.toUpperCase()}»` : 'ОРБИТАЛЬНАЯ СТАНЦИЯ', subtitle: 'ВЫХОД В ОТКРЫТЫЙ КОСМОС · НОО 410 KM' });
    this.helmet = new Helmet(this.root, ctx);
    this.observer = new ObserverPanel(this.root, ctx, this);
    this.free = new FreePanel(this.root, ctx, this);
    this.pilot = new PilotPanel(this.root,ctx,this);
    this.notifications = new Notifications(this.root,{mode:ctx.mode});
    this.lockHint = el('div', 'prompt hidden');
    this.lockHint.style.cssText = 'top:auto;bottom:calc(var(--inset-y) + 6px);font-size:11px;color:var(--dim)';
    this.lockHint.textContent = 'Щёлкните по сцене, чтобы захватить мышь';
    this.root.append(this.lockHint);
    this.fpsEl = el('div', 'fps', '');
    this.root.append(this.fpsEl);
    this.skyCredit=el('a','sky-credit',`Небо: ${SKY_BACKGROUND.credit}`);
    this.skyCredit.href=SKY_BACKGROUND.source;this.skyCredit.target='_blank';this.skyCredit.rel='noopener';
    this.skyCredit.style.cssText='position:absolute;right:12px;top:30px;font:12px sans-serif;color:#b4c5d0;text-shadow:0 1px 3px #000;pointer-events:none';
    this.root.append(this.skyCredit);
    this.menu = new Menu(this.root, ctx, this);
    this.versionReady=resolveGameVersion().then(info=>{this.version=info;setText(this.loading.versionEl,info.text);setText(this.menu.versionEl,info.text);return info;});
    this.guide = new SystemGuide(ctx,()=>this.closeGuide());
    this.roomLighting=new RoomLighting(this.root,ctx,this);
    this.deck = new ContextDeck(this.root,ctx,this);
    this.alerts = new ContextAlerts(this.root,ctx,this);
    this.deck.expanded=ctx.params?.get?.('instruments')==='1';
    this.root.classList.toggle('panels-open',this.deck.expanded);

    this.started = false;
    this._forceMenu = ctx.params?.get?.('menu') === '1';
    this._forceMenuDone = false;
    this._mode = null;
    this._lastNow = performance.now();
    this._textAcc = 0; this._fastAcc = 0;
    this._fpsFrames = 0; this._fpsTime = 0;
    this._prevPaused = false;
    this._needsRefresh = true;
    this._menuShownAt = 0;

    // radio log: seed with the last entries, then follow live ship events
    try { const log = ctx.ships?.getLog?.(); if (Array.isArray(log)) for (const m of log.slice(-3)) this.notifications.push(m, { kind: 'radio', ttl: 25, scope:'station-traffic' }); } catch (_) { /* stub */ }
    // ship radio: quiet above x60 (fast-forwarded traffic would flood the log; ships.getLog() keeps it)
    ctx.events?.on?.('ship', (e) => { if (e && e.message && (ctx.time?.rate ?? 1) <= 60) this.notify(e.message, { kind: 'radio', scope:'station-traffic' }); });
    ctx.events?.on?.('time:rate', (e) => { if (!ctx.isShot && this.started) this.notify(`Ход времени ${rateLabel(e.rate)} (${rateMeaning(e.rate)})`, { kind: 'info', ttl: 4 }); this._needsRefresh = true; });
    ctx.events?.on?.('time:jump', (e) => { if (!ctx.isShot && this.started) this.notify(`Переход по времени: ${e.delta > 0 ? '+' : '−'}${fmtDuration(Math.abs(e.delta))}`, { kind: 'info', ttl: 4 }); this._needsRefresh = true; });
    ctx.events?.on?.('player:rails', (on) => {
      if (!ctx.isShot && this.started && ctx.mode === 'play') this.notify(on ? 'Ход времени выше ×10: космонавт зафиксирован относительно станции (физика и ресурсы скафандра на паузе)' : 'Ход времени ×10 или медленнее: управление космонавтом восстановлено', { kind: on ? 'warn' : 'info', ttl: 6 });
    });
    // free camera: the mouse is captured on a click (like the astronaut)
    ctx.renderer?.domElement?.addEventListener?.('mousedown', () => { if ((ctx.mode === 'free'||ctx.mode==='pilot') && !ctx.input?.textFocusActive && !ctx.app?.pilotContext?.gripInteraction?.active && !ctx.isShot && !this.menu.visible) ctx.input?.requestPointerLock?.(); });
    ctx.events?.on?.('mode', (m) => this._applyMode(m));
    this._onPointerLock = this._onPointerLock.bind(this);
    this._onKey = this._onKey.bind(this);
    this._onGuideKey = this._onGuideKey.bind(this);
    document.addEventListener('pointerlockchange', this._onPointerLock);
    window.addEventListener('keydown', this._onKey);
    // HUD is constructed before the telescope's capture listener. A modal manual
    // must consume its keys before they reach either the instrument or Input.
    window.addEventListener('keydown', this._onGuideKey, true);
    this._applyMode(ctx.mode);
  }

  async load() {}

  async enableMikoChat(){if(this.miko)return this.miko;const {MikoChatView}=await import('./MikoChatView.js');this.miko=new MikoChatView(this.root,this.ctx,this);this._layers();return this.miko;}

  // ------------------------------------------------------------------ public API
  showLoading(text) { this.loading.show(text || 'Загрузка…'); this._layers(); }
  hideLoading() { this.loading.hide(!!this.ctx.isShot); this._needsRefresh = true; this._layers(); }
  setProgress(p) { this.loading.setProgress(p); }

  showMenu(opts = {}) {
    this.miko?.close({restoreFocus:false});
    if (this.menu.visible) return;
    this.ctx.app?.pilotContext?.gripInteraction?.setActive(false);
    const pause = !!opts.pause;
    this.menu.show({ pause });
    this.menu.showHelp(false);
    this._menuShownAt = performance.now();
    if (this.ctx.input) this.ctx.input.enabled = false;
    if (pause && this.ctx.app) { this._prevPaused = !!this.ctx.app.paused; this.ctx.app.paused = true; }
    if (!this.ctx.isShot) { try { this.ctx.input?.exitPointerLock?.(); } catch (_) { /* ignore */ } }
    this._layers();
  }

  hideMenu() {
    // ?menu=1: the App's autostart hideMenu() call becomes a showMenu() once (debug / screenshots of the menu)
    if (this._forceMenu && !this._forceMenuDone) { this._forceMenuDone = true; this.started = true; this.showMenu(); return; }
    this.started = true;
    if (!this.menu.visible) return;
    const wasPause = this.menu.paused;
    this.menu.hide();
    if (this.ctx.input) this.ctx.input.enabled = true;
    if (wasPause && this.ctx.app) this.ctx.app.paused = this._prevPaused;
    this._needsRefresh = true;
    this._layers();
  }

  /** «НАЧАТЬ» / «ПРОДОЛЖИТЬ» */
  startFromMenu() {
    const first = this.menu.visible && !this.menu.paused;
    const choice = this.menu.startChoice;
    this.hideMenu();
    // start location chosen in the menu (inside the station / suited in the airlock)
    const pl = this.ctx.player;
    if (this.ctx.mode!=='pilot' && first && choice && pl && choice !== pl.startView) { pl.startView = choice; try { this.ctx.app?.setView?.(choice); } catch (e) { console.warn(e); } }
    if ((this.ctx.mode === 'play' || this.ctx.mode === 'free'||this.ctx.mode==='pilot') && !this.ctx.isShot) { try { this.ctx.input?.requestPointerLock?.(); } catch (_) { /* ignore */ } }
  }

  notify(text, opts = {}) { this.notifications.push(text, opts); }

  /** Presentation affects overlays only, never time, camera or simulation. */
  setCleanView(on) {
    this.cleanView=!!on;
    if(this.cleanView){
      this.ctx.app?.pilotContext?.gripInteraction?.setActive(false);
      this.deck.setExpanded(false);
      this.menu.showHelp(false);
    }
    this.root.classList.toggle('clean-view',this.cleanView);
    this.menu.syncPresentation();this._needsRefresh=true;this._layers();
  }

  setShowFps(on){this.showFps=!!on;this.menu.syncPresentation();this._layers();}

  toggleHelp() {
    if (this.menu.visible) return;
    this.menu.showHelp(!this.menu.helpVisible);
  }

  openGuide() {
    this.miko?.close({restoreFocus:false});
    if(this.guide.visible||this.loading.visible)return;
    this._guideRestore={menuVisible:this.menu.visible,inputEnabled:this.ctx.input?.enabled,
      paused:!!this.ctx.time.paused};
    this._guideUnlockPending=!!document.pointerLockElement;
    if(!this.menu.visible)this.showMenu({pause:true});
    else if(this.ctx.app)this.ctx.app.paused=true;
    this.menu.showHelp(false);this.menu.el.inert=true;
    if(this.ctx.input)this.ctx.input.enabled=false;
    this._clearGuideInput();this.guide.show();
  }

  closeGuide() {
    if(!this.guide.visible)return;
    const restore=this._guideRestore;this.menu.el.inert=false;this.guide.hide();
    if(!restore.menuVisible)this.hideMenu();
    if(this.ctx.app)this.ctx.app.paused=restore.paused;
    else this.ctx.time.setPaused?.(restore.paused);
    if(this.ctx.input)this.ctx.input.enabled=restore.inputEnabled;
    this._clearGuideInput();this._guideRestore=null;
  }

  _clearGuideInput() {
    const input=this.ctx.input;if(!input)return;
    for(const key in input.keys)input.keys[key]=false;
    input.endFrame?.();if(input.mouse)input.mouse.buttons=0;
  }

  _onGuideKey(e) {
    if(e.code==='F1'){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat&&!this.loading.visible)this.guide.visible?this.closeGuide():this.openGuide();
      return;
    }
    if(!this.guide.visible){
      if(e.code==='F4'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target?.closest?.('input,textarea,select,[contenteditable="true"]')){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat&&this.started&&!this.loading.visible&&!this.menu.visible)this.setCleanView(!this.cleanView);
      }
      return;
    }
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();this.closeGuide();return;}
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyF'){e.preventDefault();this.guide.search.focus();}
    if(/^F\d+$/.test(e.code))e.preventDefault();
    this.guide.trapFocus(e);e.stopImmediatePropagation();
  }

  // ------------------------------------------------------------------ events
  _onPointerLock() {
    const locked = !!document.pointerLockElement;
    const ctx = this.ctx;
    if(!locked&&ctx.input?.consumeTextUnlock?.())return;
    if(this.guide.visible){if(!locked)this._guideUnlockPending=false;return;}
    if(!locked&&this._guideUnlockPending){this._guideUnlockPending=false;return;}
    // The instrument deliberately releases the mouse for its controls. That is not an Esc pause:
    // pausing here freezes the pressure sequence and makes observation appear broken.
    if (ctx.observatory?.opened || ctx.observatory?.viewing) return;
    if (ctx.input?.keyboardFocusActive) return;
    if (ctx.app?.pilotContext?.gripInteraction?.active) return;
    if (!locked && this.started && (ctx.mode === 'play' || ctx.mode === 'free'||ctx.mode==='pilot') && !ctx.isShot && !this.menu.visible && !this.loading.visible) this.showMenu({ pause: true });
  }

  _onKey(e) {
    if(this.ctx.input?.textFocusActive)return;
    if(this.guide.visible)return;
    if(e.code==='Escape'&&this.ctx.observatory?.opened){this.ctx.observatory.toggle(false);this.ctx.input.pressed.Escape=false;e.preventDefault();return;}
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'KeyH') {
      if(this.ctx.mode==='pilot')return;
      if(this.ctx.mode==='play'&&(this.ctx.observatory?._canUsePanel()||this.ctx.player?.iva?.zone?.id==='observatory'))return;
      this.toggleHelp(); return; }
    if (e.code === 'Escape') {
      if (this.ctx.observatory?.opened) { this.ctx.observatory.toggle(false); e.preventDefault(); return; }
      if (this.menu.helpVisible) { this.menu.showHelp(false); return; }
      // Esc both exits pointer lock (-> pause menu via pointerlockchange) and may arrive here: ignore it right after opening
      if (this.menu.visible) { if (this.menu.paused && performance.now() - (this._menuShownAt || 0) > 400) this.startFromMenu(); return; }
      if (this.started && !this.ctx.isShot && !this.loading.visible) this.showMenu({ pause: true });
    }
  }

  _applyMode(mode) {
    const prev = this._mode;
    if(prev!==mode)this.miko?.close({restoreFocus:false});
    this._mode = mode;
    this.notifications.setMode(mode);
    this.root.dataset.mode = mode;
    this._needsRefresh = true;
    this.menu?.syncMode();
    this._layers();
    if ((prev === 'observer' || prev === 'free') && mode === 'play' && this.started && !this.menu.visible && !this.ctx.isShot) {
      try { this.ctx.input?.requestPointerLock?.(); } catch (_) { /* needs a gesture; the click hint covers it */ }
    }
  }

  _layers() {
    const menu = this.menu.visible, mode = this._mode;
    this.roomLighting?.update();
    const expanded=!this.cleanView&&(this.deck?.expanded??true);
    this.helmet.setVisible(!menu && !this.cleanView && mode === 'play' && !this.ctx.observatory?.viewing);
    this.observer.setVisible(!menu && expanded && mode === 'observer');
    this.free.setVisible(!menu && expanded && mode === 'free');
    this.pilot.setVisible(!menu && expanded && mode === 'pilot');
    // Faded layers remain laid out for raster reuse, but must leave the focus
    // and accessibility trees while closed or behind another game mode.
    for(const panel of [this.helmet,this.observer,this.free,this.pilot]){
      const hidden=panel.el.classList.contains('off');
      panel.el.inert=hidden;
      panel.el.setAttribute('aria-hidden',String(hidden));
    }
    this.deck?.setVisible(!menu&&!this.cleanView&&!this.loading.visible&&!this.ctx.observatory?.viewing);
    this.alerts?.setVisible(!menu&&!this.loading.visible);
    this.miko?.setAvailable(!menu&&!this.cleanView&&!this.loading.visible&&!this.ctx.observatory?.opened&&!this.ctx.observatory?.viewing&&!this.guide.visible);
    show(this.fpsEl,this.showFps&&!this.cleanView&&!menu&&!this.loading.visible);
    show(this.notifications.el, !menu);
    if (menu||this.cleanView) show(this.lockHint, false);
  }

  // ------------------------------------------------------------------ per frame
  update(dt, ctx) {
    const now = performance.now();
    let wallDt = (now - this._lastNow) / 1000;
    this._lastNow = now;
    if (!Number.isFinite(wallDt) || wallDt < 0) wallDt = 0;
    // Offline capture can spend seconds rendering one frame. UI lifetimes use
    // the presented frame step there; FPS must still describe actual wall time.
    const rdt = ctx.isShot
      ? (Number.isFinite(ctx.presentationDt) && ctx.presentationDt >= 0 ? ctx.presentationDt : 1 / 60)
      : Math.min(wallDt, 0.25);

    // fps (real frame rate, averaged over 0.5 s)
    this._fpsFrames++; this._fpsTime += wallDt;
    if (this._fpsTime >= (ctx.quality?.lite ? 1.0 : 0.5)) { const gov = ctx.app?.governor ?? window.__app?.governor;
      setText(this.fpsEl, `${Math.round(this._fpsFrames / this._fpsTime)} fps${gov ? ` · ${gov.describe()}` : ''}`); this._fpsFrames = 0; this._fpsTime = 0; }

    if (ctx.mode !== this._mode) this._applyMode(ctx.mode);
    const ocular=!!ctx.observatory?.viewing;
    if(ocular!==this._ocular){this._ocular=ocular;this._layers();}
    const force = !!ctx.isShot || this._needsRefresh;
    this._needsRefresh = false;
    const menu = this.menu.visible;
    const skyCreditHidden=!this.started||menu||!ctx.sky?.milkyWay?.visible||ctx.farCamera.layers.mask===0;
    if(this.skyCredit.hidden!==skyCreditHidden)this.skyCredit.hidden=skyCreditHidden;
    this._textAcc += rdt; this._fastAcc += rdt;

    // CPU rasterisers ('lite'): every DOM / canvas change makes the browser re-composite the page in
    // software, so refresh the readouts less often there
    const lite = !!ctx.quality?.lite;
    if (force || this._textAcc >= (lite ? 0.33 : 0.1)) {
      const step = this._textAcc; this._textAcc = 0;
      this.notifications.update(step);
      this.roomLighting?.update();
      if (!menu) {
        if (this._mode === 'play') this.helmet.updateText(ctx, step);
        else if (this._mode === 'free') this.free.updateText(ctx);
        else if (this._mode === 'pilot') this.pilot.updateText(ctx);
        else this.observer.updateText(ctx);
        this.deck?.updateText();
        this.alerts?.update(this.deck.sample);
        this.miko?.syncWarning();
      } else this.menu.updateText?.(ctx);
      const inp = ctx.input;
      show(this.lockHint, !menu && !this.cleanView && !ctx.app?.pilotContext?.gripInteraction?.active && !ctx.observatory?.opened && !ctx.observatory?.viewing && (this._mode === 'play'||this._mode==='pilot') && this.started && !ctx.isShot && !!inp && inp.wantPointerLock && !inp.pointerLocked && !this.loading.visible);
    }
    if (force || this._fastAcc >= (lite ? 1 / 10 : 1 / 30)) {
      const step = this._fastAcc; this._fastAcc = 0;
      if (!menu && this._mode === 'play') this.helmet.updateFast(step, ctx);
    }
  }

  dispose() {
    this.miko?.dispose();
    document.removeEventListener('pointerlockchange', this._onPointerLock);
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keydown', this._onGuideKey, true);
    this.pilot.dispose();
    this.deck.dispose();
    this.alerts.dispose();
    this.guide.dispose();
    this.root.remove();
  }
}
