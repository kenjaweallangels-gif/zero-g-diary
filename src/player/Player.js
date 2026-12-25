import { HELMET_BASE_FOV, helmetFov, helmetZoomStep } from './HelmetZoom.js';
import * as THREE from 'three';
import { EvaPhysics, BODY_RADIUS, NOZZLES } from './EvaPhysics.js';
import { CollisionWorld, closestOnSegment } from './Collision.js';
import { SuitModel } from './SuitModel.js';
import { Tether } from './Tether.js';
import { IvaController } from './Iva.js';

/**
 * First-person astronaut (see docs/ARCHITECTURE.md, "Player contract").
 * Modes: 'iva' (inside the station, no suit), 'airlock' (inside, in the spacesuit), 'eva' (outside), 'observer'.
 *  - inside: IvaController (zero-g glide / handrails in the modules, walking under spin gravity in the ring,
 *    ladders in the spokes), interior compartment volumes as colliders
 *  - airlock flow: don the suit in the equipment lock (E at a suit mount), float into the crew lock, E closes the
 *    inner hatch and starts the depress; the outer hatch opens and the EVA begins. Back: E at the crew lock closes
 *    the outer hatch, repress, the inner hatch opens, E at the empty mount doffs the suit.
 *  - zero-g 6-DOF rigid body with SAFER thrusters (EvaPhysics)
 *  - sphere-vs-collider collision with station, airlock interior and ships (Collision)
 *  - handrail grabbing / crawling / push-off, safety tether with reel, airlock exit/entry sequence
 *  - suit telemetry in `state` (read by the HUD and the audio module)
 *  - first-person suit model, shadow proxy, tether rope (SuitModel, Tether)
 * Physics runs in sim time, sub-stepped up to x10; faster time rates put the astronaut "on rails" (see update()).
 */

const RESTITUTION = 0.25;
const FRICTION = 0.4;
const HANDRAIL_RANGE = 1.0;
const CRAWL_SPEED = 0.5;
const PUSH_OFF_SPEED = 0.6;
const TETHER_MAX = 25;
const TETHER_REEL_SPEED = 1.0;
const DEPRESS_TIME = 8;
const REPRESS_TIME = 6;
const DON_TIME = 3.5;
const DOFF_TIME = 3.0;
const O2_DURATION = 6 * 3600;
const POWER_DURATION = 8 * 3600;
const HIP_OFFSET = new THREE.Vector3(0.16, -0.72, 0.12);
/** Above this time rate the astronaut goes on rails (frozen relative to the station). */
import {PLAYER_MAX_RATE} from './PlayerTimePolicy.js';
export {PLAYER_MAX_RATE} from './PlayerTimePolicy.js';
const RAILS_LOOK = 0.0022;          // rad per mouse pixel while on rails
const NO_KEYS = Object.freeze(Object.create(null));
const _fwd = new THREE.Vector3();

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _local = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const LOOK_ORIGIN = new THREE.Vector3(), LOOK_VERTICAL_UP = new THREE.Vector3(0, 0, 1);

export class Player {
  /** Controls summary for the HUD. */
  static CONTROLS = [
    { key: 'ВНУТРИ', ru: 'на станции' },
    { key: 'W / A / S / D', ru: 'плыть (оттолкнуться руками) · в кольце — идти' },
    { key: 'Space / Ctrl', ru: 'вверх / вниз · в кольце Space — прыжок' },
    { key: 'G / Space', ru: 'схватить поручень / оттолкнуться' },
    { key: 'E', ru: 'люк, скафандр, лестница, шлюзование' },
    { key: 'X', ru: 'внутри: однократно выровнять по «потолку» модуля' },
    { key: 'V', ru: 'внутри: остановиться (затормозить руками)' },
    { key: 'СНАРУЖИ', ru: 'в скафандре с ранцем SAFER' },
    { key: 'W / S', ru: 'тяга вперёд / назад' },
    { key: 'A / D', ru: 'тяга влево / вправо' },
    { key: 'Space / Ctrl', ru: 'тяга вверх / вниз' },
    { key: 'Shift', ru: 'форсаж ×3' },
    { key: 'Мышь', ru: 'обзор (рыскание / тангаж)' },
    { key: 'Q / E', ru: 'крен' },
    { key: 'X', ru: 'режим ориентации: стабилизация / свободный' },
    { key: 'V', ru: 'гашение вращения и скорости' },
    { key: 'G', ru: 'схватить / отпустить поручень' },
    { key: 'A/D, W/S (на поручне)', ru: 'перемещение вдоль поручня' },
    { key: 'Space (на поручне)', ru: 'оттолкнуться' },
    { key: 'R', ru: 'подтянуть трос (вкл/выкл)' },
    { key: 'Shift + R', ru: 'отцепить трос (опасно!)' },
    { key: 'E', ru: 'шлюз: выход / вход' },
    { key: 'L', ru: 'фонари шлема' },
    { key: 'M', ru: 'звук вкл/выкл' },
    { key: 'F6', ru: 'режим наблюдателя' },
    { key: 'T', ru: 'ход времени: ×1 / ×10 / ×60 / ×600 / ×3600' },
    { key: '[ / ]', ru: 'медленнее / быстрее · \\ — ×1' },
    { key: 'P', ru: 'пауза' },
    { key: 'F7', ru: 'свободная камера' },
  ];

  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.body = new EvaPhysics();
    this.position = this.body.position;
    this.velocity = this.body.velocity;
    this.quaternion = this.body.quaternion;
    this.radius = BODY_RADIUS;
    this.active = true;
    this.helmetZoom = 1;
    this.collision = new CollisionWorld();
    this._colliderSig = -1;
    this._colliderTimer = 0;

    this.state = {
      mode: 'airlock', tetherLength: TETHER_MAX, tetherMax: TETHER_MAX, tetherAttached: true, tetherTaut: false, tetherDistance: 0, reeling: false,
      propellant: 1, o2: 1, power: 1, suitPressure: 1, airlockPressure: 1, heartRate: 64, suitTemp: 21.5,
      holding: null, nearHandrail: null, handrailDistance: Infinity,
      speedRelative: 0, angularSpeed: 0, distanceToStation: 0, distanceToAirlock: 0, onRails: false,
      rotationMode: 'aah', stabilization: true, rotationModeLabel: 'стабилизация', thrusting: false, boost: false, killing: false, lampOn: false, tetherStowed: true,
      sequence: null, prompt: '', canEnterAirlock: false, impact: 0, contact: false,
      suited: true, inside: true, compartment: '', frame: 'station', gravity: 0, onLadder: false, autoLevel: false,
      cabinPressure: 101.3, nearSuit: false, nearInnerHatch: false,
    };

    // hatch / airlock refs (station exists before the player)
    const al = ctx.station?.airlock;
    this.airlock = al || null;
    this.tetherAnchor = al?.tetherAnchor || al?.standPosition || new THREE.Vector3(0, 0, 10);
    this.hatchCenter = al?.hatchCenter || al?.standPosition?.clone().addScaledVector(al.exitDirection, 3.3) || new THREE.Vector3(0, 0, 13);

    // visuals
    this.suit = new SuitModel(ctx, this.camera, ctx.nearScene);
    this.tether = new Tether(ctx, ctx.nearScene);
    this.tether.radius = 0.012;
    this.camQuat = new THREE.Quaternion();     // lagged view orientation
    this.camShake = new THREE.Vector3();
    this.hip = new THREE.Vector3();
    this.handrailPoint = new THREE.Vector3();   // grab point on the near / held rail
    this.holdOffset = new THREE.Vector3();      // player centre relative to the rail point while holding
    this.holdT = 0;
    this._seqTimer = 0;
    this._seqPromise = null;
    this._impactFlash = 0;
    this._exertion = 0;
    this._hrTarget = 64;
    this._reattachBlock = 0;
    this.lampAuto = true;
    this.iva = new IvaController(this, ctx);
    this._wornSuit = null;

    // Initial scenario only: station, suited airlock or the unsuited suit stand.
    const start = ctx.params?.get?.('start');
    this.startView = start === 'airlock' ? 'airlock' : start === 'suit' ? 'interior-suit' : 'inside';
    this.setView(this.startView);
    // the interiors are built in Station.load(): re-apply the pose once everything is ready
    ctx.events?.on?.('ready', () => {
      if (!this._lastView) return;
      // The authored observer/free view has already been placed by App. Initialise the astronaut
      // against the loaded interiors without letting its ready callback overwrite that camera.
      const pose = !this.active ? { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov } : null;
      this.setView(this._lastView);
      if (pose) {
        this._modeBeforeObserver = this.state.mode; this.state.mode = 'observer';
        this.camera.position.copy(pose.p); this.camera.quaternion.copy(pose.q); this.camera.fov = pose.fov;
        this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
      }
    });
    ctx.renderer.domElement.addEventListener('mousedown', () => { if (this.active && !ctx.isShot && ctx.mode === 'play' && !ctx.observatory?.viewing && !ctx.observatory?.opened) ctx.input.requestPointerLock(); });
    ctx.events?.on?.('mode', (m) => { if (m === 'play' && this.state.mode === 'observer') this.state.mode = this._modeBeforeObserver || 'eva'; });
  }

  async load() {}

  // ---------------------------------------------------------------- activation / views
  setActive(a) {
    if (a === this.active) return;
    this.active = a;
    this.suit.setVisible(a && this.state.suited);
    if (!a) { this._modeBeforeObserver = this.state.mode; this.state.mode = 'observer'; }
    else { if (this.state.mode === 'observer') this.state.mode = this._modeBeforeObserver || 'eva'; this.camQuat.copy(this.quaternion); this.applyCamera(0); }
  }

  /** Pose names this player understands (App routes them here). */
  hasView(name) { return ['airlock', 'eva', 'eva-far', 'inside', 'crewlock'].includes(name) || !!this.ctx.station?.interior?.view(name); }

  /**
   * Poses for screenshots and the menu: 'inside' (start), 'interior-*' / 'cupola-inside' / 'airlock-inside'
   * (inside, no suit), 'airlock' (suited in the crew lock, inner hatch closed), 'eva', 'eva-far'.
   */
  setView(name) {
    this.ctx.observatory?.seated?.recover();
    this.airlock=this.ctx.station?.airlock||this.airlock;
    const al = this.airlock;
    const st = this.state;
    const interior = this.ctx.station?.interior;
    const stand = al?.standPosition || new THREE.Vector3(0, 0, 10);
    this._lastView = name;
    this.body.velocity.set(0, 0, 0); this.body.omega.set(0, 0, 0);
    this._release();
    this._endSequence();
    this._killRequested = false;
    const iv = name === 'airlock' || name === 'crewlock' ? null : interior?.view(name);
    if (iv) {
      // inside the station without the suit
      this._setSuited(false);
      st.mode = 'iva'; st.airlockPressure = 1; st.inside = true;
      this._setHatch(false); this._setInner(true);
      this._stowTether();
      if (iv.ring) this.iva.placeRing(iv.x, iv.rho, iv.phi, iv.yaw, iv.pitch, !!iv.ladder);
      else this.iva.placeStation(iv.pos, iv.look);
      this.camQuat.copy(this.quaternion);
      this.applyCamera(0);
      this._updateTether(0);
      return;
    }
    if (name === 'airlock' || name === 'crewlock') {
      _v.copy(stand);
      this.lookAlong(_v, al?.lookDirection || new THREE.Vector3(0, 0, 1));
      this._setHatch(false); this._setInner(false);
      st.mode = 'airlock'; st.airlockPressure = 1; st.inside = true;
      this._setSuited(true);
      this._stowTether();
      this.iva.frame = 'station';
      this.iva.zone = interior?.byId?.get('airlockC') || null;
    } else if (name === 'eva-far') {
      // ~60 m above/beside the station core, looking down at the hub and the ring
      _v.set(-16, 54, 36);
      this.lookAt(_v, _v2.set(-4, -2, 2));
      st.mode = 'eva'; st.airlockPressure = 0; st.inside = false;
      this._setSuited(true);
      // 60 m out is beyond the 25 m tether: this pose is an untethered free flight
      st.tetherAttached = false; st.tetherStowed = false; st.reeling = false; this._reattachBlock = 2;
      this._setHatch(true); this._setInner(false);
    } else {
      // 'eva' (default): 12 m outside the hatch, looking back at the open hatch
      const exit = al?.exitDirection || new THREE.Vector3(0, 0, 1);
      _v.copy(this.hatchCenter).addScaledVector(exit, 12).add(_v2.set(1.8, 1.1, 0));
      this.lookAt(_v, _v2.copy(this.hatchCenter).add(_v3.set(0.3, 0.2, 0)));
      st.mode = 'eva'; st.airlockPressure = 0; st.inside = false;
      this._setSuited(true);
      this._attachTether(false);
      this._setHatch(true); this._setInner(false);
    }
    this.body.reset(_v, _q);
    this.camQuat.copy(this.quaternion);
    this._refreshColliders(true);
    if (st.mode === 'eva') this.collision.resolve(this.position, this.velocity, this.radius, 0, 0);
    this.applyCamera(0);
    this._updateTether(0);
  }

  /** Suit on / off: first-person suit model, body radius, the suit on its mount in the equipment lock. */
  _setSuited(on) {
    const st = this.state;
    st.suited = on;
    this.radius = on ? BODY_RADIUS : 0.3;
    this.suit?.setVisible(on && this.active);
    const interior = this.ctx.station?.interior;
    if(!on)this._wornSuit=null;
    const local=interior?.byId?.get(this.airlock?.equipmentZone||'airlockE')?.suitObjects;
    if(on&&!this._wornSuit)this._wornSuit=local?.[0]||null;
    for(const info of this.ctx.station?.airlocks||[this.airlock])for(const s of interior?.byId?.get(info?.equipmentZone||'airlockE')?.suitObjects||[])s.group.visible=!on||s!==this._wornSuit;
  }

  /** Inner airlock hatch (equipment lock <-> crew lock); fast-forwarded in shot mode and before the first frame. */
  _setInner(open) {
    const h = this.airlock?.innerHatch;
    if (!h) return;
    open ? h.open() : h.close();
    if (this.ctx.isShot || !this.ctx.app?.ready) { try { (this.airlock?.id==='aft'?this.ctx.station.aftAirlockPart:this.ctx.station.airlockPart)?.update?.(10); } catch (_) { /* optional */ } }
  }

  /** Command the hatch; screenshots cannot wait 4 s for the motor, so the animation is fast-forwarded in shot mode. */
  _setHatch(open) {
    const al = this.airlock;
    // Named viewpoints explicitly initialise a scenario; normal operation uses the cycle below.
    if(al)al.pressureKpa=open?0:101.3;
    if (!al?.hatch) return;
    open ? al.hatch.open() : al.hatch.close();
    if (this.ctx.isShot) { try { (this.airlock?.id==='aft'?this.ctx.station.aftAirlockPart:this.ctx.station.airlockPart)?.update?.(10); } catch (_) { /* optional */ } }
  }

  /** Inside the airlock the tether is unhooked and stowed on the reel (it is clipped to the anchor outside the hatch when leaving). */
  _stowTether() {
    const st = this.state;
    st.tetherAttached = false; st.tetherStowed = true; st.tetherTaut = false; st.reeling = false; st.tetherLength = TETHER_MAX;
  }

  _attachTether(sound = true) {
    const st = this.state;
    if(this.airlock?.tetherAnchor)this.tetherAnchor=this.airlock.tetherAnchor;
    st.tetherAttached = true; st.tetherStowed = false; st.tetherLength = TETHER_MAX; st.reeling = false; this._reattachBlock = 0;
    if (sound) this.ctx.audio?.play?.('grab');
  }

  /** Orientation (into _q) looking along dir from pos; roll-free w.r.t. world up. */
  lookAlong(pos, dir) {
    _v2.copy(dir).normalize();
    // Matrix4.lookAt(eye, target, up): the camera looks down its -Z toward target
    // Eye and up must not share a scratch vector: vertical views used to move the eye to +Z,
    // tilting a straight-down cupola view about 45 degrees towards the horizon.
    _m.lookAt(LOOK_ORIGIN, _v2, Math.abs(_v2.y) > 0.98 ? LOOK_VERTICAL_UP : UP);
    _q.setFromRotationMatrix(_m);
    return _q;
  }
  lookAt(pos, target) { return this.lookAlong(pos, _v3.subVectors(target, pos)); }

  // ---------------------------------------------------------------- main loop
  /**
   * Physics runs in sim time: up to x10 (PLAYER_MAX_RATE) in sub-steps of <= 1/60 s; above that the astronaut
   * is "on rails" — free flight freezes in the station frame, while actual ladder/deck support carries
   * its occupant; consumables freeze and the view can turn (state.onRails, HUD tag, 'player:rails').
   */
  update(dt, ctx) {
    const st = this.state;
    if(ctx.app?.pilotContext?.crew){this._updateSuitConsumables(dt,false);return;}
    const rate = ctx.time?.rate ?? ctx.time?.scale ?? 1;
    const rails = rate > PLAYER_MAX_RATE;
    if (rails !== !!st.onRails) { st.onRails = rails; ctx.events?.emit?.('player:rails', rails); }
    const pilotSeat=ctx.station?.interior?.pilotTransfer?.seat;
    if(pilotSeat?.active){if(this.active){if(ctx.input.wasPressed('KeyE'))pilotSeat.interact();this.applyCamera(0);}this._updateSuitConsumables(dt,false);return;}
    if (!this.active) {
      if (this._modeBeforeObserver !== 'eva') this.iva.updateSuspended();
      if (!rails) this._updateSuitConsumables(dt, false);
      return;
    }
    // The ocular owns the camera while the astronaut uses the instrument restraint.
    if (ctx.observatory?.seated?.active || ctx.observatory?.viewing) { this._updateSuitConsumables(dt, false); return; }
    const inp = ctx.input;
    const body = this.body;
    // sub-steps of <= 1/60 s of sim time (at most 12 per frame; each <= 1/20 s)
    const total = rails ? 0 : Math.max(0, dt || 0);
    const n = total > 0 ? Math.min(12, Math.max(1, Math.ceil(total * 60 - 1e-6))) : 1;
    let h = Math.min(total / n, 1 / 20);
    if (!(h > 0)) h = 0;

    this._colliderTimer += h * n;
    if (this._colliderTimer > 0.5) { this._colliderTimer = 0; this._refreshColliders(false); }

    // ----- hotkeys -----
    if (inp.wasPressed('KeyX') && st.mode !== 'eva') { this.iva.requestAlignment(); ctx.audio?.play?.('click'); }
    else if (inp.wasPressed('KeyX')) {
      body.rotationMode = body.rotationMode === 'aah' ? 'free' : 'aah';
      st.rotationMode = body.rotationMode; st.stabilization = body.rotationMode === 'aah';
      st.rotationModeLabel = st.stabilization ? 'стабилизация' : 'свободный';
      ctx.audio?.play?.('click');
    }
    if (inp.wasPressed('KeyL')) { this.lampAuto = false; this.suit.setLamp(!this.suit.lampOn); st.lampOn = this.suit.lampOn; ctx.audio?.play?.('click'); }
    if (!rails) {
      if (inp.wasPressed('KeyE')) this._onInteract();
      if(pilotSeat?.active){this._updateSuitConsumables(dt,false);this.applyCamera(0);return;}
      if (inp.wasPressed('KeyR')) {
        if (inp.pressedShift.KeyR || inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) {
          if (st.tetherAttached && st.mode === 'eva') { st.tetherAttached = false; st.reeling = false; this._reattachBlock = 2; ctx.audio?.play?.('detach'); }
        } else if (st.tetherAttached) { st.reeling = !st.reeling; ctx.audio?.play?.('click'); }
      }
      if (inp.wasPressed('KeyV') && !st.holding && st.mode === 'eva') { this._killRequested = !this._killRequested; }
    }

    const allowMouse = inp.pointerLocked || ctx.isShot || !inp.wantPointerLock;
    if(st.mode==='eva' && inp.enabled!==false && !inp.textFocusActive && !inp.keyboardFocusActive && allowMouse){
      if(inp.mouse.wheel) this.helmetZoom=helmetZoomStep(this.helmetZoom,inp.mouse.wheel);
      if(inp.wasPressed('KeyZ')) this.helmetZoom=1;
    }
    const zoom=st.mode==='eva'?this.helmetZoom:1;
    const mdx = allowMouse ? inp.mouse.dx/zoom : 0, mdy = allowMouse ? inp.mouse.dy/zoom : 0;
    // Q/E roll; E doubles as the airlock interaction key when an airlock action is available
    const interactAvailable = st.mode === 'airlock' || !!this._evaAirlockAction() || !!st.sequence || st.mode === 'iva';
    const rollAxis = -(inp.isDown('KeyQ') ? 1 : 0) + (inp.isDown('KeyE') && !interactAvailable ? 1 : 0);

    // ----- physics sub-steps (key presses count in the first one only; the mouse travel is split evenly)
    const pressed = inp.pressed;
    for (let k = 0; k < n; k++) {
      if (k > 0 || rails) inp.pressed = NO_KEYS;
      try { this._physicsStep(h, ctx, mdx / n, mdy / n, rails ? 0 : rollAxis, allowMouse, rails); }
      finally { inp.pressed = pressed; }
    }

    // ----- telemetry -----
    st.propellant = body.propellant;
    st.thrusting = body.thrusting; st.boost = body.boost && body.thrusting; st.killing = body.killing;
    st.rotationThrust = body.rotThrust;
    // Unsupported flight/braking uses the station frame. A nonzero coordinate velocity relative
    // to the spinning collar must not be presented as motion of a stationary astronaut.
    const deckSpeed = this.iva?.frame === 'ring' && st.mode !== 'eva' && (this.iva.ladder || (this.iva.grounded && st.gravity * 9.81 >= 1.2));
    st.speedReference = deckSpeed ? 'ring' : 'station';
    st.speedRelative = deckSpeed ? this.iva.vL.length() : this.velocity.length();
    st.angularSpeed = body.omega.length();
    st.distanceToAirlock = this.position.distanceTo(this.airlock?.standPosition || this.hatchCenter);
    const airlockAction=this._evaAirlockAction();
    st.canEnterAirlock = airlockAction==='enter';
    st.canPrepareAirlock = airlockAction==='prepare';
    st.impact = this._impactFlash; this._impactFlash *= Math.exp(-h * n * 4);
    if (!rails) this._updateSuitConsumables(dt, true);
    this._updatePrompt();
    this._autoLamp();
    st.lampOn = this.suit.lampOn;

    // ----- visuals -----
    this.applyCamera(h);
    this.suit.update(h * n, {
      thrustLocal: body.thrustLocal, thrusting: body.thrusting, boost: body.boost, rotThrust: body.rotThrust,
      // Proximity alone must not make a hand chase whichever rail happens to be nearest this frame.
      reach: st.holding ? this.handrailPoint : null, grabbing: !!st.holding,
      speed: st.speedRelative, position: this.position, quaternion: this.quaternion,
    });
    this._updateTether(h * n);
  }

  /** One physics step of h sim seconds (h = 0 on rails: the body stays put, the view still turns). */
  _physicsStep(h, ctx, mdx, mdy, rollAxis, allowMouse, rails) {
    const inp = ctx.input, st = this.state, body = this.body;
    // ----- sequence (airlock) -----
    this._updateSequence(h);

    // ----- handrail proximity (outside; the IVA controller searches the interior rails) -----
    if (st.mode === 'eva') this._findHandrail();
    this._updateInsideTargets();

    body.thrusting = false; body.rotThrust = 0; body.killing = false;
    if (st.mode !== 'eva') {
      // ----- inside the station: IVA movement (zero-g / spin gravity / ladders), interior colliders
      this.iva.update(h, inp, mdx, mdy, rollAxis, allowMouse);
      st.contact = this.iva.contact;
      st.distanceToStation = 0;
      st.colliderDistance = 0;
      return;
    }
    if (rails) {
      // frozen relative to the station: look around only (yaw / pitch about the body axes)
      if (allowMouse && (mdx || mdy)) {
        this.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), -mdx * RAILS_LOOK));
        this.quaternion.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -mdy * RAILS_LOOK)).normalize();
      }
      return;
    }
    if (st.holding) {
      this._updateHolding(h, inp, mdx, mdy, rollAxis, allowMouse);
    } else {
      // translation thrusters in the body frame: W/S -> -Z/+Z, A/D -> -X/+X, Space/Ctrl -> +Y/-Y
      _local.set(inp.axis('KeyA', 'KeyD'), (inp.isDown('Space') ? 1 : 0) - (inp.isDown('ControlLeft') || inp.isDown('ControlRight') ? 1 : 0), -inp.axis('KeyS', 'KeyW'));
      const boost = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
      const thrustInput = _local.lengthSq() > 0;
      if (thrustInput) this._killRequested = false;
      body.thrust(_local, boost, h, ctx.particles);
      body.rotate(mdx, mdy, rollAxis, h, allowMouse);
      if (this._killRequested) { if (!body.kill(h, ctx.particles)) this._killRequested = false; }
      // grab
      if (inp.wasPressed('KeyG') && st.nearHandrail) this._grab(st.nearHandrail);
      // tether
      this._tetherPhysics(h);
      if (st.sequence&&!st.sequence.entryPreparation) this._holdInChamber(h);
      body.integrate(h);
    }

    // ----- collision -----
    const c = this.collision.resolve(this.position, this.velocity, this.radius, RESTITUTION, FRICTION, undefined, body);
    if (st.tetherAttached) body.constrainTether(this.tetherAnchor, st.tetherLength, HIP_OFFSET);
    st.contact = c.count > 0;
    st.distanceToStation = Math.max(0, c.minDistance);          // suit surface -> nearest collider surface
    st.colliderDistance = c.minDistance + this.radius;          // body centre -> nearest collider surface
    st.nearestCollider = c.nearest ? c.nearest.name || c.nearest.type : '';
    st.collisionNormalImpulseNs = c.normalImpulse; st.collisionFrictionImpulseNs = c.frictionImpulse;
    st.collisionWorkJ = c.workJ; st.collisionSurfaceWorkJ = c.surfaceWorkJ;
    st.tetherForceN = body.tetherForce; st.tetherWorkJ = body.tetherWorkJ; st.tetherConstraintWorkJ = body.tetherConstraintWorkJ;
    if (c.impact > 0.05) {
      // CollisionWorld already applied the same physical contact impulse to translation and spin.
      this._impactFlash = Math.min(1, c.impact * 0.6);
      ctx.audio?.play?.('impact', { strength: Math.min(1, c.impact / 2.5) });
      this._exertion = Math.min(1, this._exertion + c.impact * 0.2);
      if (st.holding && c.impact > 1.0) this._release();
    }
    // while gripping a rail the hull may push the body: let the grip offset follow instead of fighting it
    if (st.holding && c.count > 0) {
      this.holdOffset.subVectors(this.position, this.handrailPoint);
      const d = this.holdOffset.length();
      if (d > 0.95) this.holdOffset.multiplyScalar(0.95 / d);
    }
  }

  // ---------------------------------------------------------------- camera
  applyCamera(h) {
    // slight inertia lag of the view (~0.07 s) + tiny thruster vibration; no head bob
    // (no lag in the spinning ring: the view turns with the ring, a lag would read as a constant tilt)
    if (h > 0 && this.iva?.frame !== 'ring') this.camQuat.slerp(this.quaternion, 1 - Math.exp(-h / 0.07)); else this.camQuat.copy(this.quaternion);
    this.camera.position.copy(this.position);
    const vib = this.body.thrusting ? (this.body.boost ? 0.0022 : 0.0012) : (this.body.rotThrust > 0.3 ? 0.0006 : 0);
    if (vib > 0) {
      _e.set((Math.random() - 0.5) * vib, (Math.random() - 0.5) * vib, (Math.random() - 0.5) * vib * 0.5);
      _q.setFromEuler(_e);
      this.camera.quaternion.copy(this.camQuat).multiply(_q);
    } else this.camera.quaternion.copy(this.camQuat);
    const fov=this.state.mode==='eva'?helmetFov(this.helmetZoom):HELMET_BASE_FOV;
    this.state.helmetZoom=this.state.mode==='eva'?this.helmetZoom:1;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld(); // the suit IK converts world targets into camera space this frame
  }

  // ---------------------------------------------------------------- colliders
  /** Collect station + airlock + ship collider arrays; rebuilt (at ~1 Hz) only when a source array changes. */
  _refreshColliders(force) {
    const st = this.ctx.station, ships = this.ctx.ships?.ships;
    this._colliderSources = this._colliderSources || [];
    const prev = this._colliderSources;
    let changed = force || prev.length !== 2 + (ships ? ships.length : 0);
    if (!changed) {
      changed = prev[0] !== st?.colliders || prev[1] !== st?.airlock?.interiorColliders || prev[0]?.length !== this._colliderCount0;
      if (!changed && ships) for (let i = 0; i < ships.length; i++) { const c = ships[i].colliders; if (prev[2 + i] !== c || (c ? c.length : 0) !== (this._shipCounts?.[i] ?? -1)) { changed = true; break; } }
    }
    if (!changed) return;
    prev.length = 0;
    prev.push(st?.colliders, st?.airlock?.interiorColliders);
    this._colliderCount0 = st?.colliders?.length;
    this._shipCounts = this._shipCounts || [];
    this._shipCounts.length = 0;
    if (ships) for (const s of ships) { prev.push(s.colliders); this._shipCounts.push(s.colliders ? s.colliders.length : 0); }
    this.collision.setColliders(...prev);
  }

  // ---------------------------------------------------------------- handrails
  _findHandrail() { this._findHandrailIn(this.ctx.station?.handrails); }

  /** Nearest grabbable rail of `rails` within reach (sets nearHandrail / handrailDistance / handrailPoint). */
  _findHandrailIn(rails) {
    const st = this.state;
    if (st.holding) { st.nearHandrail = st.holding; st.handrailDistance = 0; return; }
    st.nearHandrail = null; st.handrailDistance = Infinity;
    if (!rails) return;
    let best = HANDRAIL_RANGE + this.radius, bestRail = null;
    for (let i = 0, n = rails.length; i < n; i++) {
      const r = rails[i];
      // cheap reject on the segment midpoint (bounding sphere of the rail + grab range)
      const mx = (r.a.x + r.b.x) * 0.5 - this.position.x, my = (r.a.y + r.b.y) * 0.5 - this.position.y, mz = (r.a.z + r.b.z) * 0.5 - this.position.z;
      const hx = (r.b.x - r.a.x) * 0.5, hy = (r.b.y - r.a.y) * 0.5, hz = (r.b.z - r.a.z) * 0.5;
      const reach = Math.sqrt(hx * hx + hy * hy + hz * hz) + best + 0.2;
      if (mx * mx + my * my + mz * mz > reach * reach) continue;
      closestOnSegment(r.a, r.b, this.position, _v);
      const d = _v.distanceTo(this.position) - r.radius;
      if(r.privateRest===true&&(d+r.radius>.95||!r.canGrab?.(this)))continue;
      if (d < best) { best = d; bestRail = r; _v2.copy(_v); }
    }
    if (bestRail) { st.nearHandrail = bestRail; st.handrailDistance = Math.max(0, best - this.radius); this.handrailPoint.copy(_v2); }
  }

  _grab(rail, preserveOffset = false) {
    if(rail.privateRest===true){closestOnSegment(rail.a,rail.b,this.position,_v);if(_v.distanceToSquared(this.position)>.95*.95+1e-12||!rail.canGrab?.(this))return false;preserveOffset=true;}
    const st = this.state;
    st.holding = rail;
    this.holdT = closestOnSegment(rail.a, rail.b, this.position, this.handrailPoint);
    this.holdOffset.subVectors(this.position, this.handrailPoint);
    // keep the body within arm's reach of the rail
    const d = this.holdOffset.length();
    if (!preserveOffset) {
      if (d > 0.95) this.holdOffset.multiplyScalar(0.95 / d);
      if (d < 0.5) this.holdOffset.setLength(0.5);
    }
    this.velocity.set(0, 0, 0);
    this.body.omega.set(0, 0, 0);
    this._killRequested = false;
    this.ctx.audio?.play?.('grab');
    this._exertion = Math.min(1, this._exertion + 0.15);
  }

  _release(impulseDir = null, speed = 0) {
    const st = this.state;
    if (!st.holding) return;
    st.holding = null;
    if (impulseDir) { this.velocity.addScaledVector(impulseDir, speed); this.ctx.audio?.play?.('release'); }
  }

  _updateHolding(h, inp, mdx, mdy, rollAxis, allowMouse) {
    const st = this.state, rail = st.holding;
    // crawl along the rail: A/D (or W/S) move the grab point; stop at the ends
    const along = inp.axis('KeyA', 'KeyD') + inp.axis('KeyS', 'KeyW');
    const len = rail.a.distanceTo(rail.b);
    if (along !== 0 && len > 1e-4) {
      // crawl direction relative to the view: moving "right" means toward the rail end that is on the right
      _v.subVectors(rail.b, rail.a).multiplyScalar(1 / len);
      _v2.set(1, 0, 0).applyQuaternion(this.quaternion);
      const sign = _v.dot(_v2) >= 0 ? 1 : -1;
      this.holdT = THREE.MathUtils.clamp(this.holdT + (along * sign * CRAWL_SPEED * h) / len, 0, 1);
      this._exertion = Math.min(1, this._exertion + 0.3 * h);
      this.ctx.audio?.setParam?.('crawl', 1);
    } else this.ctx.audio?.setParam?.('crawl', 0);
    this.handrailPoint.copy(rail.a).lerp(rail.b, this.holdT);
    this.position.copy(this.handrailPoint).add(this.holdOffset);
    this.velocity.set(0, 0, 0);
    // look around freely (attitude hold while gripping; the hand keeps the body in place)
    this.body.rotate(mdx, mdy, rollAxis, h, allowMouse);
    this.body.omega.multiplyScalar(Math.exp(-h / 0.12));
    this.body.integrate(h);
    // keep the arm reachable: the body may rotate but stays at the hold offset (rotation about the body centre)
    if (inp.wasPressed('Space')) {
      _v.set(0, 0, -1).applyQuaternion(this.quaternion);
      this._release(_v, PUSH_OFF_SPEED);
      this._exertion = Math.min(1, this._exertion + 0.2);
    } else if (inp.wasPressed('KeyG')) this._release();
    this.state.tetherLength = Math.max(this.state.tetherLength, 0);
    this._tetherPhysics(h, true);
  }

  // ---------------------------------------------------------------- tether
  _tetherPhysics(h, holding = false) {
    const st = this.state;
    this.hip.copy(HIP_OFFSET).applyQuaternion(this.quaternion).add(this.position);
    const d = this.hip.distanceTo(this.tetherAnchor);
    st.tetherDistance = d;
    if (!st.tetherAttached) {
      st.tetherTaut = false;
      if (this._reattachBlock > 0) this._reattachBlock -= h;
      else if (d < 3 && st.mode === 'eva' && !st.tetherStowed) this._attachTether(true);
      return;
    }
    if (st.reeling) {
      st.tetherLength = Math.max(1.2, st.tetherLength - TETHER_REEL_SPEED * h);
      if (st.tetherLength <= 1.2 && d < 2.5) st.reeling = false;
    } else if (st.tetherLength < TETHER_MAX && !st.sequence) {
      // the reel pays out freely when the astronaut moves away
      st.tetherLength = Math.min(TETHER_MAX, Math.max(st.tetherLength, Math.min(d, TETHER_MAX)));
    }
    if (holding) { st.tetherTaut = false; return; }
    this.body.tether(this.tetherAnchor, st.tetherLength, HIP_OFFSET, h);
    st.tetherTaut = this.body.tetherTaut;
    if (st.tetherTaut) this._exertion = Math.min(1, this._exertion + 0.4 * h);
  }

  _updateTether(h) {
    const st = this.state;
    const show = st.tetherAttached && this.active;
    this.tether.setVisible(show);
    if (!show) return;
    this.hip.copy(HIP_OFFSET).applyQuaternion(this.quaternion).add(this.position);
    _fwd.set(0, 0, -1).applyQuaternion(this.quaternion);
    this.tether.update(this.tetherAnchor, this.hip, st.tetherLength, h, _fwd);
  }

  // ---------------------------------------------------------------- airlock sequence
  /** Where the astronaut is relative to the airlock: 'crew' (crew lock), 'equip' (equipment lock) or ''. */
  _airlockSection() {
    const z = this.iva?.zone?.id;
    return z === (this.airlock?.crewZone||'airlockC') ? 'crew' : z === (this.airlock?.equipmentZone||'airlockE') ? 'equip' : '';
  }

  _selectAirlock() {
    if(this.state.sequence)return; // A running cycle owns its instance until completion.
    let choice=null,best=Infinity;
    for(const info of this.ctx.station?.airlocks||[]){
      if(this.state.mode==='eva'){
        const d=this.position.distanceToSquared(info.hatchCenter);
        if(d<best){best=d;choice=info;}
      }else if(this.iva.zone?.id===info.equipmentZone||this.iva.zone?.id===info.crewZone){choice=info;break;}
    }
    if(!choice)return;
    if(choice!==this.airlock)this.state.airlockPressure=(choice.pressureKpa??101.3)/101.3;
    this.airlock=choice;this.hatchCenter=choice.hatchCenter;
    // Choosing another entry point cannot teleport an already clipped tether anchor.
    if(!this.state.tetherAttached)this.tetherAnchor=choice.tetherAnchor;
  }

  /** Outside preparation never changes the astronaut pose, tether or mode.
   * Closing/repressurising is requested only after the real open doorway has
   * been crossed; hatch obstruction still owns the final closure clearance. */
  _evaAirlockAction() {
    const st=this.state,al=this.airlock;
    if(st.mode!=='eva'||st.sequence||!al?.hatchCenter||!al.standPosition||!al.exitDirection)return '';
    const inChamber=this.position.distanceTo(al.standPosition)<1.5&&_v.subVectors(this.position,al.hatchCenter).dot(al.exitDirection)<-.2;
    const open=al.hatch?.progress>=.999&&(al.pressureKpa??101.3)<.5;
    if(inChamber&&open)return 'enter';
    const outside=this.position.distanceTo(al.hatchCenter)<2&&_v.subVectors(this.position,al.hatchCenter).dot(al.exitDirection)>=-.2;
    return !open&&(outside||inChamber)?'prepare':'';
  }

  _onInteract() {
    const rest=this.ctx.station?.interior?.quarters;if(rest?.restRoom>=0){rest.interact();return;}
    this._selectAirlock();
    if(this.ctx.station?.interior?.pilotTransfer?.interact())return;
    if(this.ctx.station?.interior?.h1Hatch?.interact())return;
    if(this.ctx.station?.interior?.circulator?.interact())return;
    if(this.ctx.station?.interior?.windowCovers?.interact())return;
    if(this.ctx.station?.interior?.commonStowage?.interact())return;
    if(this.ctx.station?.interior?.commonLights?.interact())return;
    if(this.ctx.station?.interior?.wardroom?.interact())return;
    if(this.ctx.station?.interior?.quarters?.interact())return;
    if(this.ctx.station?.interior?.galley?.interact())return;
    if(this.ctx.station?.interior?.serviceWater?.interact())return;
    const st = this.state, al = this.airlock;
    if (!al || st.sequence) return;
    const sec = this._airlockSection();
    if (st.mode === 'iva') {
      if (st.nearSuit) this._startSequence('don');
      else if (st.nearInnerHatch) this._startSequence(al.innerHatch?.isOpen ? 'innerClose' : 'innerOpen');
    } else if (st.mode === 'airlock') {
      if (sec === 'crew' || (!this.ctx.station?.interior?.ready)) {
        // inner hatch first, then the depress and the outer hatch
        if (al.innerHatch && al.innerHatch.progress > 0.001) this._startSequence('innerClose', 'depress');
        else this._startSequence('depress');
      } else if (st.nearInnerHatch) this._startSequence(al.innerHatch?.isOpen ? 'innerClose' : 'innerOpen');
      else if (st.nearSuit) this._startSequence('doff');
    } else if (st.mode === 'eva') {
      const action=this._evaAirlockAction();
      if(action==='enter')this._startSequence('close');
      else if(action==='prepare')this._startSequence(al.innerHatch&&al.innerHatch.progress>.001?'innerClose':'depress',al.innerHatch&&al.innerHatch.progress>.001?'depress':null,true);
    }
  }

  _startSequence(name, next = null, entryPreparation = !!this.state.sequence?.entryPreparation) {
    const st = this.state, al = this.airlock;
    if(name==='innerOpen'&&((al?.hatch?.progress??0)>.001||(al?.pressureKpa??101.3)<100.8))name='close';
    this._seqTimer = 0;
    st.sequence = { name, progress: 0, entryPreparation };
    this._seqNext = next;
    const audio = this.ctx.audio;
    if (name === 'depress') { audio?.play?.('depress', { duration: DEPRESS_TIME }); }
    else if (name === 'hatchOpen') { audio?.play?.('hatchMotor', { duration: 4 }); this._seqPromise = al.hatch.open().then(() => { if (st.sequence?.name === 'hatchOpen'&&al.hatch.isOpen) this._finishExit(); }); }
    else if (name === 'close') { audio?.play?.('hatchMotor', { duration: 4 }); this._release(); this._stowTether(); this._seqPromise = al.hatch.close().then(() => { if (st.sequence?.name === 'close'&&al.hatch.progress<=.001) { audio?.play?.('clunk'); this._startSequence('repress'); } }); }
    else if (name === 'repress') { audio?.play?.('repress', { duration: REPRESS_TIME }); }
    else if (name === 'innerClose' || name === 'innerOpen') {
      audio?.play?.('hatchMotor', { duration: 2.5 });
      const open = name === 'innerOpen';
      this._seqPromise = (open ? al.innerHatch.open() : al.innerHatch.close()).then(() => {
        if (st.sequence?.name !== name) return;
        if(open?!al.innerHatch.isOpen:al.innerHatch.progress>.001)return;
        audio?.play?.('clunk');
        const nx = this._seqNext,entry=st.sequence.entryPreparation;
        this._endSequence();
        if (nx) this._startSequence(nx,null,entry);
      });
    } else if (name === 'don' || name === 'doff') { audio?.play?.('suit', { duration: name === 'don' ? DON_TIME : DOFF_TIME }); this._release(); }
  }

  _endSequence() { this.state.sequence = null; this._seqPromise = null; }

  /** Hatch fully open: clip the tether to the anchor and go EVA. */
  _finishExit() {
    const st = this.state;
    this.ctx.audio?.play?.('clunk');
    if(st.sequence?.entryPreparation){this._endSequence();this._refreshColliders(true);return;}
    st.mode = 'eva'; st.inside = false;
    this._attachTether(true);
    this._endSequence();
    this._refreshColliders(true);
  }

  /** While the hatch cycles the astronaut keeps a hand on the chamber handhold: drift is damped and the body is drawn back to the stand point. */
  _holdInChamber(h) {
    const stand = this.airlock?.standPosition;
    if (!stand || h <= 0) return;
    _v.subVectors(stand, this.position);
    if (_v.lengthSq() > 25) return;            // not in the chamber any more (free flight)
    this.velocity.addScaledVector(_v, 1.5 * h).multiplyScalar(Math.exp(-2.5 * h));
    this.body.omega.multiplyScalar(Math.exp(-1.5 * h));
  }

  _updateSequence(h) {
    const st = this.state, seq = st.sequence, al = this.airlock;
    if (!seq) return;
    this._seqTimer += h;
    if (seq.name === 'depress') {
      seq.progress = Math.min(1, this._seqTimer / DEPRESS_TIME);
      st.airlockPressure = 1 - seq.progress;
      if (seq.progress >= 1) { st.airlockPressure = 0; this._startSequence('hatchOpen'); }
    } else if (seq.name === 'hatchOpen' || seq.name === 'close') {
      const p = al?.hatch?.progress ?? 0;
      seq.progress = seq.name === 'hatchOpen' ? p : 1 - p;
      // Actual completion recovers a missed callback; elapsed time cannot open a blocked hatch.
      if (seq.name==='hatchOpen'?p>=.999:p<=.001) { if (seq.name === 'hatchOpen') this._finishExit(); else this._startSequence('repress'); }
    } else if (seq.name === 'repress') {
      seq.progress = Math.min(1, this._seqTimer / REPRESS_TIME);
      st.airlockPressure = seq.progress;
      if (seq.progress >= 1) {
        st.airlockPressure = 1; st.mode = st.suited?'airlock':'iva'; st.inside = true;
        st.propellant = this.body.propellant = 1; st.o2 = 1; st.power = Math.max(st.power, 0.95);
        this._stowTether();
        this.iva.frame = 'station';
        this.iva.zone = this.ctx.station?.interior?.locate(this.position,this.iva.zone,.1)||this.ctx.station?.interior?.byId?.get(al?.crewZone||'airlockC') || this.iva.zone;
        this._endSequence();
        this.ctx.audio?.play?.('click');
        // the crew lock is pressurised again: open the inner hatch to the equipment lock
        if (al?.innerHatch) this._startSequence('innerOpen');
      }
    } else if (seq.name === 'innerClose' || seq.name === 'innerOpen') {
      const p = al?.innerHatch?.progress ?? 0;
      seq.progress = seq.name === 'innerOpen' ? p : 1 - p;
      if(seq.name==='innerOpen'?p>=.999:p<=.001){const nx=this._seqNext,entry=seq.entryPreparation;this._endSequence();if(nx)this._startSequence(nx,null,entry);}
    } else if (seq.name === 'don' || seq.name === 'doff') {
      const T = seq.name === 'don' ? DON_TIME : DOFF_TIME;
      seq.progress = Math.min(1, this._seqTimer / T);
      this.velocity.multiplyScalar(Math.exp(-4 * h));
      if (seq.progress >= 1) {
        const don = seq.name === 'don';
        this._endSequence();
        if (don) this._wornSuit = this.ctx.station?.interior?.nearestSuit(this.position)?.suit || null;
        this._setSuited(don);
        st.mode = don ? 'airlock' : 'iva';
        st.o2 = 1; st.power = Math.max(st.power, 0.95); st.propellant = this.body.propellant = 1;
        this.ctx.audio?.play?.('clunk');
        this.ctx.hud?.notify?.(don ? 'Скафандр надет. Проверка герметичности: норма.' : 'Скафандр снят и поставлен на зарядку.', { kind: 'info' });
      }
    }
    if(al)al.pressureKpa=101.3*st.airlockPressure;
  }

  // ---------------------------------------------------------------- suit
  _updateSuitConsumables(dt, active) {
    const st = this.state;
    const simDt = Math.min(Math.max(dt, 0), 30);
    const body = this.body;
    const effort = this._exertion;
    if (st.suited) {
      st.o2 = Math.max(0, st.o2 - (simDt / O2_DURATION) * (1 + 1.5 * effort));
      st.power = Math.max(0, st.power - (simDt / POWER_DURATION) * (this.suit.lampOn ? 1.6 : 1));
    }
    // heart rate: exertion from thrust use, speed, taut tether, contacts
    const hrTarget = 62 + 35 * effort + 8 * Math.min(st.speedRelative, 3) + (st.tetherTaut ? 22 : 0) + (st.killing ? 6 : 0) + (st.o2 < 0.1 && st.suited ? 25 : 0);
    const k = 1 - Math.exp(-Math.min(simDt, 1) / 6);
    st.heartRate = THREE.MathUtils.clamp(st.heartRate + (hrTarget - st.heartRate) * k, 60, 140);
    if (active) {
      const use = (body.thrusting ? (body.boost ? 0.9 : 0.5) : 0) + body.rotThrust * 0.3;
      this._exertion = THREE.MathUtils.clamp(this._exertion + (use * 0.25 - 0.08) * Math.min(dt / (this.ctx.time?.scale || 1), 0.1), 0, 1);
    } else this._exertion = Math.max(0, this._exertion - 0.05 * Math.min(simDt, 1));
    // suit skin temperature follows sun exposure slowly; the cooling loop keeps the inside near 21 C
    const sun = this.ctx.orbit?.local?.sunVisible ?? 1;
    const tTarget = st.mode !== 'eva' ? 21.5 : 20.5 + 4.5 * sun - 1.5 * (1 - sun);
    st.suitTemp += (tTarget - st.suitTemp) * (1 - Math.exp(-Math.min(simDt, 5) / 90));
    st.suitPressure = 1;
  }

  _autoLamp() {
    if (!this.lampAuto) return;
    const sun = this.ctx.orbit?.local?.sunVisible ?? 1;
    const want = this.state.mode === 'eva' && sun < 0.25;
    if (want !== this.suit.lampOn) this.suit.setLamp(want);
  }

  /** Interaction targets inside: spacesuit mounts and the inner airlock hatch. */
  _updateInsideTargets() {
    this._selectAirlock();
    const st = this.state, interior = this.ctx.station?.interior, al = this.airlock;
    st.nearSuit = false; st.nearInnerHatch = false;
    if (st.mode === 'eva' || !interior?.ready) return;
    const sec = this._airlockSection();
    if (sec === 'equip') {
      if (st.suited) st.nearSuit = !!this._wornSuit && this._wornSuit.position.distanceTo(this.position) < 1.5;
      else { const n = interior.nearestSuit(this.position); st.nearSuit = !!n && n.distance < 1.4 && n.suit.group.visible; }
    }
    if (al?.innerHatchCenter && (sec === 'equip' || sec === 'crew')) st.nearInnerHatch = al.innerHatchCenter.distanceTo(this.position) < 1.5;
  }

  _updatePrompt() {
    const restPrompt=this.ctx.station?.interior?.quarters?.restPrompt();if(restPrompt){this.state.prompt=restPrompt;return;}
    if(this.state.mode==='iva'&&this.iva?.zone?.id==='observatory-gondola'){this.state.prompt=this.ctx.observatory?.seated.canClose()?'E — сесть · H — закрыть люки · T — изображение · Z — инструменты':'Свободное перемещение · кресло слева: E · H — люки · T — изображение';return;}
    if(this.state.mode==='iva'&&this.iva?.zone?.id==='observatory'){this.state.prompt='Проход к обсерватории · H — вернуть модуль и открыть люки';return;}
    const st = this.state;
    const transferPrompt=this.ctx.station?.interior?.pilotTransfer?.prompt();
    if(transferPrompt){st.prompt=transferPrompt;return;}
    const h1Prompt=this.ctx.station?.interior?.h1Hatch?.prompt();
    if(h1Prompt){st.prompt=h1Prompt;return;}
    const circulatorPrompt=this.ctx.station?.interior?.circulator?.prompt();
    if(circulatorPrompt){st.prompt=circulatorPrompt;return;}
    const coverPrompt=this.ctx.station?.interior?.windowCovers?.prompt();
    if(coverPrompt){st.prompt=coverPrompt;return;}
    const commonStowagePrompt=this.ctx.station?.interior?.commonStowage?.prompt();
    if(commonStowagePrompt){st.prompt=commonStowagePrompt;return;}
    const commonLightPrompt=this.ctx.station?.interior?.commonLights?.prompt();
    if(commonLightPrompt){st.prompt=commonLightPrompt;return;}
    const wardroomPrompt=this.ctx.station?.interior?.wardroom?.prompt();
    if(wardroomPrompt){st.prompt=wardroomPrompt;return;}
    const quarterPrompt=this.ctx.station?.interior?.quarters?.prompt();
    if(quarterPrompt){st.prompt=quarterPrompt;return;}
    const galleyPrompt=this.ctx.station?.interior?.galley?.prompt();
    if(galleyPrompt){st.prompt=galleyPrompt;return;}
    const servicePrompt=this.ctx.station?.interior?.serviceWater?.prompt();
    if(servicePrompt){st.prompt=servicePrompt;return;}
    let p = '';
    const sec = this._airlockSection();
    if (st.sequence) {
      const n = st.sequence.name, pct = Math.round(st.sequence.progress * 100);
      const gate=n==='innerClose'||n==='innerOpen'?this.airlock?.innerHatch:n==='close'||n==='hatchOpen'?this.airlock?.hatch:null;
      p = gate?.isObstructed?'Люк остановлен: освободите проём':gate?.isInterlocked?'Блокировка люка: давление или вторая створка':({ depress: 'Сброс давления шлюза…', hatchOpen: 'Открытие наружного люка…', close: 'Закрытие наружного люка…', repress: 'Наддув шлюза…',
        innerClose: 'Закрытие внутреннего люка…', innerOpen: 'Открытие внутреннего люка…', don: 'Надевание скафандра…', doff: 'Снятие скафандра…' }[n] || 'Шлюз…') + ` ${pct}%`;
    } else if (st.mode === 'iva' || st.mode === 'airlock') {
      const ip = this.iva.prompt();
      if (st.holding) p = 'W/S, A/D — вдоль поручня · Space — оттолкнуться · G — отпустить';
      else if (ip) p = ip;
      else if (st.mode === 'airlock' && sec === 'crew') p = 'E — закрыть внутренний люк и начать выход';
      else if(st.mode==='airlock'&&st.nearInnerHatch)p=this.airlock?.innerHatch?.isOpen?'E — закрыть внутренний люк':'E — подготовить и открыть внутренний люк';
      else if (st.nearSuit) p = st.suited ? 'E — снять скафандр' : 'E — надеть скафандр';
      else if (st.nearInnerHatch) p = this.airlock?.innerHatch?.isOpen ? 'E — закрыть внутренний люк' : 'E — открыть внутренний люк';
      else if (st.mode === 'airlock') p = 'В скафандре: переплывите в шлюзовую камеру (к наружному люку)';
      else if (sec === 'equip') p = 'Скафандры у стен: подплывите и нажмите E';
      else if (st.nearHandrail) p = 'G — схватить поручень';
    } else if (st.holding) p = 'A/D — вдоль поручня · Space — оттолкнуться · G — отпустить';
    else if (st.canPrepareAirlock) p = 'E — подготовить шлюз к входу';
    else if (st.canEnterAirlock) p = 'E — закрыть наружный люк и начать наддув';
    else if (st.nearHandrail) p = 'G — схватить поручень';
    else if (!st.tetherAttached && !st.tetherStowed) p = 'ТРОС ОТЦЕПЛЕН — вернитесь к шлюзу (3 м) для зацепа';
    else if (st.tetherTaut) p = 'Трос натянут — R: подтянуться';
    st.prompt = p;
  }

  dispose() {
    this.suit.dispose();
  }
}
