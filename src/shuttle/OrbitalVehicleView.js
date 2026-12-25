import {Group,Vector3,Quaternion} from 'three';
const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const finiteQ=q=>q?.isQuaternion&&finite3(q)&&Number.isFinite(q.w)&&q.lengthSq()>1e-20;

/** Presentation only. The owner supplies hardware geometry, its fixed model-to-body
 * transform and a physical vehicle. Mount in the actual near Scene, never stationRoot:
 * following the station after release would corrupt ECI truth. Shared model materials/
 * geometry remain the caller's resources. No trajectory, fuel, ADCS or camera mode is
 * changed by update; requestFrame/applyCamera are explicit caller-controlled actions. */
export class OrbitalVehicleView {
  constructor({vehicle,object,scene,modelToBody=new Quaternion(),modelOriginBodyM=new Vector3(),nearRangeKm=50}={}) {
    if(!vehicle?.initialized||!vehicle?.r?.isVector3||!vehicle?.v?.isVector3||!finiteQ(vehicle.attitude)||!object?.isObject3D||object.parent||!scene?.isScene||!finiteQ(modelToBody)||!finite3(modelOriginBodyM)||!Number.isFinite(nearRangeKm)||nearRangeKm<=0)throw new RangeError('Invalid physical vehicle presentation');
    this.vehicle=vehicle;this.object=object;this.nearRangeKm=nearRangeKm;this.distanceKm=0;this.root=new Group();this.root.name='PhysicalVehicleCoM';this.root.matrixAutoUpdate=false;
    object.position.copy(modelOriginBodyM);object.quaternion.copy(modelToBody).normalize();object.updateMatrix();this.root.add(object);scene.add(this.root);
    this._frame={originEci:vehicle.r,velocityEci:vehicle.v,axes:'inertial',name:'pilot'};this._point=new Vector3();
  }
  /** Caller runs Universe.update after requesting, before update/applyCamera. */
  requestFrame(universe){universe.setFrame(this._frame);}
  update(universe){
    if(!this.vehicle.initialized)throw new Error('Physical vehicle state is not initialized');
    universe.eciToRender(this.vehicle.r,this.root.position);this.distanceKm=this.root.position.length();this.root.visible=this.distanceKm<=this.nearRangeKm;
    this.root.position.multiplyScalar(1000);this.root.quaternion.copy(universe.frame.quat).multiply(this.vehicle.attitude);this.root.updateMatrix();
  }
  bodyPointEci(pointM,out){return out.copy(pointM).applyQuaternion(this.vehicle.attitude).multiplyScalar(.001).add(this.vehicle.r);}
  /** Body camera looks along-Z unless an explicit relative look quaternion is supplied.
   * This is a frame adapter, not cabin geometry, boarding or an input controller. */
  applyCamera(camera,universe,eyeBodyM,lookBody=null){
    this.bodyPointEci(eyeBodyM,this._point);universe.eciToRender(this._point,camera.position).multiplyScalar(1000);
    camera.quaternion.copy(universe.frame.quat).multiply(this.vehicle.attitude);if(lookBody)camera.quaternion.multiply(lookBody);camera.updateMatrixWorld(true);
  }
  dispose(){this.root.removeFromParent();}
}
