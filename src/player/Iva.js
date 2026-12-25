import * as THREE from 'three';
import { closestOnSegment } from './Collision.js';
import { resolveEyeContact, fitTorsoDirection, fitHeadDirection } from './EyeContact.js';
import { ContactLocomotion, integrateRotatingDrift } from './ContactLocomotion.js';

/**
 * Intravehicular movement (player modes 'iva' and 'airlock'): the astronaut inside the pressurised volume.
 *
 * Station frame (core modules, nodes, airlock, tunnels, static parts of the ring hub): zero-g. WASD / Space /
 * Ctrl command translation (explicit assistance by default, contact-conditioned hand forces in contact mode),
 * soft collisions with the cabin
 * volume and equipment, handrail grabbing (G) and push-off (Space). X requests one deliberate alignment
 * to the module's "overhead"; free flight never continuously restores an upright attitude.
 *
 * Ring frame (habitat ring, spokes and the hub's rotating collar): the body moves in the ring's rotating frame
 * with the centrifugal (omega^2 r) and Coriolis (-2 omega x v) accelerations, so the deck is "down" and walking
 * spinward makes you heavier, anti-spinward lighter, climbing pushes you sideways. Walking on the deck,
 * ladders engaged deliberately with E, weak gravity in the hub.
 * Frame changes convert position, velocity and orientation exactly (v_rot = R^-1 v - omega x r).
 */

const GLIDE_ACC = 0.9, GLIDE_MAX = 1.6, GLIDE_BOOST = 2.0;
const WALK_SPEED = 1.5, RUN_SPEED = 2.8, WALK_ACC = 9.0, JUMP = 1.3;
const CLIMB_SPEED = 0.85;
const RING_FLOOR = 42, EYE_HEIGHT = 1.6;
const MOUSE = 0.0022, ROLL_RATE = 1.0;
const PUSH_OFF = 1.1;
// Anticipatory automatic posture in static rooms; no force or positional correction is added.
const POSTURE_LOOKAHEAD_S = 3, POSTURE_LOOKAHEAD_M = 1.2;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3();
const _f0 = new THREE.Vector3();
const _r0 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _wquat = new THREE.Quaternion();
const _push = new THREE.Vector3();

export class IvaController {
  constructor(player, ctx) {
    this.player = player;
    this.ctx = ctx;
    this.frame = 'station';
    this.zone = null;
    // ring-frame state (ring-local)
    this.pL = new THREE.Vector3();
    this.vL = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;          // relative to the local deck frame (spinward / up)
    this.attitudeL = new THREE.Quaternion(); // full ring-local attitude, including roll
    this._alignUp = new THREE.Vector3(0, 1, 0);
    this.grounded = false; this._groundTimer = 0;
    this.ladder = null; this.ladderS = 0; this.ladderSway = 0; this.ladderSwayV = 0;
    this.contact = false;
    this.lastPhi = 0;
    this.accel = new THREE.Vector3();      // apparent gravity (ring-local), for the HUD
    this.coriolis = 0;
    this.stepTimer = 0;
    this._ladderCooldown = 0;
    this._bodyBack = new THREE.Vector3(0, 0, 1);
    this._bodyCandidate = new THREE.Vector3();
    this._headBack = new THREE.Vector3(0, 0, 1);
    this._headCandidate = new THREE.Vector3();
    this._headPoseReady = false;
    this._bodyBackL = new THREE.Vector3();
    this._headBackL = new THREE.Vector3();
    this._ringInertialVelocity = new THREE.Vector3();
    this._angularWorld = new THREE.Vector3();
    this._postureTravel = new THREE.Vector3();
    this._intent = new THREE.Vector3();
    this._passageAxis = new THREE.Vector3();
    this._passageOffset = new THREE.Vector3();
    this._passageNearest = new THREE.Vector3();
    this.movementMode = ctx.params?.get?.('ivaphysics') === 'contact' ? 'contact' : 'assisted';
    this.support = new ContactLocomotion();
    this._shoulder = new THREE.Vector3();
    this._forceConfig = { acceleration: GLIDE_ACC, maximumSpeed: GLIDE_MAX, mass: 90 };
    this._gondolaLocal=new THREE.Vector3();this._gondolaSurfaceVelocity=new THREE.Vector3();
    this._gripRequested = false;
    this._syncMovementState();
  }

  get interior() { return this.ctx.station?.interior || null; }

  /** Body radius: unsuited 0.3 m, in the suit 0.42 m. */
  radius() { return this.player.state.suited ? 0.42 : 0.3; }

  _resetCollisionDirections() {
    this._bodyBack.set(0, 0, 1).applyQuaternion(this.player.body.quaternion);
    this._headBack.copy(this._bodyBack); this._headPoseReady = true;
  }

  /** Assistance is a declared control mode; contact mode never creates a reaction force in free space. */
  setMovementMode(mode) {
    if (mode !== 'contact' && mode !== 'assisted') throw new Error(`Unknown IVA movement mode: ${mode}`);
    this.movementMode = mode;
    this._gripRequested = false;
    this._syncMovementState();
    return this.movementMode;
  }

  _syncMovementState() {
    const st = this.player.state;
    st.ivaMovementMode = this.movementMode;
    st.ivaSupport = this.ladder ? 'ladder' : (this.grounded ? 'deck' : (st.holding ? 'rail' : (this.movementMode === 'contact' ? this.support.kind : 'none')));
    st.ivaSupportDistance = this.movementMode === 'contact' ? this.support.distance : Infinity;
    st.ivaHandForceN = this.movementMode === 'contact' && !this.ladder && !this.grounded && !st.holding ? this.support.forceN : 0;
    st.ivaHandWorkJ = this.support.totalWorkJ;
    st.ivaGripPending = this._gripRequested;
  }

  _findSupport(position, back, frame) {
    const I = this.interior;
    this._shoulder.copy(position).addScaledVector(back, .35);
    this.support.find(this._shoulder, frame === 'ring' ? I.ringRails : I.handrails,
      I.volumesFor(this.zone, frame), I.solidsFor(this.zone, frame));
  }

  // ------------------------------------------------------------------------------------------ placement
  /** Place in the station frame at world position pos looking along dir (zero-g pose). */
  placeStation(pos, dir) {
    const p = this.player;
    this.frame = 'station';
    this._gripRequested = false;
    this.ladder = null;
    this.grounded = false; this._groundTimer = 0; this.contact = false; this._ladderNear = null;
    p.state.autoLevel = false;
    const q = p.lookAlong(pos, dir);
    p.body.reset(pos, q);
    this._angularWorld.set(0,0,0);
    this._bodyBack.set(0, 0, 1).applyQuaternion(q);
    this._headBack.copy(this._bodyBack); this._headPoseReady = true;
    this.zone = this.interior?.locate(pos, null, 0.3) || null;
  }

  /** Place in the ring frame: ring-local (x, rho, phi), view yaw/pitch relative to the deck frame. */
  placeRing(x, rho, phi, yaw = 0, pitch = 0, ladder = false) {
    const I = this.interior;
    this.frame = 'ring';
    this._gripRequested = false;
    this.grounded = false; this._groundTimer = 0; this.contact = false; this._ladderNear = null;
    this.pL.set(x, rho * Math.cos(phi), rho * Math.sin(phi));
    this.vL.set(0, 0, 0);
    this._angularWorld.set(0,0,0);this.player.body.omega.set(0,0,0);
    this.yaw = yaw; this.pitch = pitch;
    this.lastPhi = phi;
    this.player.state.autoLevel = false;
    this._deckBasis();
    this._setDeckAttitude();
    this.ladder = null;
    if (I) {
      I._ringUpdate();
      this.zone = this._locateRing();
      if (ladder) this._attachNearestLadder(true);
    }
    this._writeWorld(0);
    this._resetCollisionDirections();
  }

  // ------------------------------------------------------------------------------------------ main
  update(h, inp, mdx, mdy, roll, allowMouse) {
    const I = this.interior;
    const p = this.player, st = p.state;
    if (!I || !I.ready) { p.body.integrate(h); return; }
    I._ringUpdate();
    if (!(h > 0)) this.updateSuspended();
    this._ladderCooldown = Math.max(0, this._ladderCooldown - h);
    // which compartment / frame are we in?
    if (this.frame === 'station') {
      this.zone = I.locate(p.position, this.zone, 0.6) || this.zone;
      if (I.frameFor(this.zone, p.position) === 'ring') this._toRing();
    } else {
      // The retained world pose is authoritative. The ring may have advanced while observing,
      // or several player substeps may share a single newly updated ring matrix.
      const z = I.locate(p.position, this.zone, 0.6) || this.zone;
      this.zone = z;
      if (z && I.frameFor(z, p.position) === 'station') this._toStation();
    }
    if (this.frame === 'station') this._updateZeroG(h, inp, mdx, mdy, roll, allowMouse);
    else this._updateRing(h, inp, mdx, mdy, roll, allowMouse);
    st.compartment = this.zone ? this._compartmentName() : '';
    st.frame = this.frame;
    st.onLadder = !!this.ladder;
    this._syncMovementState();
  }

  _compartmentName() {
    const z = this.zone;
    if (z.commonRange && this.frame === 'ring') {
      let phi = Math.atan2(this.pL.z, this.pL.y); if (phi < 0) phi += Math.PI * 2;
      let a = z.commonRange.a % (Math.PI * 2), b = z.commonRange.b % (Math.PI * 2);
      if (b < a) b += Math.PI * 2; if (phi < a) phi += Math.PI * 2;
      if (phi > a && phi < b) return `${z.commonName} · ${z.name.replace('Коридор кольца · ', '')}`;
    }
    return z.name;
  }

  _locateRing() {
    const I = this.interior;
    // ring-local point test against ring zones and the hub (station zone, symmetric)
    I.toWorldFromRing(this.pL, _v3);
    return I.locate(_v3, this.zone, 0.6);
  }

  // ------------------------------------------------------------------------------------------ zero-g (station frame)
  _updateZeroG(h, inp, mdx, mdy, roll, allowMouse) {
    const p = this.player, st = p.state, body = p.body, I = this.interior;
    this._readAngularMotion();if(st.holding)this._angularWorld.set(0,0,0);else this._integrateAngular(h);
    if (!this._headPoseReady) {
      this._headBack.set(0, 0, 1).applyQuaternion(body.quaternion); this._headPoseReady = true;
    }
    // Preserve the commanded attitude even beyond vertical; mouse input cancels explicit alignment.
    if ((allowMouse && (mdx || mdy)) || roll) st.autoLevel = false;
    if (allowMouse && (mdx || mdy)) {
      _q.setFromAxisAngle(_v.set(0, 1, 0), -mdx * MOUSE); body.quaternion.multiply(_q);
      _q.setFromAxisAngle(_v.set(1, 0, 0), -mdy * MOUSE); body.quaternion.multiply(_q);
    }
    if (roll) { _q.setFromAxisAngle(_v.set(0, 0, 1), -roll * ROLL_RATE * h); body.quaternion.multiply(_q); }
    else if (st.autoLevel) st.autoLevel = !this._autoLevel(this._alignUp, h);
    body.quaternion.normalize();
    this._writeAngularMotion();
    if (this.movementMode === 'contact') this._findSupport(body.position, this._bodyBack, 'station');
    // holding a handrail
    if (st.holding) {
      p._findHandrailIn(I.handrails);
      this._hold(h, inp);
    } else {
      // glide
      _v.set(inp.axis('KeyA', 'KeyD'), (inp.isDown('Space') ? 1 : 0) - (inp.isDown('ControlLeft') || inp.isDown('ControlRight') ? 1 : 0), -inp.axis('KeyS', 'KeyW'));
      const boost = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
      const vmax = boost ? GLIDE_MAX * GLIDE_BOOST : GLIDE_MAX;
      if (_v.lengthSq() > 0) {
        _v.normalize().applyQuaternion(body.quaternion);
        this._intent.copy(_v);
      } else { this._intent.set(0, 0, 0); }
      if (this.movementMode === 'contact') {
        if (this.support.kind !== 'rail') this._gripRequested = false;
        if (inp.wasPressed('KeyG')) this._gripRequested = this.support.kind === 'rail' && !this._gripRequested;
        this._forceConfig.acceleration = GLIDE_ACC * (boost ? 1.8 : 1);
        this._forceConfig.maximumSpeed = vmax; this._forceConfig.mass = st.suited ? 180 : 90;
        if (this.support.apply(body.velocity, this._intent, inp.isDown('KeyV') || this._gripRequested, h, this._forceConfig)) p._exertion = Math.min(1, p._exertion + .05 * h);
        if (this._gripRequested && body.velocity.lengthSq() < 1e-12) {
          p._grab(this.support.rail, true); this._gripRequested = false;
        }
      } else {
        if (this._intent.lengthSq() > 0) {
          const along = body.velocity.dot(this._intent);
          if (along < vmax) body.velocity.addScaledVector(this._intent, Math.min(vmax - along, GLIDE_ACC * (boost ? 1.8 : 1) * h));
          p._exertion = Math.min(1, p._exertion + 0.05 * h);
        }
        // Explicit assistance, intentionally distinct from reaction-limited hand locomotion.
        if (inp.isDown('KeyV')) body.velocity.multiplyScalar(Math.exp(-h * 5.0));
        this._assistPassage(h);
      }
      body.thrusting = false;
      p._findHandrailIn(I.handrails);
      if (this.movementMode === 'contact' && !st.holding) {
        st.nearHandrail = this.support.rail; st.handrailDistance = this.support.distance;
        if (this.support.rail) p.handrailPoint?.copy(this.support.point);
      } else if (this.movementMode === 'assisted' && inp.wasPressed('KeyG') && st.nearHandrail) p._grab(st.nearHandrail);
      // Space commands up. A deliberate handrail release owns its separate push-off impulse.
      body.position.addScaledVector(body.velocity, h);
    }
    // Resolve real movement contacts; automatic posture cannot create a new penetration.
    const vols = I.volumesFor(this.zone, 'station');
    const solids = I.solidsFor(this.zone, 'station');
    _v.set(0, 0, 1).applyQuaternion(body.quaternion);
    const headAngle = Math.acos(THREE.MathUtils.clamp(this._headBack.dot(_v), -1, 1));
    if (headAngle > 1e-6 && h > 0) {
      _q2.setFromUnitVectors(this._headBack, _v);
      _q.identity().slerp(_q2, Math.min(1, 3 * h / headAngle));
      this._headCandidate.copy(this._headBack).applyQuaternion(_q).normalize();
      fitHeadDirection(body.position, this._headBack, this._headCandidate, st.suited, vols, solids, this._headBack);
    }
    // Eyes may look sideways while the compliant torso aligns its axis with travel.
    // Keep that axis at rest, avoiding body kicks when the head turns near a window.
    if (body.velocity.lengthSq() > .0025 || (!st.holding && this._intent.lengthSq() > .1)) {
      // A stalled doorway contact must not freeze the torso across the opening.
      _v.copy(body.velocity.lengthSq() > .0025 ? body.velocity : this._intent).normalize().negate();
      // Backward translation is not a request to somersault. Choose the nearer
      // end of the travel axis, retaining feet-first retreat and doorway clearance.
      if (_v.dot(this._bodyBack) < 0) _v.negate();
      const angle = Math.acos(THREE.MathUtils.clamp(this._bodyBack.dot(_v), -1, 1));
      if (angle > 1e-6 && h > 0) {
        _v2.crossVectors(this._bodyBack, _v);
        if (_v2.lengthSq() < 1e-8) {
          _v2.crossVectors(this._bodyBack, _up.set(0, 1, 0));
          if (_v2.lengthSq() < 1e-8) _v2.crossVectors(this._bodyBack, _up.set(1, 0, 0));
        }
        _q2.setFromAxisAngle(_v2.normalize(), Math.min(angle, 3 * h));
        this._bodyCandidate.copy(this._bodyBack).applyQuaternion(_q2).normalize();
        const speed = body.velocity.length();
        this._postureTravel.copy(body.velocity).multiplyScalar(speed > 1e-9 ? Math.min(POSTURE_LOOKAHEAD_S, POSTURE_LOOKAHEAD_M / speed) : 0);
        // A moving gondola requires a future moving-frame query; retain its current-pose fit here.
        fitTorsoDirection(body.position, this._bodyBack, this._bodyCandidate, st.suited, vols, solids, this._bodyBack, this.zone?.frame === 'gondola' ? null : this._postureTravel);
      }
    }
    // A rotating cabin wall exchanges momentum at its actual omega cross r surface speed.
    // Free crew retain station-frame inertia; only contact/handholds carry them with the cabin.
    const gondola=this.zone?.id==='observatory-gondola'?this.ctx.observatory?.gondola:null;
    if(gondola){gondola.pointToLocal(body.position,this._gondolaLocal);gondola.pointVelocity(this._gondolaLocal,this._gondolaSurfaceVelocity);body.velocity.sub(this._gondolaSurfaceVelocity);}
    const pushed = resolveEyeContact(body.position, body.velocity, body.quaternion, st.suited, vols, solids, null, null, this._bodyBack, this._headBack);
    if(gondola)body.velocity.add(this._gondolaSurfaceVelocity);
    this.contact = pushed > 0;
    if (this.contact && body.velocity.lengthSq() > 0.36 && !this._bumped) { this.ctx.audio?.play?.('impact', { strength: Math.min(0.4, body.velocity.length() * 0.2) }); this._bumped = true; }
    if (!this.contact) this._bumped = false;
    p.state.gravity = 0;
    this.accel.set(0, 0, 0);
  }

  /** A deliberate, cancellable alignment; its target cannot change when crossing a doorway. */
  requestAlignment() {
    const st = this.player.state;
    if (st.autoLevel) { st.autoLevel = false; return; }
    if (this.frame === 'ring') { this._deckBasis(); this._alignUp.copy(_up); }
    else if (this.zone) this._alignUp.copy(this.zone.up);
    else return;
    st.autoLevel = true;
  }

  /** Roll about the view axis without changing sight direction; true means the request is complete. */
  _autoLevel(up, h, q = this.player.body.quaternion) {
    _fwd.set(0, 0, -1).applyQuaternion(q);
    _camUp.set(0, 1, 0).applyQuaternion(q);
    // desired up: zone up projected onto the plane perpendicular to the view
    _v.copy(up).addScaledVector(_fwd, -up.dot(_fwd));
    // Looking near vertical has no defined upright roll. End the request instead of restarting
    // it on the opposite side of the pole and unexpectedly rolling the user through 180 degrees.
    if (_v.lengthSq() < 0.05) return true;
    _v.normalize();
    const ang = Math.atan2(_v2.crossVectors(_camUp, _v).dot(_fwd), _camUp.dot(_v));
    const step = THREE.MathUtils.clamp(ang, -0.7 * h, 0.7 * h);
    _q.setFromAxisAngle(_v3.set(0, 0, 1), -step);
    q.multiply(_q);
    return Math.abs(ang) <= 0.7 * h + 1e-5;
  }

  _assistPassage(h) {
    if (this._intent.lengthSq() < .1) return;
    const body = this.player.body, axis = this._passageAxis, offset = this._passageOffset;
    // Assist only an intended transit through an open, narrow passage; looking at a window is not transit.
    for (const v of this.interior.volumesFor(this.zone, 'station')) {
      if (v.type !== 'cyl' || !v.passage || (v.gate && !v.gate.isOpen)) continue;
      axis.subVectors(v.b, v.a).normalize();
      const along = this._intent.dot(axis);
      if (Math.abs(along) < .55) continue;
      closestOnSegment(v.a, v.b, body.position, this._passageNearest);
      offset.subVectors(this._passageNearest, body.position);
      if (offset.lengthSq() > (v.r + .25) ** 2) continue;
      offset.addScaledVector(axis, -offset.dot(axis));
      const distance = offset.length();
      if (distance > .015) {
        offset.multiplyScalar(1 / distance);
        const desired = Math.min(.45, distance * 2.5), current = body.velocity.dot(offset);
        body.velocity.addScaledVector(offset, THREE.MathUtils.clamp(desired - current, -.9 * h, .9 * h));
      }
      break;
    }
  }

  _hold(h, inp) {
    const p = this.player, st = p.state, rail = st.holding, body = p.body;
    const along = inp.axis('KeyA', 'KeyD') + inp.axis('KeyS', 'KeyW');
    const len = rail.a.distanceTo(rail.b);
    if (along !== 0 && len > 1e-4) {
      _v.subVectors(rail.b, rail.a).multiplyScalar(1 / len);
      _v2.set(1, 0, 0).applyQuaternion(body.quaternion);
      const sign = _v.dot(_v2) >= 0 ? 1 : -1;
      p.holdT = THREE.MathUtils.clamp(p.holdT + (along * sign * 0.8 * h) / len, 0, 1);
    }
    p.handrailPoint.copy(rail.a).lerp(rail.b, p.holdT);
    body.position.copy(p.handrailPoint).add(p.holdOffset);
    body.velocity.set(0, 0, 0);
    if (inp.wasPressed('Space')) { _v.set(0, 0, -1).applyQuaternion(body.quaternion); p._release(_v, PUSH_OFF); }
    else if (inp.wasPressed('KeyG')) p._release();
  }

  // ------------------------------------------------------------------------------------------ ring frame
  /** Local deck basis at the current position: up (toward the axis), f0 (spinward), r0 (right when facing f0). */
  _deckBasis() {
    const y = this.pL.y, z = this.pL.z, rho = Math.hypot(y, z);
    let phi = this.lastPhi;
    if (rho > 0.4) { phi = Math.atan2(z, y); this.lastPhi = phi; }
    const c = Math.cos(phi), s = Math.sin(phi);
    _up.set(0, -c, -s);
    _f0.set(0, -s, c);
    _r0.set(1, 0, 0);
    return rho;
  }

  _setDeckAttitude() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    _fwd.copy(_f0).multiplyScalar(cy * cp).addScaledVector(_r0, sy * cp).addScaledVector(_up, sp);
    _right.copy(_r0).multiplyScalar(cy).addScaledVector(_f0, -sy);
    _camUp.crossVectors(_right, _fwd);
    _m.makeBasis(_right, _camUp, _v.copy(_fwd).negate());
    this.attitudeL.setFromRotationMatrix(_m);
  }

  _viewBasis() {
    _fwd.set(0, 0, -1).applyQuaternion(this.attitudeL);
    _right.set(1, 0, 0).applyQuaternion(this.attitudeL);
    _camUp.set(0, 1, 0).applyQuaternion(this.attitudeL);
  }

  _updateRing(h, inp, mdx, mdy, roll, allowMouse) {
    const p = this.player, st = p.state, I = this.interior;
    if (!this._headPoseReady) this._resetCollisionDirections();
    const frozenSupport = !(h > 0) && (this.ladder || (this.grounded && I.omega ** 2 * Math.hypot(this.pL.y, this.pL.z) >= 1.2));
    if (!frozenSupport) this._readRingMotion();
    const w = I.omega;
    const rho = this._deckBasis();
    // apparent gravity at this radius (centrifugal), for the HUD and the physics
    const g = w * w * rho;
    const freePose = !this.ladder && g < 1.2;
    const supported = !!this.ladder || (this.grounded && g >= 1.2);
    const jumpRequested=h>0&&this.grounded&&!this.ladder&&g>=1.2&&inp.wasPressed('Space');
    const releasingLadder=!!this.ladder&&(inp.wasPressed('KeyG')||inp.wasPressed('Space')&&rho<8);
    const attitudeSupported=supported&&!jumpRequested&&!releasingLadder;
    this._readAngularMotion();
    if(supported)this._supportAngularMotion();
    if (!attitudeSupported) {
      this._integrateAngular(h);
      // Integrate retained physical spin, then re-express the world attitude in the
      // current ring matrix. The coordinate transform adds no extra torque/rotation.
      this.ctx.station.ring.group.getWorldQuaternion(_wquat);
      this.attitudeL.copy(_wquat).invert().multiply(p.body.quaternion);
    }
    this._viewBasis();
    if ((allowMouse && (mdx || mdy)) || roll) st.autoLevel = false;
    if (allowMouse && (mdx || mdy)) {
      if (attitudeSupported) {
        // Walking yaw follows the deck; neck pitch retains the previous comfortable limit.
        this.pitch = Math.asin(THREE.MathUtils.clamp(_fwd.dot(_up), -1, 1));
        const nextPitch = THREE.MathUtils.clamp(this.pitch - mdy * MOUSE, -1.5, 1.5);
        const upright = _camUp.dot(_up) < 0 ? -1 : 1;
        this.attitudeL.premultiply(_q.setFromAxisAngle(_up, -mdx * MOUSE));
        this.attitudeL.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), (nextPitch - this.pitch) * upright));
      } else {
        this.attitudeL.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), -mdx * MOUSE));
        this.attitudeL.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -mdy * MOUSE));
      }
    }
    if (roll) this.attitudeL.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), -roll * ROLL_RATE * h));
    else if (st.autoLevel) st.autoLevel = !this._autoLevel(this._alignUp, h, this.attitudeL);
    else if (attitudeSupported) this._autoLevel(_up, h, this.attitudeL);
    this.attitudeL.normalize();
    this._viewBasis();
    st.gravity = g / 9.81;
    if (this.ladder) this._updateLadder(h, inp, w);
    else {
      // fictitious accelerations (rotating frame): centrifugal + Coriolis
      const ax = 0, ay = w * w * this.pL.y + 2 * w * this.vL.z, az = w * w * this.pL.z - 2 * w * this.vL.y;
      this.accel.set(ax, ay, az);
      this.coriolis = 2 * w * Math.hypot(this.vL.y, this.vL.z) * Math.abs(_f0.dot(_v.copy(this.vL).normalize()) || 0);
      const boost = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
      const mx = inp.axis('KeyA', 'KeyD'), mz = inp.axis('KeyS', 'KeyW');
      const lowG = g < 1.2;
      if (this.grounded && !lowG) {
        // walk: horizontal velocity tracks the input in the deck plane
        _v.copy(_fwd).addScaledVector(_up, -_fwd.dot(_up)).normalize();
        _v2.crossVectors(_v, _up);
        _v.multiplyScalar(mz).addScaledVector(_v2, mx);
        if (_v.lengthSq() > 1) _v.normalize();
        _v.multiplyScalar(boost ? RUN_SPEED : WALK_SPEED);
        const vUp = this.vL.dot(_up);
        _v2.copy(this.vL).addScaledVector(_up, -vUp);              // current horizontal velocity
        _v3.subVectors(_v, _v2);
        const dv = _v3.length(), maxDv = WALK_ACC * h;
        if (dv > maxDv) _v3.multiplyScalar(maxDv / dv);
        this.vL.add(_v3);
        if (jumpRequested) { this.vL.addScaledVector(_up, JUMP); this.grounded = false; this._groundTimer = 0.2; }
        // footsteps
        if (_v2.length() > 0.4) { this.stepTimer -= h * _v2.length() / 1.4; if (this.stepTimer <= 0) { this.stepTimer = 0.5; this.ctx.audio?.play?.('step'); } }
      } else {
        // Airborne / weak gravity: the contact mode requires an actual reachable reaction surface.
        _v.set(mx, (inp.isDown('Space') ? 1 : 0) - (inp.isDown('ControlLeft') || inp.isDown('ControlRight') ? 1 : 0), -mz);
        this._intent.set(0, 0, 0);
        if (_v.lengthSq() > 0) {
          _v2.copy(_right).multiplyScalar(_v.x).addScaledVector(_camUp, _v.y).addScaledVector(_fwd, -_v.z).normalize();
          this._intent.copy(_v2);
        }
        if (this.movementMode === 'contact') {
          if (lowG) {
            this.ctx.station.ring.group.getWorldQuaternion(_wquat); _q2.copy(_wquat).invert();
            _v.copy(this._bodyBack).applyQuaternion(_q2);
          } else _v.set(0, 0, 1).applyQuaternion(this.attitudeL);
          this._findSupport(this.pL, _v, 'ring');
          this._forceConfig.acceleration = lowG ? GLIDE_ACC : .35;
          this._forceConfig.maximumSpeed = boost ? GLIDE_MAX * GLIDE_BOOST : GLIDE_MAX;
          this._forceConfig.mass = st.suited ? 180 : 90;
          this.support.apply(this.vL, this._intent, inp.isDown('KeyV'), h, this._forceConfig);
        } else if(lowG) {
          // Assisted microgravity glide is not a mid-air jump motor. In spin gravity,
          // a free astronaut needs a real reaction surface (contact mode) to change momentum.
          this.vL.addScaledVector(this._intent, (lowG ? GLIDE_ACC : .35) * h);
          if (inp.isDown('KeyV')) {
            // Assistance brakes unsupported WORLD motion, as in the stationary rooms. Damping
            // vL toward zero instead spins an already stationary body up to the ring's speed.
            const decay = Math.exp(-h * 5.0);
            this.vL.set(this.vL.x * decay,
              (this.vL.y - w * this.pL.z) * decay + w * this.pL.z,
              (this.vL.z + w * this.pL.y) * decay - w * this.pL.y);
          }
        }
      }
      // Motion was just expressed in the CURRENT ring matrix. Advance physical time without
      // applying another frame turn: that would invent motion on entry or within substeps.
      integrateRotatingDrift(this.pL, this.vL, w, h, 0);
      // collisions in the ring frame (containment + equipment)
      const vols = I.volumesFor(this.zone, 'ring');
      const solids = I.solidsFor(this.zone, 'ring');
      let pushed;
      if (lowG) {
        this._fitRingFreeDirections(h, vols, solids);
        pushed = resolveEyeContact(this.pL, this.vL, this.attitudeL, st.suited, vols, solids, null, _push, this._bodyBackL, this._headBackL);
      } else {
        _m.makeBasis(_right, _camUp, _v.copy(_fwd).negate());
        _q2.setFromRotationMatrix(_m);
        pushed = resolveEyeContact(this.pL, this.vL, _q2, st.suited, vols, solids, _up, _push);
      }
      let ground = pushed > 0 && _push.dot(_up) > 0.6;
      // pL is the eye, not the feet. Using only the eye sphere made the player 30 cm tall,
      // which also put the collision sphere into bunks and furniture while entering cabins.
      if (/^(pod|cor)/.test(this.zone?.id || '')) {
        const eyeRho = Math.hypot(this.pL.y, this.pL.z), limit = RING_FLOOR - EYE_HEIGHT;
        if (eyeRho > limit) {
          _n.set(0, this.pL.y / eyeRho, this.pL.z / eyeRho);
          this.pL.addScaledVector(_n, limit - eyeRho);
          const vn = this.vL.dot(_n);
          if (vn > 0) this.vL.addScaledVector(_n, -vn);
          ground = true;
        }
      }
      this._groundTimer -= h;
      if (ground) { this.grounded = true; this._groundTimer = 0.12; }
      else if (this._groundTimer <= 0) this.grounded = false;
      if (this.grounded && !lowG && !(mx || mz)) {
        // standing still: deck friction
        const vUp = this.vL.dot(_up);
        this.vL.multiplyScalar(Math.exp(-h * 10)).addScaledVector(_up, vUp * (1 - Math.exp(-h * 10)));
      }
      // Passing a ladder is not a grip: an unsolicited capture also transfers ring rotation.
      this._ladderNear = this._nearestLadder(1.0);
      if (this._ladderNear && !this._ladderCooldown && inp.wasPressed('KeyE')) this._attachNearestLadder(false);
    }
    this._writeWorld(h);
    if (!freePose) this._resetCollisionDirections();
  }

  /** World-space proxy directions survive rotating coordinates and a station-frame handoff.
   * Fit only through available space; a look command never translates the eye. */
  _fitRingFreeDirections(h, volumes, solids) {
    const suited = this.player.state.suited, w = this.interior.omega;
    this.ctx.station.ring.group.getWorldQuaternion(_wquat); _q.copy(_wquat).invert();
    this._headBackL.copy(this._headBack).applyQuaternion(_q);
    this._bodyBackL.copy(this._bodyBack).applyQuaternion(_q);
    _v.set(0, 0, 1).applyQuaternion(this.attitudeL);
    const headAngle = Math.acos(THREE.MathUtils.clamp(this._headBackL.dot(_v), -1, 1));
    if (headAngle > 1e-6 && h > 0) {
      _q2.setFromUnitVectors(this._headBackL, _v); _q.identity().slerp(_q2, Math.min(1, 3 * h / headAngle));
      this._headCandidate.copy(this._headBackL).applyQuaternion(_q).normalize();
      fitHeadDirection(this.pL, this._headBackL, this._headCandidate, suited, volumes, solids, this._headBackL);
    }
    // Relative ring velocity includes the rotating wall's motion; it must not steer a stationary body.
    this._ringInertialVelocity.set(this.vL.x, this.vL.y - w * this.pL.z, this.vL.z + w * this.pL.y);
    if (this._ringInertialVelocity.lengthSq() > .0025 || this._intent.lengthSq() > .1) {
      _v.copy(this._ringInertialVelocity.lengthSq() > .0025 ? this._ringInertialVelocity : this._intent).normalize().negate();
      if (_v.dot(this._bodyBackL) < 0) _v.negate();
      const angle = Math.acos(THREE.MathUtils.clamp(this._bodyBackL.dot(_v), -1, 1));
      if (angle > 1e-6 && h > 0) {
        _v2.crossVectors(this._bodyBackL, _v);
        if (_v2.lengthSq() < 1e-8) {
          _v2.crossVectors(this._bodyBackL, _v3.set(0, 1, 0));
          if (_v2.lengthSq() < 1e-8) _v2.crossVectors(this._bodyBackL, _v3.set(1, 0, 0));
        }
        _q2.setFromAxisAngle(_v2.normalize(), Math.min(angle, 3 * h)); this._bodyCandidate.copy(this._bodyBackL).applyQuaternion(_q2).normalize();
        // The static-room linear lookahead is not a future query of rotating geometry.
        fitTorsoDirection(this.pL, this._bodyBackL, this._bodyCandidate, suited, volumes, solids, this._bodyBackL);
      }
    }
    this._headBack.copy(this._headBackL).applyQuaternion(_wquat);
    this._bodyBack.copy(this._bodyBackL).applyQuaternion(_wquat);
  }

  _nearestLadder(maxDist) {
    const I = this.interior;
    let best = null, bd = maxDist;
    for (const l of I.ladders) {
      const t = closestOnSegment(l.a, l.b, this.pL, _v);
      const d = _v.distanceTo(this.pL);
      if (d < bd) { bd = d; best = { ladder: l, t }; }
    }
    return best;
  }

  _attachNearestLadder(force) {
    const n = this._nearestLadder(force ? 3 : 1.4);
    if (!n) return;
    this.ladder = n.ladder;
    this.ladderS = n.t * n.ladder.a.distanceTo(n.ladder.b);
    this.ladderSway = 0; this.ladderSwayV = 0;
    this.vL.set(0, 0, 0);
    this.grounded = false;
    this.ctx.audio?.play?.('grab');
  }

  _updateLadder(h, inp, w) {
    const l = this.ladder, L = l.a.distanceTo(l.b);
    // climb direction: W moves toward where you look along the ladder (up unless looking down)
    const lookDown = _fwd.dot(l.up) < -0.35;
    const along = inp.axis('KeyS', 'KeyW') * (lookDown ? -1 : 1);       // +1 = up (toward the hub)
    const speed = (inp.isDown('ShiftLeft') || inp.isDown('ShiftRight') ? 1.6 : 1) * CLIMB_SPEED;
    const vr = -along * speed;                                           // along the ladder a -> b (outward)
    const prevS = this.ladderS;
    this.ladderS = THREE.MathUtils.clamp(this.ladderS + vr * h, 0, L);
    const ds = this.ladderS - prevS;
    // Coriolis: radial motion v_r gives 2 omega v_r sideways (anti-spinward going down); the grip is a spring
    const vRad = h > 0 ? ds / h : 0;
    const aSide = -2 * w * vRad;                                         // along the spinward side vector
    this.coriolis = Math.abs(aSide);
    this.ladderSwayV += (aSide - 30 * this.ladderSway - 9 * this.ladderSwayV) * h;
    this.ladderSway += this.ladderSwayV * h;
    _v.copy(l.a).lerp(l.b, this.ladderS / L);
    this.pL.copy(_v).addScaledVector(l.side, 0.42 + this.ladderSway);
    this.vL.copy(l.b).sub(l.a).multiplyScalar(vRad / L);
    const rho = Math.hypot(this.pL.y, this.pL.z);
    this.accel.set(0, w * w * this.pL.y, w * w * this.pL.z);
    if (ds !== 0) { this.stepTimer -= Math.abs(ds) / 0.33; if (this.stepTimer <= 0) { this.stepTimer = 1; this.ctx.audio?.play?.('rung'); } }
    // leave the ladder: at the bottom (deck) going down, at the top (hub) going up, or G / Space
    const atBottom = this.ladderS >= L - 0.02 && along < 0;
    const atTop = this.ladderS <= 0.02 && along > 0;
    if (atBottom) { this.ladder = null; this._ladderCooldown = 1.2; this.pL.addScaledVector(l.side, 0.35).addScaledVector(l.up, -0.2); this.vL.set(0, 0, 0); this.grounded = false; }
    else if (atTop) {
      // Transfer through the ladder mouth before releasing: otherwise auto-grab reattaches next step.
      this.ladder = null; this._ladderCooldown = 1.5;
      this.pL.addScaledVector(l.up, 0.8);
      this.vL.copy(l.up).multiplyScalar(0.4);
    } else if (inp.wasPressed('KeyG') || (inp.wasPressed('Space') && rho < 8)) {
      this.ladder = null; this._ladderCooldown = 1.5; this.vL.addScaledVector(l.up, 0.4);
    }
  }

  /** Write the world pose (position, quaternion, velocity) from the ring-local state. */
  _writeWorld() {
    const I = this.interior, p = this.player, body = p.body;
    this._deckBasis(); this._viewBasis();
    I.toWorldFromRing(this.pL, body.position);
    // Full ring-local quaternion preserves roll and exact frame-transition continuity.
    this.ctx.station.ring.group.getWorldQuaternion(_wquat);
    body.quaternion.copy(_wquat).multiply(this.attitudeL);
    // inertial velocity: R (v + omega x r)
    const w = I.omega;
    _v.set(this.vL.x, this.vL.y - w * this.pL.z, this.vL.z + w * this.pL.y).applyQuaternion(_wquat);
    body.velocity.copy(_v);
    if(this.ladder||this.grounded&&I.omega**2*Math.hypot(this.pL.y,this.pL.z)>=1.2)this._supportAngularMotion();
    this._writeAngularMotion();
  }

  // IVA uses the existing body's local angular-rate storage. Free drift retains
  // the known support spin in station coordinates; detailed articulated inertia is separate.
  _readAngularMotion(){this._angularWorld.copy(this.player.body.omega).applyQuaternion(this.player.body.quaternion);}
  _supportAngularMotion(){this.ctx.station.ring.group.getWorldQuaternion(_wquat);this._angularWorld.set(this.interior.omega,0,0).applyQuaternion(_wquat);}
  _integrateAngular(h){const rate=this._angularWorld.length();if(h>0&&rate>1e-12){_q.setFromAxisAngle(_v.copy(this._angularWorld).multiplyScalar(1/rate),rate*h);this.player.body.quaternion.premultiply(_q).normalize();}}
  _writeAngularMotion(){_q.copy(this.player.body.quaternion).invert();this.player.body.omega.copy(this._angularWorld).applyQuaternion(_q);}

  // ------------------------------------------------------------------------------------------ frame changes
  _readRingMotion() {
    const I = this.interior, body = this.player.body, w = I.omega;
    I.toRing(body.position, this.pL);
    this.ctx.station.ring.group.getWorldQuaternion(_wquat);
    _q2.copy(_wquat).invert();
    _v.copy(body.velocity).applyQuaternion(_q2);
    this.vL.set(_v.x, _v.y + w * this.pL.z, _v.z - w * this.pL.y);
  }

  /** Observer mode freezes free flight, but real ladder/deck support still carries its occupant. */
  updateSuspended() {
    if (this.frame !== 'ring' || !this.interior?.ready) return;
    const g = this.interior.omega ** 2 * Math.hypot(this.pL.y, this.pL.z);
    if (!this.ladder && !(this.grounded && g >= 1.2)) return;
    this.interior._ringUpdate();
    this._writeWorld();
    this._resetCollisionDirections();
  }

  _toRing() {
    const body = this.player.body;
    this.frame = 'ring';
    this._readRingMotion();
    this.attitudeL.copy(_q2).multiply(body.quaternion);
    this.player.state.autoLevel = false;
    // Retain yaw/pitch as descriptive deck-relative values; they do not reconstruct the attitude.
    this._deckBasis();
    _v.set(0, 0, -1).applyQuaternion(body.quaternion).applyQuaternion(_q2);
    this.pitch = Math.asin(THREE.MathUtils.clamp(_v.dot(_up), -1, 1));
    this.yaw = Math.atan2(_v.dot(_r0), _v.dot(_f0));
    this.grounded = false;
    this.ladder = null;
  }

  _toStation() {
    // Position, velocity and attitude already describe the retained world body. Rewriting stale
    // local coordinates through a newer ring matrix adds an uncommanded displacement at the seam.
    this.frame = 'station';
    this.ladder = null;
    this.player.state.autoLevel = false;
    // A fitted head may differ from the gaze at a wall; changing frames is not a new body pose.
    if (!this._headPoseReady) this._resetCollisionDirections();
  }

  /** Prompt hint for the HUD (IVA-specific parts). */
  prompt() {
    if (this._gripRequested) return 'Хват поручня · рука гасит скорость перед фиксацией · G — отменить';
    if (this.ladder) return 'W/S — вверх / вниз по лестнице · G — отпустить';
    if (this.frame === 'ring' && this._ladderNear) return 'E — встать на лестницу';
    if (this.movementMode === 'contact') return this.support.available
      ? (this.support.kind === 'rail' ? 'Контактная физика · поручень в пределах руки · WASD / V — усилие' : 'Контактная физика · от стены можно только оттолкнуться')
      : 'Контактная физика · свободный дрейф · найдите поручень или стену';
    return '';
  }
}
