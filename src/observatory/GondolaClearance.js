import { Vector3 } from 'three';
import { colliderDistance } from '../player/Collision.js';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';

const SWEEP_RADIUS_M=L.sweepRadius,BRAKE_MARGIN_M=.5;
const finite=x=>Number.isFinite(x)?x:0;

/** Conservative all-angle envelope, in station metres. Own mechanically interlocked hardware is
 * excluded. A moving ship gets a separate bounded-braking warning before the hard keep-out;
 * an already intersecting body still requires a mechanical constraint, not a braking claim. */
export class GondolaClearance {
  constructor(ctx) {
    this.ctx=ctx;this.center=new Vector3(...L.pivot);this.normal=new Vector3();
    this.blocked=false;this.nearestM=Infinity;this.reason='';
    this.brakeRequired=false;this.brakeReason='';this.brakeMarginM=0;this.stopTimeSeconds=0;
  }
  update() {
    this.blocked=false;this.nearestM=Infinity;this.reason='';
    this.brakeRequired=false;this.brakeReason='';this.brakeMarginM=0;
    const drive=this.ctx.observatory?.drive||this.ctx.station.gondola?.controller?.drive;
    const az=Math.abs(finite(drive?.azVelocity)),el=Math.abs(finite(drive?.elVelocity));
    const acceleration=drive?.maxAcceleration>0?drive.maxAcceleration:L.maxAcceleration;
    const stopTime=this.stopTimeSeconds=Math.max(az,el)/acceleration;
    // Both axes brake at their bounded acceleration. This triangle is an upper bound when one
    // axis stops first; adding it to the complete sweep sphere intentionally stays conservative.
    const angularTravelM=SWEEP_RADIUS_M*(az+el)*stopTime*.5;
    const station=this.ctx.station.colliders;
    for(let i=0;i<station.length;i++) {
      const c=station[i];if(c.opticalAssembly||c.gondolaAssembly)continue;
      this._check(c,false,null,stopTime,angularTravelM);
    }
    const ships=this.ctx.ships?.ships;
    if(ships)for(let i=0;i<ships.length;i++) {
      const ship=ships[i];if(ship.state==='idle')continue;
      const colliders=ship.colliders;if(!colliders)continue;
      // Ships.updateColliders already supplies station-frame coordinates and linear velocities.
      // Visibility is a render/debug option; it must not remove an active physical obstruction.
      for(let j=0;j<colliders.length;j++)this._check(colliders[j],true,ship.velocity,stopTime,angularTravelM);
    }
    return this.blocked;
  }
  _check(c,moving,shipVelocity,stopTime,angularTravelM) {
    if(c.opticalAssembly||c.gondolaAssembly)return;
    const distance=colliderDistance(c,this.center,this.normal);
    if(!Number.isFinite(distance))return;
    this.nearestM=Math.min(this.nearestM,distance);
    if(distance<SWEEP_RADIUS_M) {
      if(!this.blocked)this.reason=c.name||(moving?'ship-clearance':'station-clearance');
      this.blocked=true;return;
    }
    if(!moving)return; // A static object outside the complete all-angle bound is safe at every pose.
    const velocity=c.velocity||shipVelocity;
    const vx=finite(velocity?.x),vy=finite(velocity?.y),vz=finite(velocity?.z);
    // The distance normal points from the collider towards the pivot; positive dot means closing.
    const closingSpeed=vx*this.normal.x+vy*this.normal.y+vz*this.normal.z;
    if(closingSpeed<=0)return;
    // Use full ship speed rather than only its current radial component: a conservative straight
    // translation prediction over the actual joint braking interval, plus a fixed 0.5 m reserve.
    const margin=angularTravelM+Math.hypot(vx,vy,vz)*stopTime+BRAKE_MARGIN_M;
    if(distance<SWEEP_RADIUS_M+margin) {
      this.brakeRequired=true;this.brakeMarginM=Math.max(this.brakeMarginM,margin);
      if(!this.brakeReason)this.brakeReason=c.name||'approaching-ship';
    }
  }
}
