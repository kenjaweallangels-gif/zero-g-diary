import * as THREE from 'three';
import { volumeDistance } from '../station/interior/Volumes.js';

/**
 * Sphere-vs-collider resolution for the EVA player (and anything else that needs it).
 * Colliders follow the contract in docs/ARCHITECTURE.md:
 *   sphere/capsule/box/cyl plus a faceted `prism` and rigid `compound` (see ARCHITECTURE).
 * Dynamic colliders are updated in place by their owners, so we only keep references.
 * Moving colliders may also carry their surface motion, so contacts bounce and rub relative to the
 * surface (e.g. the spinning gravity ring drags the astronaut along, a moving ship carries them):
 *   velocity: Vector3 (m/s, linear)   omega: Vector3 (rad/s) + pivot: Vector3 (rotation centre)
 * No per-frame allocations: all math goes through module scratch objects.
 */

const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _lp = new THREE.Vector3();
const _cp = new THREE.Vector3();
const _n = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _t = new THREE.Vector3();
const _vs = new THREE.Vector3();   // surface velocity at the contact
const _vr = new THREE.Vector3();   // velocity relative to the surface
const _r = new THREE.Vector3();

/** Closest point on segment ab to p, written into out. Returns the segment parameter 0..1. */
export function closestOnSegment(a, b, p, out) {
  _ab.subVectors(b, a);
  const l2 = _ab.lengthSq();
  let t = l2 > 1e-12 ? THREE.MathUtils.clamp(_d.subVectors(p, a).dot(_ab) / l2, 0, 1) : 0;
  out.copy(a).addScaledVector(_ab, t);
  return t;
}

/**
 * Signed distance from point p to a primitive surface (negative inside).
 * Compounds use the minimum child field: exact outside, conservative during deep overlaps.
 * Writes the outward unit normal (direction to push p out) into outN.
 */
export function colliderDistance(c, p, outN) {
  switch (c.type) {
    case 'compound': {
      // Parent-owned scratch survives nested primitive queries, which use module scratch.
      c.inverse.copy(c.quaternion).invert();
      c.localPoint.copy(p).sub(c.center).applyQuaternion(c.inverse);
      let distance = Infinity;
      for (let i = 0; i < c.children.length; i++) {
        const child = c.children[i], bound = child.bound;
        if (c.localPoint.distanceTo(bound.center) - bound.radius >= distance) continue;
        const d = colliderDistance(child, c.localPoint, c.childNormal);
        if (d < distance) { distance = d; c.bestNormal.copy(c.childNormal); }
      }
      outN.copy(c.bestNormal).applyQuaternion(c.quaternion);
      return distance;
    }
    case 'prism': {
      _q.copy(c.quaternion).invert();
      _lp.subVectors(p, c.center).applyQuaternion(_q);
      const {points, planes, halfDepth} = c.shape, x = _lp.x, y = _lp.y;
      let maximum = -Infinity, nx = 1, ny = 0;
      for (let i = 0; i < planes.length; i += 3) {
        const d = planes[i] * x + planes[i + 1] * y - planes[i + 2];
        if (d > maximum) { maximum = d; nx = planes[i]; ny = planes[i + 1]; }
      }
      let radial = maximum;
      if (maximum > 0) {
        // Outside a polygon corner the closest segment, not its infinite plane,
        // determines both distance and normal. This keeps sliding continuous.
        let minimum = Infinity, cx = 0, cy = 0;
        for (let i = 0; i < points.length; i += 2) {
          const j = (i + 2) % points.length;
          const dx = points[j] - points[i], dy = points[j + 1] - points[i + 1];
          const t = Math.max(0, Math.min(1, ((x - points[i]) * dx + (y - points[i + 1]) * dy) / (dx * dx + dy * dy)));
          const px = points[i] + t * dx, py = points[i + 1] + t * dy;
          const d = (x - px) ** 2 + (y - py) ** 2;
          if (d < minimum) { minimum = d; cx = px; cy = py; }
        }
        radial = Math.sqrt(minimum);
        if (radial > 1e-12) { nx = (x - cx) / radial; ny = (y - cy) / radial; }
      }
      const axial = Math.abs(_lp.z) - halfDepth, sign = _lp.z < 0 ? -1 : 1;
      if (radial > 0 && axial > 0) {
        const d = Math.hypot(radial, axial);
        outN.set(nx * radial / d, ny * radial / d, sign * axial / d).applyQuaternion(c.quaternion);
        return d;
      }
      if (radial > axial) outN.set(nx, ny, 0); else outN.set(0, 0, sign);
      outN.applyQuaternion(c.quaternion);
      return Math.max(radial, axial);
    }
    case 'cyl': return volumeDistance(c, p, outN);
    case 'sphere': {
      _d.subVectors(p, c.center);
      const l = _d.length();
      if (l < 1e-6) { outN.set(0, 1, 0); return -c.radius; }
      outN.copy(_d).multiplyScalar(1 / l);
      return l - c.radius;
    }
    case 'capsule': {
      closestOnSegment(c.a, c.b, p, _cp);
      _d.subVectors(p, _cp);
      const l = _d.length();
      if (l < 1e-6) {
        // on the axis: any perpendicular will do
        _ab.subVectors(c.b, c.a);
        outN.set(-_ab.y, _ab.x, 0);
        if (outN.lengthSq() < 1e-9) outN.set(0, 0, 1); else outN.normalize();
        return -c.radius;
      }
      outN.copy(_d).multiplyScalar(1 / l);
      return l - c.radius;
    }
    case 'box': {
      _q.copy(c.quaternion).invert();
      _lp.subVectors(p, c.center).applyQuaternion(_q);
      const h = c.halfSize;
      const ax = Math.abs(_lp.x), ay = Math.abs(_lp.y), az = Math.abs(_lp.z);
      if (ax <= h.x && ay <= h.y && az <= h.z) {
        // inside: exit through the nearest face
        const dx = h.x - ax, dy = h.y - ay, dz = h.z - az;
        let dist;
        if (dx <= dy && dx <= dz) { _n.set(_lp.x < 0 ? -1 : 1, 0, 0); dist = -dx; }
        else if (dy <= dz) { _n.set(0, _lp.y < 0 ? -1 : 1, 0); dist = -dy; }
        else { _n.set(0, 0, _lp.z < 0 ? -1 : 1); dist = -dz; }
        outN.copy(_n).applyQuaternion(c.quaternion);
        return dist;
      }
      _cp.set(THREE.MathUtils.clamp(_lp.x, -h.x, h.x), THREE.MathUtils.clamp(_lp.y, -h.y, h.y), THREE.MathUtils.clamp(_lp.z, -h.z, h.z));
      _d.subVectors(_lp, _cp);
      const l = _d.length();
      outN.copy(_d).multiplyScalar(1 / Math.max(l, 1e-9)).applyQuaternion(c.quaternion);
      return l;
    }
    default:
      return Infinity;
  }
}

/** Result of a resolve() pass (reused). */
export class ContactInfo {
  constructor() {
    this.count = 0;                      // number of penetrating colliders this pass
    this.impact = 0;                     // strongest normal approach speed (m/s)
    this.normal = new THREE.Vector3();   // normal of the strongest contact
    this.tangent = new THREE.Vector3();  // tangential velocity at that contact (before friction)
    this.minDistance = Infinity;         // closest surface distance (sphere centre to surface)
    this.nearest = null;                 // the closest collider
    this.penetration = 0;                // total correction applied (m)
    this.normalImpulse = 0; this.frictionImpulse = 0; // N s, rigid-body path
    this.workJ = 0; this.surfaceWorkJ = 0;
  }
  reset() {
    this.count = 0; this.impact = 0; this.minDistance = Infinity; this.nearest = null; this.penetration = 0;
    this.normalImpulse = 0; this.frictionImpulse = 0; this.workJ = 0; this.surfaceWorkJ = 0;
  }
}

/** Velocity of the collider surface at world point p (zero for static colliders). */
export function surfaceVelocity(c, p, out) {
  out.set(0, 0, 0);
  if (c.velocity) out.copy(c.velocity);
  if (c.omega) { _r.subVectors(p, c.pivot || _ZERO); out.x += c.omega.y * _r.z - c.omega.z * _r.y; out.y += c.omega.z * _r.x - c.omega.x * _r.z; out.z += c.omega.x * _r.y - c.omega.y * _r.x; }
  return out;
}
const _ZERO = new THREE.Vector3();

/**
 * Collider set with sphere resolution.
 *   world.setColliders([...arrays])  // de-duplicated by reference
 *   world.resolve(position, velocity, radius, restitution, friction, out)
 */
export class CollisionWorld {
  constructor() {
    this.colliders = [];
    this.info = new ContactInfo();
  }

  /** Replace the collider set (several arrays, duplicates dropped). Rebuild only when the sources change. */
  setColliders(...arrays) {
    const set = new Set();
    const list = this.colliders;
    list.length = 0;
    for (const arr of arrays) {
      if (!arr) continue;
      for (const c of arr) { if (c && !set.has(c)) { set.add(c); list.push(c); } }
    }
    return list.length;
  }

  /**
   * Push the sphere (position, radius) out of every collider it penetrates and bounce the velocity.
   * restitution: normal bounce factor; friction: fraction of tangential velocity removed per contact.
   * Two passes handle corners; also fills out.minDistance / out.nearest for the whole set.
   */
  resolve(position, velocity, radius, restitution, friction, out = this.info, rigidBody = null) {
    out.reset();
    const list = this.colliders;
    for (let pass = 0; pass < 2; pass++) {
      let any = false;
      for (let i = 0, n = list.length; i < n; i++) {
        const c = list[i];
        const dist = colliderDistance(c, position, _n);
        if (dist !== dist) continue; // NaN guard
        if (pass === 0 && dist - radius < out.minDistance) { out.minDistance = dist - radius; out.nearest = c; }
        if (dist < radius) {
          const pen = radius - dist;
          position.addScaledVector(_n, pen);
          out.penetration += pen;
          any = true;
          if (pass === 0) out.count++;
          // work in the frame of the touched surface (moving / rotating colliders)
          const moving = !!(c.velocity || c.omega);
          if (rigidBody?.rigid) {
            _cp.copy(position).addScaledVector(_n, -radius);
            surfaceVelocity(c, _cp, _vs);
            rigidBody.rigid.pointVelocity(rigidBody, _cp, _vr).sub(_vs);
            _t.copy(_vr).addScaledVector(_n, -_vr.dot(_n));
            const impact = rigidBody.rigid.contact(rigidBody, _cp, _n, _vs, restitution, friction);
            out.normalImpulse += rigidBody.rigid.normalImpulse; out.frictionImpulse += rigidBody.rigid.frictionImpulse;
            out.workJ += rigidBody.rigid.contactWorkJ; out.surfaceWorkJ += rigidBody.rigid.surfaceWorkJ;
            if (impact > out.impact) { out.impact = impact; out.normal.copy(_n); out.tangent.copy(_t); }
            else if (pass === 0 && out.count === 1) { out.normal.copy(_n); out.tangent.copy(_t); }
            continue;
          }
          if (moving) { _cp.copy(position).addScaledVector(_n, -radius); surfaceVelocity(c, _cp, _vs); _vr.subVectors(velocity, _vs); }
          else _vr.copy(velocity);
          const vn = _vr.dot(_n);
          if (vn < 0) {
            _vr.addScaledVector(_n, -(1 + restitution) * vn);
            _t.copy(_vr).addScaledVector(_n, -_vr.dot(_n));
            if (-vn > out.impact) { out.impact = -vn; out.normal.copy(_n); out.tangent.copy(_t); }
            _vr.addScaledVector(_t, -friction);
            if (moving) velocity.addVectors(_vr, _vs); else velocity.copy(_vr);
          } else if (pass === 0 && out.impact === 0 && out.count === 1) {
            out.normal.copy(_n); out.tangent.copy(_vr).addScaledVector(_n, -vn);
          }
        }
      }
      if (!any) break;
    }
    if (out.minDistance === Infinity) out.minDistance = 1e9;
    return out;
  }

  /** Closest surface distance from a point to the set (no resolution). */
  distance(point) {
    let best = 1e9;
    const list = this.colliders;
    for (let i = 0, n = list.length; i < n; i++) {
      const d = colliderDistance(list[i], point, _n);
      if (d < best) best = d;
    }
    return best;
  }
}
