import {Vector3,Quaternion} from 'three';
const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const finiteQ=q=>q&&finite3(q)&&Number.isFinite(q.w)&&q.lengthSq()>1e-20;

/** Docked vehicle CoM pose, not the docking-face point. The caller owns a
 * physically consistent parent r/v/attitude/omega at the requested ECI time.
 * Parent omega is ECI rad/s; local position is metres, +Z vehicle points away
 * from the dock. The result includes omega cross offset and body-frame spin. */
export class DockPortState {
  constructor(){
    this.r=new Vector3();this.v=new Vector3();this.attitude=new Quaternion();this.omegaBody=new Vector3();this.outwardEci=new Vector3(0,0,1);
    this._offset=new Vector3();this._tangent=new Vector3();this._parent=new Quaternion();this._inverse=new Quaternion();
  }
  fromParent(rKm,vKmS,attitude,omegaEci,localPositionM,localOrientation=null){
    if(!finite3(rKm)||!finite3(vKmS)||!finiteQ(attitude)||!finite3(omegaEci)||!finite3(localPositionM)||(localOrientation&&!finiteQ(localOrientation)))throw new RangeError('Invalid dock parent state');
    this._parent.copy(attitude).normalize();this._offset.copy(localPositionM).applyQuaternion(this._parent);
    this.r.copy(rKm).addScaledVector(this._offset,.001);this._tangent.crossVectors(omegaEci,this._offset);this.v.copy(vKmS).addScaledVector(this._tangent,.001);
    this.attitude.copy(this._parent);if(localOrientation)this.attitude.multiply(localOrientation).normalize();
    this.omegaBody.copy(omegaEci).applyQuaternion(this._inverse.copy(this.attitude).invert());this.outwardEci.set(0,0,1).applyQuaternion(this.attitude);return this;
  }
}
