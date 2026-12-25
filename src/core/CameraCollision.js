/**
 * Keeps a camera (free camera, observer orbit camera) out of solid geometry: the station hull, docked and
 * flying ships, and — when the camera is inside a pressurised compartment — inside the compartment volumes.
 * Positions are in the station frame (metres).
 *
 *   const cc = new CameraCollider(app);
 *   cc.constrain(from, to, radius)   // moves `to` back out of solids (stop / slide), returns true on contact
 *
 * Preferred backend: the exact BVH collision service `ctx.collision` (src/core/CollisionWorld.js, when present):
 * sphereCast(from, to, radius, outHit) for the sweep and resolveSphere(position, radius, outNormal) for the push-out.
 * Fallback: the analytic colliders (station.colliders, the airlock's EVA colliders, ship colliders) and the interior
 * compartment volumes / equipment solids (src/station/interior). Analytic obstacles use continuous conservative
 * sphere sweeps; bounded containment steps refresh the current zone and physics frame along the path.
 * A start position that already penetrates (e.g. a hand-placed view) is left alone, so cameras can always get out.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../player/Collision.js';
import { containSphere, unionDistance } from '../station/interior/Volumes.js';
import { slideCameraSphere } from './CameraSweep.js';

const _seg = new THREE.Vector3(), _p = new THREE.Vector3(), _vel = new THREE.Vector3(), _n = new THREE.Vector3();
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0, t: 0 };
const MAX_STEPS = 160;
const current=new THREE.Vector3(),step=new THREE.Vector3(),candidate=new THREE.Vector3();
const localFrom=new THREE.Vector3(),localTo=new THREE.Vector3();
const sweep={contact:false,limited:false};

export class CameraCollider {
  constructor(app) {
    this.app = app;
    this.world = new CollisionWorld();
    this.zone = null;
    this._sig = -1;
    this._stationSource=null;this._airlockSource=null;this._shipSources=[];
    this.contact = false;
    this.limited = false;
  }

  /** Rebuild the exterior collider set when its sources change (ships recycle their arrays rarely). */
  _refresh() {
    const st = this.app.station, ships = this.app.ships?.ships || [];
    let sig = (st?.colliders?.length || 0) + 31 * ships.length;
    for (const s of ships) sig = (sig * 7 + (s.colliders?.length || 0) + (s.group.visible ? 1 : 0)) % 1e9;
    const airlock=st?.airlock?.interiorColliders;
    let changed=this._stationSource!==st?.colliders||this._airlockSource!==airlock||this._shipSources.length!==ships.length;
    for(let i=0;!changed&&i<ships.length;i++)changed=this._shipSources[i]!==ships[i].colliders;
    if (sig === this._sig&&!changed) return;
    this._sig = sig;
    this._stationSource=st?.colliders;this._airlockSource=airlock;
    this._shipSources.length=ships.length;for(let i=0;i<ships.length;i++)this._shipSources[i]=ships[i].colliders;
    const lists = [st?.colliders, st?.airlock?.interiorColliders];
    for (const s of ships) if (s.group.visible && s.colliders) lists.push(s.colliders);
    this.world.setColliders(...lists);
  }

  /** Constrain the move from -> to (station frame, m). `to` is modified in place. */
  constrain(from, to, radius = 0.25) {
    this.contact = false;
    this.limited = false;
    const svc = this.app.ctx?.collision;
    if (svc?.resolveSphere) {
      if (svc.sphereCast && svc.sphereCast(from, to, radius, _hit)) {
        // stop at the hit and slide the rest of the move along the surface
        _seg.subVectors(to, from);
        const t = THREE.MathUtils.clamp(_hit.t ?? (_hit.distance / Math.max(_seg.length(), 1e-9)), 0, 1);
        _p.copy(from).addScaledVector(_seg, t);
        _seg.multiplyScalar(1 - t);
        if (_hit.normal) { const dn = _seg.dot(_hit.normal); if (dn < 0) _seg.addScaledVector(_hit.normal, -dn); }
        to.copy(_p).add(_seg);
        this.contact = true;
      }
      if (svc.resolveSphere(to, radius, _n)) this.contact = true;
      return this.contact;
    }
    return this._fallback(from, to, radius);
  }

  _fallback(from, to, radius) {
    const app = this.app, I = app.station?.interior;
    // inside a compartment: stay within its volumes (hatches open into the neighbours), off the equipment
    const zone = I?.ready ? I.locate(from, this.zone, 0.3) : null;
    this.zone = zone;
    if (zone) return this._inside(I, zone, from, to, radius);
    // outside: quick reject far from the station and the ships
    this._refresh();
    const list = this.world.colliders;
    if (!list.length) return false;
    const sph = app.universe?.stationSphere?.();
    if (sph) {
      const d = distSegPoint(from, to, sph.center);
      let far = d > sph.radius + radius + 10;
      if (far) for (const s of app.ships?.ships || []) if (s.group.visible && distSegPoint(from, to, s.group.position) < (s.boundRadius || 30) + radius + 10) { far = false; break; }
      if (far) return false;
    }
    // a start that already penetrates (hand-placed view, dynamic part swept into the camera): leave it alone
    if (this.world.distance(from) < radius * 0.5) return false;
    slideCameraSphere(from,to,radius,list,sweep);
    this.contact=sweep.contact;this.limited=sweep.limited;
    return this.contact;
  }

  _inside(I, zone, from, to, radius) {
    step.subVectors(to,from);const length=step.length();
    if(length<1e-12)return false;
    // Bound containment steps instead of stretching them when the work cap is hit.
    const count=Math.ceil(length/Math.max(radius*.5,.01)),steps=Math.min(MAX_STEPS,count);
    step.multiplyScalar(1/count);current.copy(from);
    if(count>MAX_STEPS){this.contact=true;this.limited=true;}
    for(let i=0;i<steps;i++){
      zone=I.locate(current,zone,.3)||zone;this.zone=zone;
      const frame=I.frameFor?.(zone,current)||zone.frame,ring=frame==='ring';
      candidate.copy(current).add(step);
      if(ring){I.toRing(current,localFrom);I.toRing(candidate,localTo);}
      else{localFrom.copy(current);localTo.copy(candidate);}
      const volumes=I.volumesFor(zone,frame),solids=I.solidsFor(zone,frame);
      _vel.set(0,0,0);
      if(containSphere(localTo,_vel,radius,volumes,0,0,_n)>0)this.contact=true;
      slideCameraSphere(localFrom,localTo,radius,solids,sweep);
      this.contact||=sweep.contact;this.limited||=sweep.limited;
      // A solid and a containment corner can have no joint solution in this step.
      // Keep the last checked position rather than push through the other constraint.
      if(volumes.length&&unionDistance(localTo,volumes)+radius>1e-6){this.contact=true;this.limited=true;break;}
      if(ring)I.toWorldFromRing(localTo,current);else current.copy(localTo);
      if(sweep.limited)break;
    }
    to.copy(current);
    return this.contact;
  }
}

/** Distance from point c to the segment a-b. */
function distSegPoint(a, b, c) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 1e-12 ? ((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + abx * t - c.x, y = a.y + aby * t - c.y, z = a.z + abz * t - c.z;
  return Math.sqrt(x * x + y * y + z * z);
}
