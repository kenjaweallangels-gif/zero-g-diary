import * as THREE from 'three';
import { RigidBodyResponse } from './RigidBodyResponse.js';

/**
 * Zero-g rigid body of the astronaut + SAFER propulsion model.
 *  - translation: momentum conserved, thrusters give 0.25 m/s^2 (x3 with boost)
 *  - rotation: angular velocity kept in the BODY frame (rad/s); two control laws:
 *      'aah'  (automatic attitude hold): mouse rate is tracked with a first-order lag and
 *             angular velocity is damped to zero when the mouse rests
 *      'free' mouse deltas are pure impulses, no damping
 *  - kill burn (V): decelerates both velocity and angular velocity
 *  - tether: stiff spring beyond the reel length
 * Propellant is 0..1. The authored extended supply lasts 1800 s of normal thrust.
 */

export const BODY_RADIUS = 0.45;
export const BODY_MASS = 180;
export const THRUST_ACC = 0.25;
export const BOOST_FACTOR = 3;
// User-requested 20x gameplay reserve. Tank packaging/mass are not a real SAFER specification.
export const PROP_CAPACITY_MULTIPLIER = 20;
export const PROP_RATE = 1 / (90 * PROP_CAPACITY_MULTIPLIER); // full-tank fraction/s at normal thrust
export const ROT_PROP_RATE = PROP_RATE * 0.12;
export const KILL_LIN_DECEL = 0.5;        // m/s^2
export const KILL_ANG_DECEL = 1.6;        // rad/s^2
export const TETHER_K = 400;              // N/m
export const TETHER_DAMP = 140;           // N s/m
export const MOUSE_SENS_AAH = 0.0022;     // rad per pixel (integrated)
export const MOUSE_SENS_FREE = 0.0009;    // rad/s per pixel (impulse)
export const ROLL_RATE_AAH = 0.6;         // rad/s commanded by Q/E
export const ROLL_ACC_FREE = 0.9;         // rad/s^2 from Q/E

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const PUFF_COLOR = new THREE.Color(0xcfe3ff);

/** Local positions of the four SAFER nozzle towers (camera/body frame, meters). Backpack is behind the head (+Z). */
export const NOZZLES = [
  new THREE.Vector3(-0.30, -0.42, 0.44), new THREE.Vector3(0.30, -0.42, 0.44),
  new THREE.Vector3(-0.30, 0.06, 0.44), new THREE.Vector3(0.30, 0.06, 0.44),
];

export class EvaPhysics {
  constructor() {
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.omega = new THREE.Vector3();        // body-frame angular velocity (rad/s)
    this.propellant = 1;
    this.rotationMode = 'aah';
    // per-frame telemetry read by the Player (filled by step functions)
    this.thrustLocal = new THREE.Vector3();  // commanded unit-ish thrust direction in body frame
    this.thrusting = false;
    this.rotThrust = 0;                      // 0..1 magnitude of rotational thruster activity this frame
    this.boost = false;
    this.killing = false;
    this.tetherTaut = false;
    this.tetherForce = 0;
    this.tetherImpulseNs = 0; this.tetherWorkJ = 0; this.tetherConstraintWorkJ = 0;
    this._puffTimer = 0;
    this._omegaTarget = new THREE.Vector3();
    this.rigid = new RigidBodyResponse(BODY_MASS);
    this._attachPoint = new THREE.Vector3();
    this._attachVelocity = new THREE.Vector3();
    this._tetherImpulse = new THREE.Vector3();
  }

  reset(position, quaternion) {
    this.position.copy(position);
    this.quaternion.copy(quaternion);
    this.velocity.set(0, 0, 0);
    this.omega.set(0, 0, 0);
    this.thrusting = false; this.killing = false; this.rotThrust = 0; this.tetherTaut = false;
  }

  /**
   * Translation thrusters. `local` = desired direction in body frame (components -1..1), may be zero.
   * Returns true if thrust was applied.
   */
  thrust(local, boost, dt, particles) {
    this.thrustLocal.copy(local);
    this.boost = boost;
    this.thrusting = false;
    if (dt<=0||local.lengthSq() < 1e-6 || this.propellant <= 0) return false;
    const acc = THRUST_ACC * (boost ? BOOST_FACTOR : 1);
    _v.copy(local).normalize();
    const fuel=PROP_RATE*(boost?BOOST_FACTOR:1)*dt,fraction=Math.min(1,this.propellant/fuel);
    this.propellant = Math.max(0, this.propellant-fuel*fraction);
    _v2.copy(_v).applyQuaternion(this.quaternion);
    this.velocity.addScaledVector(_v2, acc * dt * fraction);
    this.thrusting = true;
    this.emitPuffs(_v, boost ? 1.6 : 1.0, dt, particles);
    return true;
  }

  /** RCS puffs from the nozzles that face away from `localDir` (unit, body frame), exhaust opposite to thrust. */
  emitPuffs(localDir, strength, dt, particles) {
    if (!particles) return;
    this._puffTimer -= dt;
    if (this._puffTimer > 0) return;
    this._puffTimer = 0.045;
    for (let i = 0; i < NOZZLES.length; i++) {
      // nozzle emission point: tower offset against the thrust direction
      _v2.copy(NOZZLES[i]).addScaledVector(localDir, -0.14).applyQuaternion(this.quaternion).add(this.position);
      _axis.copy(localDir).multiplyScalar(-1).applyQuaternion(this.quaternion);
      particles.emitCone({
        position: _v2, direction: _axis, speed: 9 * strength, spread: 0.22, count: 2, life: 0.35,
        size0: 0.03, size1: 0.28 * strength, color: PUFF_COLOR, alpha: 0.55, baseVelocity: this.velocity, speedJitter: 0.3,
      });
    }
  }

  /**
   * Attitude control. mouseDx/mouseDy in pixels this frame, roll = -1..1 from Q/E.
   * Mouse look: yaw about body Y, pitch about body X, roll about body Z.
   */
  rotate(mouseDx, mouseDy, roll, dt, allowMouse) {
    const om = this.omega;
    this.rotThrust = 0;
    if (dt <= 0 || this.propellant <= 0) return;
    if (this.rotationMode === 'aah') {
      // target rate from the mouse (first-order lag; integral of the output equals the mouse travel)
      const tgt = this._omegaTarget;
      if (allowMouse) tgt.set(-mouseDy * MOUSE_SENS_AAH / dt, -mouseDx * MOUSE_SENS_AAH / dt, -roll * ROLL_RATE_AAH);
      else tgt.set(0, 0, -roll * ROLL_RATE_AAH);
      const k = 1 - Math.exp(-dt / 0.045);
      _v.copy(tgt).sub(om);
      const change = _v.length();
      const fuel = ROT_PROP_RATE * change * k / ROLL_ACC_FREE;
      const fraction = fuel > 0 ? Math.min(1, this.propellant / fuel) : 1;
      om.addScaledVector(_v, k * fraction);
      // Every AAH correction, including fine damping, has an explicit reactive cost.
      this.rotThrust = Math.min(1, change * fraction * 0.8);
      this.propellant = Math.max(0, this.propellant - fuel * fraction);
    } else {
      _v.set(allowMouse ? -mouseDy * MOUSE_SENS_FREE : 0, allowMouse ? -mouseDx * MOUSE_SENS_FREE : 0, -roll * ROLL_ACC_FREE * dt);
      const change = _v.length(), fuel = ROT_PROP_RATE * change / ROLL_ACC_FREE;
      const fraction = fuel > 0 ? Math.min(1, this.propellant / fuel) : 1;
      om.addScaledVector(_v, fraction);
      this.propellant = Math.max(0, this.propellant - fuel * fraction);
      this.rotThrust = Math.min(1, change * fraction / Math.max(ROLL_ACC_FREE * dt, 1e-12));
    }
    // A free body keeps its angular momentum at any rate; no hidden spin clamp.
  }

  /** Kill-rotation-and-translation burn. Returns true while still burning. */
  kill(dt, particles) {
    this.killing = false;
    if (dt<=0||this.propellant <= 0) return false;
    const v = this.velocity.length(), w = this.omega.length();
    if (v < 0.01 && w < 0.01) { this.velocity.set(0, 0, 0); this.omega.set(0, 0, 0); return false; }
    this.killing = true;
    const linearTime=Math.min(dt,v/KILL_LIN_DECEL),angularTime=Math.min(dt,w/KILL_ANG_DECEL);
    const fuel=PROP_RATE*2*linearTime+ROT_PROP_RATE*3*angularTime,fraction=fuel>0?Math.min(1,this.propellant/fuel):0;
    if (v > 0) {
      const dv = Math.min(v, KILL_LIN_DECEL * dt)*fraction;
      // puff opposite to the decel direction (exhaust points along the velocity)
      _v.copy(this.velocity).multiplyScalar(-1 / v);              // world decel dir
      this.velocity.addScaledVector(_v, dv);
      _v2.copy(_v).applyQuaternion(_q.copy(this.quaternion).invert());
      this.thrustLocal.copy(_v2);
      this.emitPuffs(_v2, 1.4, dt, particles);
      this.thrusting = true;
    }
    if (w > 0) {
      const dw = Math.min(w, KILL_ANG_DECEL * dt)*fraction;
      this.omega.addScaledVector(_v.copy(this.omega).multiplyScalar(-1 / w), dw);
      this.rotThrust = Math.max(this.rotThrust, 0.8);
    }
    this.propellant=Math.max(0,this.propellant-fuel*fraction);
    return true;
  }

  /**
   * Tether spring. anchor: world point; length: reel length (m); hipOffset: body-frame attach point.
   * Returns the current tether distance. Sets tetherTaut / tetherForce.
   */
  tether(anchor, length, hipOffset, dt) {
    this._attachPoint.copy(hipOffset).applyQuaternion(this.quaternion).add(this.position);
    _v2.subVectors(anchor, this._attachPoint);
    const d = _v2.length();
    this.tetherTaut = false; this.tetherForce = 0; this.tetherImpulseNs = 0; this.tetherWorkJ = 0;
    if (d > length && d > 1e-6) {
      _v2.multiplyScalar(1 / d);                       // unit toward the anchor
      const stretch = d - length;
      this.rigid.pointVelocity(this, this._attachPoint, this._attachVelocity);
      const vr = -this._attachVelocity.dot(_v2);        // attachment speed, including rotation
      let f = TETHER_K * stretch + (vr > 0 ? TETHER_DAMP * vr : 0);
      f = Math.min(f, 2500);                           // cable limit
      this._tetherImpulse.copy(_v2).multiplyScalar(f * dt);
      const energy = this.rigid.energy(this);
      this.rigid.applyImpulse(this, this._tetherImpulse, this._attachPoint);
      this.tetherImpulseNs = f * dt; this.tetherWorkJ = this.rigid.energy(this) - energy;
      // The attachment lever arm and explicit inverse inertia determine angular momentum.
      this.tetherTaut = stretch > 0.05;
      this.tetherForce = f;
    }
    return d;
  }

  /** Inextensible safety limit, solved after integration and contacts; never adds kinetic energy. */
  constrainTether(anchor, length, hipOffset) {
    this.tetherConstraintWorkJ = 0;
    _v.copy(hipOffset).applyQuaternion(this.quaternion).add(this.position);
    _v2.subVectors(_v, anchor);
    const d = _v2.length();
    if (d <= length || d < 1e-8) return false;
    _v2.multiplyScalar(1 / d);
    this.position.addScaledVector(_v2, length - d);
    this._attachPoint.copy(hipOffset).applyQuaternion(this.quaternion).add(this.position);
    this.rigid.pointVelocity(this, this._attachPoint, this._attachVelocity);
    const outward = this._attachVelocity.dot(_v2);
    if (outward > 0) {
      const energy = this.rigid.energy(this);
      const impulse = outward / this.rigid.effectiveInverseMass(this, _v2, this._attachPoint);
      this._tetherImpulse.copy(_v2).multiplyScalar(-impulse);
      this.rigid.applyImpulse(this, this._tetherImpulse, this._attachPoint);
      this.tetherConstraintWorkJ = this.rigid.energy(this) - energy;
    }
    this.tetherTaut = true;
    return true;
  }

  /** Integrate position and orientation. */
  integrate(dt) {
    const p = this.position, v = this.velocity, om = this.omega;
    p.addScaledVector(v, dt);
    this.rigid.integrateRotation(this, dt);
    // NaN guards
    if (!Number.isFinite(p.x + p.y + p.z)) p.set(0, 0, 20);
    if (!Number.isFinite(v.x + v.y + v.z)) v.set(0, 0, 0);
    if (!Number.isFinite(om.x + om.y + om.z)) om.set(0, 0, 0);
    if (!Number.isFinite(this.quaternion.x + this.quaternion.y + this.quaternion.z + this.quaternion.w)) this.quaternion.identity();
  }
}
