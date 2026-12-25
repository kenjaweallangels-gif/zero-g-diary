// Local intent selection only. The physical controller owns every transform,
// contact, actuator and resource; a clear route here is a supplied observation.
const COMMANDS = new Set(['wait', 'stop', 'follow', 'inspect', 'dock', 'greet']);
const WAIT_COMMAND = Object.freeze({type:'wait', targetId:null});
const CLIP_SECONDS = { wave:3.2, 'curious-look':3.5, acknowledge:2 };
const finite = Number.isFinite;
const unit = v => finite(v) && v >= 0 && v <= 1;
const idValid = v => typeof v === 'string' && v.length > 0 && v.length <= 128;

function preferences(input = {}) {
  const p = { friendliness:0.65, initiative:0.5, talkativeness:0.5, followDistanceM:null, ...input };
  if (!unit(p.friendliness) || !unit(p.initiative) || !unit(p.talkativeness) ||
      (p.followDistanceM !== null && (!finite(p.followDistanceM) || p.followDistanceM < 0.8 || p.followDistanceM > 5))) {
    throw new TypeError('Invalid Miko preferences');
  }
  return { friendliness:p.friendliness, initiative:p.initiative, talkativeness:p.talkativeness, followDistanceM:p.followDistanceM };
}

function command(input) {
  if (!input || !COMMANDS.has(input.type) || (input.type === 'inspect' && !idValid(input.targetId))) {
    throw new TypeError('Invalid Miko command');
  }
  return { type:input.type, targetId:input.type === 'inspect' ? input.targetId : null };
}

export class MikoBehavior {
  constructor(settings = {}) {
    this.settings = Object.freeze(preferences(settings));
    this.command = WAIT_COMMAND;
    this._lastS = null;
    this._nextSocialS = null;
    this._gestureClip = null;
    this._gestureUntilS = 0;
    this._sequence = 0;
    // Reused at the caller's decision cadence; consumers must copy to retain a log.
    this.intent = { requestId:0, kind:'hold', targetId:null, animation:null, reason:'not-observed',
      desiredDistanceM:0, speechStyle:'brief', contextRevision:null, issuedAtS:0, expiresAtS:0 };
  }

  setPreferences(patch) {
    this.settings = Object.freeze(preferences({...this.settings, ...patch}));
  }

  setCommand(value) {
    const next = command(value); // Validate before touching running behavior.
    this.command = Object.freeze(next);
    this._gestureClip = null;
  }

  _emit(kind, targetId, animation, reason, c, nowS) {
    const r = this.intent;
    if (r.kind !== kind || r.targetId !== targetId || r.animation !== animation || r.reason !== reason) r.requestId = ++this._sequence;
    r.kind = kind; r.targetId = targetId; r.animation = animation; r.reason = reason;
    r.desiredDistanceM = this.settings.followDistanceM ?? (2.4 - 1.2 * this.settings.friendliness);
    r.speechStyle = this.settings.talkativeness >= 0.65 ? 'expressive' : 'brief';
    r.contextRevision = Number.isSafeInteger(c?.revision) && c.revision >= 0 ? c.revision : null;
    r.issuedAtS = nowS; r.expiresAtS = finite(c?.observedAtS) ? Math.min(nowS + 0.25, c.observedAtS + 0.25) : nowS;
    return r;
  }

  _route(c, route, targetId, nowS) {
    return idValid(targetId) && route?.targetId === targetId && route?.state === 'clear' &&
      route?.revision === c.revision && finite(route?.validUntilS) && route.validUntilS >= nowS &&
      (c.capabilities.railMotion === true || (c.capabilities.thrust === true && c.resources.propellantFraction > 0.12));
  }

  _move(kind, targetId, route, c, nowS) {
    if (!this._route(c, route, targetId, nowS)) return this._emit('hold', null, this._idle(c), 'wait-safe-route', c, nowS);
    if (c.body.docked) {
      const r = c.capabilities.undock === true
        ? this._emit('undock', targetId, this._idle(c), 'request-release', c, nowS)
        : this._emit('hold', null, this._idle(c), 'release-unavailable', c, nowS);
      r.expiresAtS = Math.min(r.expiresAtS, route.validUntilS);
      return r;
    }
    const r = this._emit(kind, targetId, this._idle(c), 'controller-motion-request', c, nowS);
    r.expiresAtS = Math.min(r.expiresAtS, route.validUntilS);
    return r;
  }

  _idle(c) { return c.capabilities.gesturesClear ? (c.body.docked ? 'idle-docked' : 'free-float-idle') : null; }

  _hold(c, nowS, reason) { return this._emit('hold', null, this._idle(c), reason, c, nowS); }

  _valid(c, nowS) {
    return c && finite(c.observedAtS) && c.observedAtS <= nowS && nowS - c.observedAtS <= 0.25 && Number.isSafeInteger(c.revision) && c.revision >= 0 &&
      typeof c.hazard === 'boolean' && typeof c.body?.docked === 'boolean' && typeof c.body?.stationary === 'boolean' &&
      typeof c.capabilities?.gesturesClear === 'boolean' && typeof c.capabilities?.railMotion === 'boolean' &&
      typeof c.capabilities?.thrust === 'boolean' && typeof c.capabilities?.undock === 'boolean' &&
      unit(c.resources?.batteryFraction) && unit(c.resources?.propellantFraction) &&
      typeof c.player?.visible === 'boolean' && typeof c.player?.busy === 'boolean' &&
      finite(c.player?.distanceM) && c.player.distanceM >= 0 && idValid(c.player?.id);
  }

  update(c, nowS) {
    if (!finite(nowS) || (this._lastS !== null && nowS < this._lastS)) throw new RangeError('Miko requires a monotonic simulation clock');
    this._lastS = nowS;
    if (this._nextSocialS === null) this._nextSocialS = nowS + 8;
    if (!this._valid(c, nowS)) {
      this._gestureClip = null;
      return this._emit('hold', null, null, 'unknown-context', c, nowS);
    }
    if (c.hazard || this.command.type === 'stop' || c.resources.batteryFraction <= 0.03) {
      this._gestureClip = null;
      return this._emit('hold', null, null, c.hazard ? 'hazard' : this.command.type === 'stop' ? 'operator-stop' : 'power-unavailable', c, nowS);
    }
    const conserve = c.resources.batteryFraction <= 0.2 ||
      (!c.capabilities.railMotion && c.resources.propellantFraction <= 0.12);
    if (conserve || this.command.type === 'dock') {
      this._gestureClip = null;
      if (c.body.docked) return this._emit('hold', null, c.capabilities.gesturesClear ? 'quiet-rest' : null, 'docked-await-resource-controller', c, nowS);
      if (!idValid(c.dock?.id) || c.dock.available !== true) return this._hold(c, nowS, 'dock-unavailable');
      return this._move('dock', c.dock.id, c.routes?.dock, c, nowS);
    }
    if (this.command.type === 'follow') {
      this._gestureClip = null;
      if (!c.player.visible) return this._hold(c, nowS, 'player-not-observed');
      const distance = this.settings.followDistanceM ?? (2.4 - 1.2 * this.settings.friendliness);
      if (c.player.distanceM <= distance + 0.3) return this._hold(c, nowS, 'follow-distance-reached');
      return this._move('follow', c.player.id, c.routes?.player, c, nowS);
    }
    if (this.command.type === 'inspect') {
      this._gestureClip = null;
      if (c.object?.id !== this.command.targetId || c.object.visible !== true || !finite(c.object.distanceM) || c.object.distanceM < 0) return this._hold(c, nowS, 'object-not-observed');
      if (c.object.distanceM > 0.6) return this._move('approach-object', c.object.id, c.routes?.object, c, nowS);
      if (!c.body.stationary || !c.capabilities.gesturesClear || c.object.inspectionClear !== true) return this._hold(c, nowS, 'inspection-unavailable');
      return this._emit('inspect', c.object.id, 'inspect', 'inspection-request', c, nowS);
    }
    const gestureSafe = c.body.stationary && c.capabilities.gesturesClear && c.player.visible && c.player.distanceM <= 8 && !c.player.busy;
    if (!gestureSafe) {
      this._gestureClip = null;
      return this._hold(c, nowS, 'quiet-observation');
    }
    if (this._gestureClip && nowS + 1e-8 < this._gestureUntilS) {
      return this._emit('gesture', c.player.id, this._gestureClip, 'social-response', c, nowS);
    }
    this._gestureClip = null;
    const explicit = this.command.type === 'greet';
    if (explicit || (this.settings.friendliness > 0 && this.settings.initiative > 0 && nowS + 1e-8 >= this._nextSocialS)) {
      this._gestureClip = explicit ? 'acknowledge' : this.settings.friendliness > 0.7 ? 'wave' : 'curious-look';
      this._gestureUntilS = nowS + CLIP_SECONDS[this._gestureClip];
      this._nextSocialS = nowS + 20 + (1 - this.settings.friendliness * this.settings.initiative) * 100;
      if (explicit) this.command = WAIT_COMMAND;
      return this._emit('gesture', c.player.id, this._gestureClip, 'social-response', c, nowS);
    }
    return this._hold(c, nowS, 'waiting');
  }

  // Save relative timers; restoring on a different simulation epoch cannot
  // create a greeting flood, restore resources or move the physical root.
  save(nowS) {
    if (!finite(nowS) || (this._lastS !== null && nowS < this._lastS)) throw new RangeError('Invalid save time');
    return { version:1, settings:{...this.settings}, command:{...this.command},
      socialRemainingS:Math.max(0, (this._nextSocialS ?? nowS + 8) - nowS) };
  }

  restore(data, nowS) {
    if (!finite(nowS) || data?.version !== 1 || !finite(data.socialRemainingS) || data.socialRemainingS < 0 || data.socialRemainingS > 120) throw new TypeError('Invalid Miko memory');
    const p = preferences(data.settings), q = command(data.command);
    this.settings = Object.freeze(p); this.command = Object.freeze(q);
    this._lastS = nowS; this._nextSocialS = nowS + data.socialRemainingS;
    // Transient poses restart through the controller after a fresh observation.
    this._gestureClip = null; this._gestureUntilS = 0;
  }
}
