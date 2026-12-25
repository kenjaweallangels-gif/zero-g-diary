import * as THREE from 'three';
import { containSphere, unionDistance } from '../station/interior/Volumes.js';
import { colliderDistance } from './Collision.js';

const centre = new THREE.Vector3(), before = new THREE.Vector3(), normal = new THREE.Vector3();
const back = new THREE.Vector3(), down = new THREE.Vector3(), push = new THREE.Vector3();
const fitDirection = new THREE.Vector3();
const fitPoint = new THREE.Vector3(), fitLimits = new Float64Array(9);
const headRotation = new THREE.Quaternion(), headStep = new THREE.Quaternion();

function headClearance(position, direction, suited, volumes, solids) {
  centre.copy(position).addScaledVector(direction, suited ? .16 : .10);
  const radius = suited ? .20 : .13;
  let clearance = volumes.length ? -unionDistance(centre, volumes) - radius : Infinity;
  for (const solid of solids) clearance = Math.min(clearance, colliderDistance(solid, centre, normal) - radius);
  return clearance;
}

/** The gaze can turn freely; its collision proxy only follows through available head room.
 * Never resolve a look-only pose change by translating the astronaut or changing momentum. */
export function fitHeadDirection(position, current, desired, suited, volumes, solids, out) {
  const limit = Math.min(0, headClearance(position, current, suited, volumes, solids)) - 1e-9;
  if (headClearance(position, desired, suited, volumes, solids) >= limit) { out.copy(desired); return; }
  headRotation.setFromUnitVectors(current, desired);
  let low = 0, high = 1;
  for (let i = 0; i < 12; i++) {
    const fraction = (low + high) * .5;
    headStep.identity().slerp(headRotation, fraction);
    fitDirection.copy(current).applyQuaternion(headStep);
    if (headClearance(position, fitDirection, suited, volumes, solids) >= limit) low = fraction;
    else high = fraction;
  }
  headStep.identity().slerp(headRotation, low);
  out.copy(current).applyQuaternion(headStep).normalize();
}

function torsoClearance(position, direction, suited, volumes, solids) {
  const radius = suited ? .42 : .30;
  centre.copy(position).addScaledVector(direction, .62);
  let clearance = volumes.length ? -unionDistance(centre, volumes) - radius : Infinity;
  for (const solid of solids) clearance = Math.min(clearance, colliderDistance(solid, centre, normal) - radius);
  return clearance;
}

function directionFits(position, direction, suited, volumes, solids, travel, samples) {
  for (let i = 0; i < samples; i++) {
    fitPoint.copy(position); if (i) fitPoint.addScaledVector(travel, i * .125);
    if (torsoClearance(fitPoint, direction, suited, volumes, solids) < fitLimits[i]) return false;
  }
  return true;
}

/** Automatic posture must fit before it rotates, including the near-future drift in static rooms.
 * Each path sample keeps its own clearance bound: a future collision cannot license penetration now. */
export function fitTorsoDirection(position, current, desired, suited, volumes, solids, out, travel = null) {
  const samples = travel && travel.lengthSq() > 1e-10 ? 9 : 1;
  for (let i = 0; i < samples; i++) {
    fitPoint.copy(position); if (i) fitPoint.addScaledVector(travel, i * .125);
    fitLimits[i] = Math.min(0, torsoClearance(fitPoint, current, suited, volumes, solids)) - 1e-7;
  }
  if (directionFits(position, desired, suited, volumes, solids, travel, samples)) { out.copy(desired); return; }
  let low = 0, high = 1;
  for (let i = 0; i < 9; i++) {
    const fraction = (low + high) * .5;
    fitDirection.copy(current).lerp(desired, fraction).normalize();
    if (directionFits(position, fitDirection, suited, volumes, solids, travel, samples)) low = fraction;
    else high = fraction;
  }
  out.copy(current).lerp(desired, low).normalize();
}

/** Eye-position controller: a small head behind the eyes and a separate torso, never an arm-length eye ball.
 * This is a conservative two-sphere proxy, not the final rig/capsule collision model. No allocations. */
export function resolveEyeContact(position, velocity, quaternion, suited, volumes, solids, groundedUp = null, contactNormal = null, bodyBack = null, headBack = null) {
  back.set(0, 0, 1).applyQuaternion(quaternion);
  if (groundedUp) down.copy(groundedUp).negate(); else down.copy(bodyBack || back);
  let contacts = 0;
  contactNormal?.set(0, 0, 0);
  // Revisit the head after correcting the torso, including narrow doorway corners.
  for (let pass = 0; pass < 4; pass++) {
    const head = pass % 2 === 0, radius = head ? (suited ? .20 : .13) : (suited ? .42 : .30);
    centre.copy(position).addScaledVector(head ? (headBack || back) : down, head ? (suited ? .16 : .10) : .62);
    if (!head && groundedUp) centre.addScaledVector(back, .4);
    before.copy(centre);
    if (containSphere(centre, velocity, radius, volumes, 0, 0, push) > 0) contacts++;
    for (const collider of solids) {
      const distance = colliderDistance(collider, centre, normal);
      if (distance < radius) {
        centre.addScaledVector(normal, radius - distance);
        const vn = velocity.dot(normal);
        if (vn < 0) velocity.addScaledVector(normal, -vn);
        contacts++;
      }
    }
    centre.sub(before);
    contactNormal?.add(centre);
    position.add(centre);
  }
  contactNormal?.normalize();
  return contacts;
}
