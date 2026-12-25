import {Vector3,Matrix4} from 'three';

/** Body-relative external CAMERA only. Hardware radius is the caller's measured
 * full model envelope. It bounds this eye outside the ship, not other scene
 * geometry or the view ray. No vehicle/body/clock/control references are kept. */
export class PilotCameraRig{
  #yaw=.55;#pitch=.28;#distance;#basis;#eye;#target;#up;
  constructor({hardwareRadiusM}={}){
    if(!Number.isFinite(hardwareRadiusM)||hardwareRadiusM<=0||hardwareRadiusM>5000)throw new RangeError('Measured ship radius required');
    this.hardwareRadiusM=hardwareRadiusM;this.minDistanceM=hardwareRadiusM+Math.max(.5,hardwareRadiusM*.1);this.maxDistanceM=Math.max(50,hardwareRadiusM*30);this.#distance=Math.min(this.maxDistanceM,Math.max(this.minDistanceM,hardwareRadiusM*2.5));this.#basis=new Matrix4();this.#eye=new Vector3();this.#target=new Vector3();this.#up=new Vector3(0,1,0);Object.freeze(this);
  }
  get distanceM(){return this.#distance;}get yawRad(){return this.#yaw;}get pitchRad(){return this.#pitch;}
  fitCamera(camera){
    const fov=camera?.fov,aspect=camera?.aspect,zoom=camera?.zoom??1;
    if(!Number.isFinite(fov)||fov<=0||fov>=179||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(zoom)||zoom<=0)return false;
    const vertical=Math.atan(Math.tan(fov*Math.PI/360)/zoom),half=Math.min(vertical,Math.atan(Math.tan(vertical)*aspect)),required=this.hardwareRadiusM*1.1/Math.sin(half);
    if(!Number.isFinite(required)||required>this.maxDistanceM)return false;this.#distance=Math.max(this.minDistanceM,required);return true;
  }
  orbit(dx,dy){if(!Number.isFinite(dx)||!Number.isFinite(dy))return false;const yaw=this.#yaw-dx*.004;if(!Number.isFinite(yaw))return false;this.#yaw=((yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;this.#pitch=Math.max(-1.35,Math.min(1.35,this.#pitch+dy*.004));return true;}
  zoom(wheel){if(!Number.isFinite(wheel))return false;this.#distance=Math.max(this.minDistanceM,Math.min(this.maxDistanceM,this.#distance*Math.exp(Math.max(-10,Math.min(10,wheel))*.12)));return true;}
  writePose(outEyeBodyM,outLookBody){
    if(!outEyeBodyM?.isVector3||!outLookBody?.isQuaternion)throw new TypeError('Caller-owned body-space camera pose required');
    const c=Math.cos(this.#pitch);this.#eye.set(this.#distance*Math.sin(this.#yaw)*c,this.#distance*Math.sin(this.#pitch),this.#distance*Math.cos(this.#yaw)*c);outEyeBodyM.copy(this.#eye);this.#basis.lookAt(this.#eye,this.#target,this.#up);outLookBody.setFromRotationMatrix(this.#basis).normalize();return outEyeBodyM;
  }
}
