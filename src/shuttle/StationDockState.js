import {Vector3,Quaternion,Matrix4} from 'three';
import {lvlhBasis} from '../core/Universe.js';

const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

/** Read-only adapter for a built static station-root port. It does not claim a port,
 * attach a scene object or initialize a trajectory. The station must already have
 * a consistent numerical path. Prototype body+Z is the dock outward/tail direction;
 * its nose/main thrust faces-Z. comOffsetM is authored hardware, not a docking force.
 * Prescribed LVLH attitude only: no independent station ADCS or joint reaction. */
export class StationDockState {
  constructor({orbit,port,comOffsetM=4,rollRad=0}={}) {
    const q=port?.quaternion;
    if(!orbit?.maneuver||!port?.position?.isVector3||!finite3(port.position)||!q?.isQuaternion||!finite3(q)||!Number.isFinite(q.w)||q.lengthSq()<1e-20||!port?.approachAxis?.isVector3||!finite3(port.approachAxis)||port.approachAxis.lengthSq()<1e-20||!Number.isFinite(comOffsetM)||comOffsetM<=0||!Number.isFinite(rollRad))throw new RangeError('Invalid static station docking descriptor');
    this.orbit=orbit;this.portId=port.id;this.comOffsetM=comOffsetM;
    this._localQ=q.clone().normalize();this._localPosition=port.position.clone();
    const outward=new Vector3(0,0,1).applyQuaternion(this._localQ);
    if(outward.distanceTo(port.approachAxis.clone().normalize())>1e-6)throw new RangeError('Port quaternion and outward approach axis disagree');
    this._localPosition.addScaledVector(outward,comOffsetM);this._localQ.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),rollRad));
    this._r=new Vector3();this._v=new Vector3();this._a=new Vector3();this._h=new Vector3();this._omega=new Vector3();this._basis=new Matrix4();this._attitude=new Quaternion();
  }
  /** Copy the same fixed station pose used by read(); caller owns both outputs. */
  writeStationPose(position,quaternion){position.copy(this._localPosition);quaternion.copy(this._localQ);}
  /** Populate the caller's DockPortState without changing live Orbit/render state. */
  read(t,out) {
    if(!Number.isFinite(t))throw new RangeError('Invalid dock sample time');
    if(!this.orbit.maneuver.sample(t,this._r,this._v,this._a))throw new Error('Dock kinematics require an initialized numerical station trajectory at this time');
    const r=this._r.length(),h=this._h.crossVectors(this._r,this._v).length();
    if(!(r>0&&h>1e-12))throw new RangeError('A radial/degenerate trajectory has no supported station LVLH attitude');
    lvlhBasis(this._r,this._v,this._basis);this._attitude.setFromRotationMatrix(this._basis);
    const e=this._basis.elements,normalAcceleration=this._a.x*e[8]+this._a.y*e[9]+this._a.z*e[10];
    // Y=r/|r|, Z=-h/|h|. omega=h/r² - Y*(a·Z)/v_t includes plane rotation.
    this._omega.copy(this._h).multiplyScalar(1/(r*r)).addScaledVector(this._r,-normalAcceleration/h);
    return out.fromParent(this._r,this._v,this._attitude,this._omega,this._localPosition,this._localQ);
  }
}
