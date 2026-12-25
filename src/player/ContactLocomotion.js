import * as THREE from 'three';
import { closestOnSegment, colliderDistance } from './Collision.js';
import { volumeDistance, unionDistance } from '../station/interior/Volumes.js';

export const IVA_MASS = 90;             // unsuited adult plus clothing, kg; suited body uses 180 kg
export const HAND_REACH = 0.85;         // shoulder-to-grip distance, m
export const HAND_FORCE_MAX = 180;     // bounded two-hand reaction, N
const FRICTION = 0.65;
const HAND_RADIUS = .025;
const EMPTY = Object.freeze([]);

/** Contact-conditioned hand forces. The station is an effectively infinite reaction mass here.
 * A rail permits grip in every direction; a smooth wall only permits a push inside a Coulomb cone.
 * This is a force-limited locomotion proxy, not a solved articulated hand/arm rig. */
export class ContactLocomotion {
  constructor() {
    this.kind = 'none'; this.distance = Infinity; this.available = false;
    this.rail = null;
    this.point = new THREE.Vector3(); this.normal = new THREE.Vector3();
    this.velocity = new THREE.Vector3(); this.force = new THREE.Vector3();
    this.forceN = 0; this.workJ = 0; this.totalWorkJ = 0;
    this._n = new THREE.Vector3(); this._point = new THREE.Vector3(); this._outside = new THREE.Vector3();
    this._relative = new THREE.Vector3(); this._change = new THREE.Vector3(); this._tangent = new THREE.Vector3();
    this._armDir = new THREE.Vector3(); this._armPoint = new THREE.Vector3(); this._armEnd = new THREE.Vector3(); this._armNormal = new THREE.Vector3();
  }

  _armClear(shoulder, endpoint, volumes, solids) {
    this._armDir.subVectors(endpoint, shoulder);
    const length = this._armDir.length();
    if (length < 1e-8) return true;
    this._armDir.multiplyScalar(1 / length);
    let along = 0;
    // SDF-guided sweep of a small hand proxy. A rail behind a thin rack/partition is not reachable.
    for (let step = 0; step < 192; step++) {
      this._armPoint.copy(shoulder).addScaledVector(this._armDir, along);
      let clearance = volumes.length ? -unionDistance(this._armPoint, volumes) : Infinity;
      for (const solid of solids) clearance = Math.min(clearance, colliderDistance(solid, this._armPoint, this._armNormal));
      if (clearance < HAND_RADIUS - 1e-6) return false;
      if (along >= length || !Number.isFinite(clearance)) return true;
      along = Math.min(length, along + Math.max(.005, clearance - HAND_RADIUS));
    }
    return false;
  }

  /** All query data and output are in one caller-selected frame (station or ring). No allocations. */
  find(shoulder, rails = EMPTY, volumes = EMPTY, solids = EMPTY) {
    this.kind = 'none'; this.distance = Infinity; this.available = false; this.velocity.set(0, 0, 0);
    this.rail = null;
    this.force.set(0, 0, 0); this.forceN = 0; this.workJ = 0;
    // A reachable authored handrail is preferable to a nearby smooth liner.
    for (const rail of rails) {
      const dx = (rail.a.x + rail.b.x) * .5 - shoulder.x, dy = (rail.a.y + rail.b.y) * .5 - shoulder.y, dz = (rail.a.z + rail.b.z) * .5 - shoulder.z;
      const hx = (rail.b.x - rail.a.x) * .5, hy = (rail.b.y - rail.a.y) * .5, hz = (rail.b.z - rail.a.z) * .5;
      const bound = Math.sqrt(hx * hx + hy * hy + hz * hz) + HAND_REACH + (rail.radius || .02);
      if (dx * dx + dy * dy + dz * dz > bound * bound) continue;
      closestOnSegment(rail.a, rail.b, shoulder, this._point);
      const distance = Math.max(0, shoulder.distanceTo(this._point) - (rail.radius || 0.02));
      if (distance <= HAND_REACH && distance < this.distance) {
        if (!this._armClear(shoulder, this._point, volumes, solids)) continue;
        this.kind = 'rail'; this.distance = distance; this.point.copy(this._point);
        this.rail = rail;
        this.normal.subVectors(shoulder, this.point).normalize();
      }
    }
    if (this.kind === 'rail') { this.available = true; return this; }
    for (const solid of solids) {
      const distance = colliderDistance(solid, shoulder, this._n);
      if (distance >= -0.05 && distance <= HAND_REACH && distance < this.distance) {
        this._point.copy(shoulder).addScaledVector(this._n, -distance);
        this._armEnd.copy(this._point).addScaledVector(this._n, HAND_RADIUS);
        if (!this._armClear(shoulder, this._armEnd, volumes, solids)) continue;
        this.kind = 'surface'; this.distance = Math.max(0, distance);
        this.point.copy(this._point); this.normal.copy(this._n);
        this.velocity.copy(solid.velocity || this._outside.set(0, 0, 0));
        if (solid.omega && solid.pivot) this.velocity.add(this._outside.subVectors(this.point, solid.pivot).cross(solid.omega).negate());
      }
    }
    for (const volume of volumes) {
      if (volume.gate && !volume.gate.isOpen) continue;
      const signed = volumeDistance(volume, shoulder, this._n), distance = -signed;
      if (signed > 0.01 || distance > HAND_REACH || distance >= this.distance) continue;
      this._point.copy(shoulder).addScaledVector(this._n, -signed);
      // A containment cap inside an adjoining open passage is not a physical wall.
      this._outside.copy(this._point).addScaledVector(this._n, 0.015);
      if (unionDistance(this._outside, volumes) < 0.001) continue;
      this._armEnd.copy(this._point).addScaledVector(this._n, -HAND_RADIUS);
      if (!this._armClear(shoulder, this._armEnd, volumes, solids)) continue;
      this.kind = 'surface'; this.distance = Math.max(0, distance); this.point.copy(this._point);
      this.normal.copy(this._n).negate(); this.velocity.set(0, 0, 0);
    }
    this.available = this.kind !== 'none';
    return this;
  }

  /** Apply a bounded impulse. No reachable support means exactly zero commanded force, including V. */
  apply(velocity, intent, braking, dt, { acceleration = 0.9, maximumSpeed = 1.6, mass = IVA_MASS } = {}) {
    this.force.set(0, 0, 0); this.forceN = 0; this.workJ = 0;
    if (!this.available || !(dt > 0)) return false;
    this._relative.subVectors(velocity, this.velocity);
    const before = velocity.lengthSq();
    this._change.set(0, 0, 0);
    if (braking) {
      const speed = this._relative.length();
      if (speed > 0) this._change.copy(this._relative).multiplyScalar(-Math.min(speed, 2.0 * dt) / speed);
    } else if (intent.lengthSq() > 0.0001) {
      const along = this._relative.dot(intent);
      if (along < maximumSpeed) this._change.copy(intent).multiplyScalar(Math.min(maximumSpeed - along, acceleration * dt));
    }
    this._change.clampLength(0, HAND_FORCE_MAX * dt / mass);
    if (this.kind === 'surface') {
      const outward = this._change.dot(this.normal);
      if (outward <= 0) return false; // a liner cannot pull a hand toward itself
      this._tangent.copy(this._change).addScaledVector(this.normal, -outward);
      this._tangent.clampLength(0, FRICTION * outward);
      this._change.copy(this.normal).multiplyScalar(outward).add(this._tangent);
    }
    velocity.add(this._change);
    this.force.copy(this._change).multiplyScalar(mass / dt); this.forceN = this.force.length();
    this.workJ = 0.5 * mass * (velocity.lengthSq() - before); this.totalWorkJ += this.workJ;
    return this.forceN > 0;
  }
}

/** Exact force-free drift in a uniformly rotating X-axis frame. This integrates centrifugal/Coriolis
 * together, instead of explicit Euler pumping energy. Velocity is frame-relative, not inertial.
 * frameDt is the coordinate-frame increment; use zero after re-expressing world state in the current
 * matrix, independently of physical dt (observer return, frame transitions and shared-matrix substeps). */
export function integrateRotatingDrift(position, velocity, omega, dt, frameDt = dt) {
  if (!(dt > 0)) return;
  const ux = velocity.x, uy = velocity.y - omega * position.z, uz = velocity.z + omega * position.y;
  const x = position.x + ux * dt, y = position.y + uy * dt, z = position.z + uz * dt;
  const c = Math.cos(omega * frameDt), s = Math.sin(omega * frameDt);
  position.set(x, c * y + s * z, -s * y + c * z);
  velocity.set(ux, c * uy + s * uz + omega * position.z, -s * uy + c * uz - omega * position.y);
}
