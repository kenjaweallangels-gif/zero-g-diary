import * as THREE from 'three';

/** Rigid-body impulse response around the controller's collision-proxy centre.
 * The diagonal moments are an explicit 180 kg, 0.8 x 1.8 x 0.7 m box approximation, not an EVA-07 scan.
 * All impulses are N s; angular momentum is kg m²/s. No per-contact allocations. */
export class RigidBodyResponse {
  constructor(mass = 180, inertia = new THREE.Vector3(55.95, 16.95, 58.2)) {
    this.mass = mass; this.inertia = inertia.clone();
    this.inverseInertia = inertia.clone().set(1 / inertia.x, 1 / inertia.y, 1 / inertia.z);
    this.normalImpulse = 0; this.frictionImpulse = 0; this.contactWorkJ = 0; this.surfaceWorkJ = 0;
    this._qi = new THREE.Quaternion(); this._q0 = new THREE.Quaternion(); this._qm = new THREE.Quaternion(); this._dq = new THREE.Quaternion();
    this._r = new THREE.Vector3(); this._localR = new THREE.Vector3(); this._localJ = new THREE.Vector3();
    this._v = new THREE.Vector3(); this._worldOmega = new THREE.Vector3(); this._cross = new THREE.Vector3();
    this._tangent = new THREE.Vector3(); this._impulse = new THREE.Vector3(); this._momentum = new THREE.Vector3(); this._midOmega = new THREE.Vector3();
  }

  energy(body) {
    const w = body.omega, I = this.inertia;
    return .5 * (this.mass * body.velocity.lengthSq() + I.x * w.x * w.x + I.y * w.y * w.y + I.z * w.z * w.z);
  }

  pointVelocity(body, point, out) {
    this._r.subVectors(point, body.position);
    this._worldOmega.copy(body.omega).applyQuaternion(body.quaternion);
    return out.crossVectors(this._worldOmega, this._r).add(body.velocity);
  }

  applyImpulse(body, impulseWorld, pointWorld) {
    this._qi.copy(body.quaternion).invert();
    this._localR.subVectors(pointWorld, body.position).applyQuaternion(this._qi);
    this._localJ.copy(impulseWorld).applyQuaternion(this._qi);
    this._cross.crossVectors(this._localR, this._localJ).multiply(this.inverseInertia);
    body.omega.add(this._cross);
    body.velocity.addScaledVector(impulseWorld, 1 / this.mass);
  }

  effectiveInverseMass(body, direction, point) {
    this._qi.copy(body.quaternion).invert();
    this._localR.subVectors(point, body.position).applyQuaternion(this._qi);
    this._localJ.copy(direction).applyQuaternion(this._qi);
    this._cross.crossVectors(this._localR, this._localJ).multiply(this.inverseInertia).cross(this._localR);
    return 1 / this.mass + this._cross.dot(this._localJ);
  }

  /** Static or prescribed moving surface. Its motor may do work; a static contact cannot create energy. */
  contact(body, point, normal, surfaceVelocity, restitution, friction) {
    const before = this.energy(body);
    this.normalImpulse = 0; this.frictionImpulse = 0; this.surfaceWorkJ = 0;
    this.pointVelocity(body, point, this._v).sub(surfaceVelocity);
    const vn = this._v.dot(normal);
    if (vn >= 0) { this.contactWorkJ = 0; return 0; }
    const jn = -(1 + restitution) * vn / this.effectiveInverseMass(body, normal, point);
    this._impulse.copy(normal).multiplyScalar(jn);
    this.surfaceWorkJ += this._impulse.dot(surfaceVelocity);
    this.applyImpulse(body, this._impulse, point); this.normalImpulse = jn;
    this.pointVelocity(body, point, this._v).sub(surfaceVelocity);
    this._tangent.copy(this._v).addScaledVector(normal, -this._v.dot(normal));
    const speed = this._tangent.length();
    if (speed > 1e-10) {
      this._tangent.multiplyScalar(1 / speed);
      const jt = Math.min(speed / this.effectiveInverseMass(body, this._tangent, point), friction * jn);
      this._impulse.copy(this._tangent).multiplyScalar(-jt);
      this.surfaceWorkJ += this._impulse.dot(surfaceVelocity);
      this.applyImpulse(body, this._impulse, point); this.frictionImpulse = jt;
    }
    this.contactWorkJ = this.energy(body) - before;
    return -vn;
  }

  /** Torque-free midpoint integration with exact world angular-momentum reconstruction.
   * Small bounded steps keep the remaining orientation/energy integration error below the contact budget. */
  integrateRotation(body, dt) {
    if (!(dt > 0) || body.omega.lengthSq() < 1e-18) return;
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    for (let step = 0; step < steps; step++) {
      this._momentum.copy(body.omega).multiply(this.inertia).applyQuaternion(body.quaternion);
      this._q0.copy(body.quaternion); this._midOmega.copy(body.omega);
      for (let i = 0; i < 5; i++) {
        const speed = this._midOmega.length();
        if (speed < 1e-12) break;
        this._v.copy(this._midOmega).multiplyScalar(1 / speed);
        this._dq.setFromAxisAngle(this._v, speed * h * .5);
        this._qm.copy(this._q0).multiply(this._dq).invert();
        this._midOmega.copy(this._momentum).applyQuaternion(this._qm).multiply(this.inverseInertia);
      }
      const speed = this._midOmega.length();
      if (speed > 1e-12) {
        this._v.copy(this._midOmega).multiplyScalar(1 / speed);
        this._dq.setFromAxisAngle(this._v, speed * h);
        body.quaternion.copy(this._q0).multiply(this._dq).normalize();
      }
      this._qi.copy(body.quaternion).invert();
      body.omega.copy(this._momentum).applyQuaternion(this._qi).multiply(this.inverseInertia);
    }
  }
}
