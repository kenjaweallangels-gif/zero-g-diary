import { el, add, setText, setClass, show, num, hms, fade } from './dom.js';
import { TimeControls } from './TimeControls.js';

/** Observer-mode panel: hint, time scale, simulation clock, named camera views. */
const VIEWS = [
  ['overview', 'Обзор'], ['front', 'Спереди'], ['top', 'Сверху'], ['earth', 'Земля'],
  ['docking', 'Стыковка'], ['ring', 'Кольцо'], ['hub', 'Хаб'], ['solar', 'Батареи'],
  ['airlockExt', 'Шлюз'], ['closeup', 'Крупно'], ['arm', 'Манипулятор'], ['cupola', 'Купол'], ['ships', 'Корабли'], ['sunrise', 'На Солнце'], ['limb', 'Горизонт'],
  ['moon', 'Луна'],
  ['earth-detail', 'Поверхность'], ['earth-limb-detail', 'Атмосфера'],
  ['ring-access', 'Переход в кольцо'], ['observatory','Обсерватория'],
];

export class ObserverPanel {
  constructor(root, ctx, hud) {
    this.ctx = ctx;
    this.hud = hud;
    this.el = el('div', 'obs hidden');
    add(this.el, el('div', 'obs-title', 'КАМЕРА ОБЗОРА'), el('div', 'obs-hint', 'F6 — вернуться к персонажу · F7 — свободная камера · мышь / колесо — облёт камеры'));
    this.returnButton=el('button','btn-s camera-return','К персонажу · на оставленное место');this.returnButton.type='button';
    this.returnButton.title='Вернуть взгляд к астронавту, сохранив его место, кресло и наведение телескопа';
    this.returnButton.addEventListener('click',()=>ctx.app.returnToPlayer());this.el.append(this.returnButton);
    const r2 = el('div', 'hp-row'); r2.append(el('span', 'k', 'Полётное время')); this.clockEl = el('span', 'v', 'T+00:00:00'); r2.append(this.clockEl);
    const r4 = el('div', 'hp-row'); r4.append(el('span', 'k', 'Под станцией')); this.posEl = el('span', 'v', '—'); r4.append(this.posEl);
    add(this.el, r2, r4);
    const moonRow = el('div', 'hp-row'); moonRow.append(el('span', 'k', 'Диск Луны')); this.moonSizeEl = el('span', 'v', '—'); moonRow.append(this.moonSizeEl);
    const ephRow = el('div', 'hp-row'); ephRow.append(el('span', 'k', 'Положения тел')); this.ephEl = el('span', 'v', '—'); ephRow.append(this.ephEl);
    this.ephEl.title = 'Автономные эфемериды JPL: 2026 год. Вне диапазона — приближённая модель; точные затмения не гарантируются.';
    const zoomRow = el('div', 'hp-row'); zoomRow.append(el('span', 'k', 'Оптика')); this.zoomBtn = el('button', 'btn-s', '×1'); this.zoomBtn.type = 'button'; zoomRow.append(this.zoomBtn);
    this.zoomBtn.title = 'Оптический зум ×1 → ×2 → ×4 → ×8; физические размеры и расстояния сохраняются';
    this.zoomBtn.addEventListener('click', () => { const a = ctx.app; a.setObserverZoom(a.observerZoom >= 8 ? 1 : a.observerZoom * 2); });
    add(this.el, moonRow, ephRow, zoomRow);
    this.grid = el('div', 'obs-grid');
    this.buttons = {};
    for (const [name, label] of VIEWS) {
      const b = el('button', '', label);
      b.type = 'button'; b.title = name;
      b.addEventListener('click', () => { try { ctx.app?.setView?.(name); } catch (e) { console.warn('[Hud] setView failed', e); } this._markActive(); });
      this.buttons[name] = b;
      this.grid.append(b);
    }
    this.el.append(this.grid);
    const foot = el('div', 'obs-foot');
    const free = el('button', 'btn-s', 'Свободная (F7)'); free.type = 'button'; free.title = 'Свободная камера: полёт куда угодно, до Луны';
    free.addEventListener('click', (e) => { ctx.app?.toggleFreeCamera?.(); e.currentTarget.blur(); });
    const help = el('button', 'btn-s', 'Помощь (H)'); help.type = 'button';
    help.addEventListener('click', () => hud.toggleHelp());
    add(foot, free, help);
    this.el.append(foot);
    this.time = new TimeControls(ctx);
    this.el.append(this.time.el);
    root.append(this.el);
  }

  setVisible(on) { show(this.el, true); fade(this.el, on); if (on) this._markActive(); }

  _markActive() {
    const cur = this.ctx.app?.viewName;
    for (const name in this.buttons) setClass(this.buttons[name], 'on', name === cur);
  }

  /** ~10 Hz */
  updateText(ctx) {
    const t = ctx.time || {}, o = ctx.orbit || {};
    setText(this.clockEl, `${t.sim < 0 ? 'T−' : 'T+'}${hms(Math.abs(t.sim))}`);
    this.time.update();
    const lat = num(o.subLatDeg, 0), lon = num(o.subLonDeg, 0);
    setText(this.posEl, `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'с.ш.' : 'ю.ш.'} ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'в.д.' : 'з.д.'}`);
    const distance = o.moonPosFar?.length() || 384400;
    setText(this.moonSizeEl, `${(2 * Math.asin(Math.min(1, 1737.4 / distance)) * 10800 / Math.PI).toFixed(1)}′`);
    setText(this.ephEl, o.ephemeris?.inRange(t.sim) ? 'JPL · 2026' : 'Расчётная модель');
    setText(this.zoomBtn, `×${ctx.app.observerZoom}`);
    if (this._lastView !== ctx.app?.viewName) { this._lastView = ctx.app?.viewName; this._markActive(); }
  }
}
