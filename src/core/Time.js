/**
 * Simulation clock (`ctx.time`): sim seconds since the epoch (constants.EPOCH_UTC_MS), time rate, pause,
 * jumps. One instance lives in the App; modules read it through ctx.time.
 *
 *   time.sim        sim seconds since the epoch (double precision; may be negative)
 *   time.dt         scaled step of this frame (sim seconds; 0 while paused)
 *   time.realDt     wall-clock step of this frame (s, clamped to 1/20 like the render loop; also while paused)
 *   time.rawDt      unclamped wall-clock step (s)
 *   time.rate       requested rate (×); time.scale is the same number (legacy name, used by many modules)
 *   time.paused     user pause (the pause menu also sets it through app.paused)
 *   time.elapsed    unpaused real seconds since start; time.real = wall-clock seconds since start
 *   time.hitch      true for the frame after a rate change / jump / fast-forward (the quality governor ignores it)
 *   time.utc(out?)  Date of the sim clock; time.epochMs
 *
 * Control: setRate(r), faster(), slower(), togglePause(), setPaused(b), jump(seconds), setUtc(ms | Date), resetRate().
 * Events on ctx.events: 'time:rate' {rate, prev}, 'time:pause' {paused}, 'time:jump' {from, to, delta};
 * the legacy 'timescale' event (rate) still fires on rate changes.
 */
import { EPOCH_UTC_MS } from './constants.js';

/** Rate ladder for slower / faster ([ and ]); the presets are a subset. */
export const TIME_RATES = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600, 10800, 21600, 86400, 259200, 1e6];
/** Preset buttons (UI). */
export const TIME_PRESETS = [1, 10, 60, 600, 3600, 86400, 1e6];
export const MIN_RATE = 0.1, MAX_RATE = 1e6;

/** Short label of a rate: ×0.5, ×1, ×600, ×86 400, ×10⁶. */
export function rateLabel(r) {
  if (!(r > 0)) return '×0';
  if (r >= 1e6) return r === 1e6 ? '×10⁶' : `×${+(r / 1e6).toFixed(2)}·10⁶`;
  if (r < 1) return `×${r}`;
  return `×${Math.round(r).toLocaleString('ru-RU')}`;
}

/** "1 с = 1 ч" style explanation of a rate (tooltips). */
export function rateMeaning(r) {
  if (r <= 1) return r === 1 ? 'реальное время' : `замедление: 1 с = ${r} с`;
  const s = r;
  if (s < 60) return `1 с = ${s} с`;
  if (s < 3600) return `1 с = ${+(s / 60).toFixed(1)} мин`;
  if (s < 86400) return `1 с = ${+(s / 3600).toFixed(1)} ч`;
  return `1 с = ${+(s / 86400).toFixed(1)} сут`;
}

export class SimClock {
  constructor({ sim = 0, rate = 1, epochMs = EPOCH_UTC_MS, events = null } = {}) {
    this.epochMs = epochMs;
    this.sim = sim;
    this.dt = 0; this.realDt = 0; this.rawDt = 0;
    this.rate = clampRate(rate);
    this.paused = false;
    this.elapsed = 0; this.real = 0;
    this.hitch = false;
    this.events = events;
    this._hitchFrames = 0;
    this._date = new Date(this.epochMs);
    this.limitProvider = null;
    this.rateLimitProvider = null;
    this.rateLimitReason = 'model-dynamics';
    this._liveDynamicsOwner = null;
    this._settledLiveDynamics = false;
    this._liveAdvanceOpen = false;
    this._liveAdvance = {serial:0,status:'idle',reason:'',startTimeS:sim,plannedTimeS:sim,acceptedTimeS:sim,physicalTimeS:sim,acceptedS:0,rejectedS:0,residualS:0};
  }

  /** Legacy alias (ctx.time.scale = rate). */
  get scale() { return this.rate; }
  set scale(r) { this.setRate(r); }

  /** Advance one frame. `realDt` is the clamped wall-clock step, `rawDt` the unclamped one. */
  advance(realDt, rawDt = realDt) {
    if(this._liveAdvanceOpen)throw new Error('The live integrator must settle the previous clock advance before another frame');
    // Context can change after the last UI request (for example, returning to EVA).
    // Set the visible/accepted rate before advancing either world or local physics.
    if(this.rate>this._maximumRate())this.setRate(this.rate);
    this.rawDt = rawDt;
    this.realDt = realDt;
    this.real += rawDt;
    const rate=this._liveDynamicsOwner?Math.min(1,this.rate):this.rate;
    const previous=this.sim,wanted=this.paused?previous:previous+realDt*rate;
    this.sim=this._limitTarget(wanted);
    this.dt=Math.max(0,this.sim-previous);
    if(this._settledLiveDynamics&&this.dt>0){
      const a=this._liveAdvance;a.serial++;a.status='pending';a.reason='';a.startTimeS=previous;a.plannedTimeS=this.sim;a.acceptedTimeS=previous;a.physicalTimeS=NaN;a.acceptedS=0;a.rejectedS=this.dt;a.residualS=NaN;this._liveAdvanceOpen=true;
    }
    if (!this.paused) this.elapsed += realDt;
    this.hitch = this._hitchFrames > 0;
    if (this._hitchFrames > 0) this._hitchFrames--;
    return this.dt;
  }

  /** Mark the next couple of frames as warp-induced hitches (ignored by the quality governor). */
  markHitch(frames = 2) { this._hitchFrames = Math.max(this._hitchFrames, frames); }

  _maximumRate() {
    const value=this.rateLimitProvider?.()??MAX_RATE;
    const maximum=Number.isFinite(value)&&value>=MIN_RATE?Math.min(MAX_RATE,value):MAX_RATE;
    return this._liveDynamicsOwner?Math.min(1,maximum):maximum;
  }

  setRate(r) {
    const prev = this.rate;
    const requested=clampRate(r),next=Math.min(requested,this._maximumRate());
    if(requested!==next)this.events?.emit?.('time:rate-limited',{requested,rate:next,reason:this._liveDynamicsOwner?'live-dynamics':this.rateLimitReason});
    if (next === prev) return prev;
    this.rate = next;
    this.markHitch(3);
    this.events?.emit?.('time:rate', { rate: next, prev });
    this.events?.emit?.('timescale', next);
    return next;
  }
  resetRate() { return this.setRate(1); }
  /** Next rate on the ladder (]). */
  faster() { const i = TIME_RATES.findIndex((x) => x > this.rate * 1.0001); return this.setRate(i < 0 ? MAX_RATE : TIME_RATES[i]); }
  /** Previous rate on the ladder ([). */
  slower() { let r = MIN_RATE; for (const x of TIME_RATES) if (x < this.rate * 0.9999) r = x; return this.setRate(r); }

  setPaused(p) {
    p = !!p;
    if (p === this.paused) return;
    this.paused = p;
    this.markHitch(2);
    this.events?.emit?.('time:pause', { paused: p });
  }
  togglePause() { this.setPaused(!this.paused); }

  /** Jump the clock by `seconds` (positive or negative). Modules with integrated state listen to 'time:jump'. */
  jump(seconds) {
    if (!Number.isFinite(seconds)) return false;
    if(seconds===0)return true;
    const from = this.sim;
    if(this._liveDynamicsOwner){this.events?.emit?.('time:seek-blocked',{from,requested:from+seconds,reason:'live-dynamics'});return false;}
    this.sim = this._limitTarget(this.sim+seconds);
    this.markHitch(3);
    this.events?.emit?.('time:jump', { from, to: this.sim, delta: this.sim-from });
    return true;
  }
  /** Keep an explicitly finite integrated trajectory inside its supported interval, for every UI/hotkey. */
  _limitTarget(target) {
    const maximum=this.limitProvider?.()??Infinity;
    if(Number.isFinite(maximum)&&target>maximum) {
      this.setPaused(true);this.markHitch(3);
      this.events?.emit?.('time:limit',{requested:target,untilSeconds:maximum});
      return maximum;
    }
    return target;
  }
  /** Jump to a UTC time (ms since 1970 or a Date). */
  setUtc(ms) { const v = ms instanceof Date ? ms.getTime() : ms; return Number.isFinite(v)?this.jump((v - this.epochMs) / 1000 - this.sim):false; }

  /** One explicitly owned live integrator. No seek/warp until it hands control back;
   * releasing never restores an old high rate unexpectedly. Defaults stay unchanged. */
  lockLiveDynamics(owner, settleAdvances = false) {
    if(!owner||!['object','function','symbol'].includes(typeof owner))throw new TypeError('A stable live-dynamics owner is required');
    if(typeof settleAdvances!=='boolean')throw new TypeError('Boolean live-advance settlement flag required');
    if(this._liveDynamicsOwner&&this._liveDynamicsOwner!==owner)throw new Error('Clock already belongs to another live integrator');
    if(this._liveDynamicsOwner===owner&&this._settledLiveDynamics!==settleAdvances)throw new Error('Cannot change an existing live clock settlement contract');
    this._liveDynamicsOwner=owner;this._settledLiveDynamics=settleAdvances;this.setRate(this.rate);return owner;
  }
  unlockLiveDynamics(owner) {
    if(!owner||this._liveDynamicsOwner!==owner)return false;
    if(this._liveAdvanceOpen)throw new Error('Settle the pending live advance before releasing its owner');
    this._liveDynamicsOwner=null;this._settledLiveDynamics=false;return true;
  }
  ownsLiveDynamics(owner){return !!owner&&this._liveDynamicsOwner===owner;}
  get liveDynamicsActive(){return this._liveDynamicsOwner!==null;}
  get liveAdvancePending(){return this._liveAdvanceOpen;}
  /** Settle ONLY this frame's provisional advance, before any world/module update.
   * Normal acceptance retains the historical clock target and its <=1e-8s
   * integrator roundoff. A rejection retains the accepted physical prefix and
   * records the unused interval; it cannot seek outside the current frame.
   * An already incoherent/directly edited clock is paused, never repaired by a seek. */
  settleLiveAdvance(owner, physicalTimeS, rejected = false, reason = '') {
    if(!this.ownsLiveDynamics(owner)||!this._settledLiveDynamics||!this._liveAdvanceOpen)return false;
    if(typeof rejected!=='boolean'||typeof reason!=='string')throw new TypeError('Invalid live advance settlement');
    const a=this._liveAdvance,tolerance=1e-8;
    a.physicalTimeS=physicalTimeS;a.reason=reason;this._liveAdvanceOpen=false;
    if(this.sim!==a.plannedTimeS||!Number.isFinite(physicalTimeS)||physicalTimeS<a.startTimeS-tolerance||physicalTimeS>a.plannedTimeS+tolerance||!rejected&&Math.abs(physicalTimeS-a.plannedTimeS)>tolerance){
      a.status='incoherent';a.acceptedTimeS=NaN;a.acceptedS=a.rejectedS=a.residualS=NaN;this.dt=0;this.setPaused(true);return false;
    }
    const accepted=rejected?Math.max(a.startTimeS,Math.min(a.plannedTimeS,physicalTimeS)):a.plannedTimeS;
    this.sim=accepted;this.dt=accepted-a.startTimeS;a.status=rejected?'rejected':'accepted';a.acceptedTimeS=accepted;a.acceptedS=this.dt;a.rejectedS=a.plannedTimeS-accepted;a.residualS=physicalTimeS-accepted;
    if(rejected){this.setPaused(true);this.markHitch(3);this.events?.emit?.('time:live-rejected',{serial:a.serial,from:a.startTimeS,planned:a.plannedTimeS,accepted,physicalTimeS,rejectedS:a.rejectedS,reason});}
    return true;
  }
  /** Caller-owned diagnostics; paused zero-step frames retain the last receipt. */
  writeLiveAdvance(out){return Object.assign(out,this._liveAdvance);}

  /** UTC date of the clock (reuses one Date unless `out` is given). */
  utc(out = this._date) { out.setTime(this.epochMs + this.sim * 1000); return out; }
  utcMs() { return this.epochMs + this.sim * 1000; }
}

function clampRate(r) {
  r = Number(r);
  if (!Number.isFinite(r) || r <= 0) return 1;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, r));
}

/** "22.10.2026 09:30:00" (UTC). */
export function formatUtc(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
