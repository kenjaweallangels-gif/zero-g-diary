import {Vector3,Quaternion,Matrix4} from 'three';
import {gmst,EARTH_ROT_RATE} from '../core/Orbit.js';
import {dateToJ2000} from '../core/EarthOrientation.js';
import {ttFromUtcDays} from '../core/Ephemeris.js';
const J2000=Date.UTC(2000,0,1,12),Z=new Vector3(0,0,1),MESH=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2);

/** Same UTC/mean-of-date/J2000 convention as Orbit, evaluated at the RK stage time.
 * Corotating-air velocity neglects the tiny precession derivative, winds and UT1/polar motion. */
export class EarthAirFrame {
  constructor(epochMs){if(!Number.isFinite(epochMs))throw new RangeError('Finite Earth epoch required');this.epochMs=epochMs;this._matrix=new Matrix4();this._date=new Quaternion();this._spin=new Quaternion();}
  rotationAt(time,out){const days=(this.epochMs-J2000)/86400000+time/86400;dateToJ2000(ttFromUtcDays(days),this._matrix);this._date.setFromRotationMatrix(this._matrix);this._spin.setFromAxisAngle(Z,gmst(days));return out.copy(this._date).multiply(this._spin).multiply(MESH);}
  angularVelocityAt(time,out){const days=(this.epochMs-J2000)/86400000+time/86400;dateToJ2000(ttFromUtcDays(days),this._matrix);return out.copy(Z).transformDirection(this._matrix).multiplyScalar(EARTH_ROT_RATE);}
}
