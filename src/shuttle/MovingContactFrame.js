import {Vector3,Quaternion} from 'three';
import {DockPortState} from './DockPortState.js';

const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const finiteQ=q=>q?.isQuaternion&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)&&Math.abs(q.lengthSq()-1)<1e-6;

/** Stage-only kinematics for a prescribed rigid station and a free vehicle.
 * Reconstruct the station ROOT from its fixed docked-CoM descriptor. All local
 * geometry is metres; orbital r/v stay ECI km and km/s. No scene/Orbit mutation,
 * collision response, provider registration or accepted energy ledger here.
 * Returned workspaces are borrowed/read-only until the next call. */
export class MovingContactFrame{
  constructor({stationDock,maxLocalM=1e6}={}){
    if(typeof stationDock?.read!=='function'||typeof stationDock?.writeStationPose!=='function'||!Number.isFinite(maxLocalM)||maxLocalM<=0||maxLocalM>1e6)throw new RangeError('Invalid moving contact-frame source/domain');
    this._source=stationDock;this._maxLocalM=maxLocalM;this._ready=false;
    this._localPosition=new Vector3(NaN,NaN,NaN);this._localQ=new Quaternion(NaN,NaN,NaN,NaN);
    stationDock.writeStationPose(this._localPosition,this._localQ);
    if(!finite3(this._localPosition)||this._localPosition.length()>maxLocalM||!finiteQ(this._localQ))throw new RangeError('Invalid fixed contact-frame descriptor');
    this._localInverse=this._localQ.clone().invert();this._checkPosition=new Vector3();this._checkQ=new Quaternion();this._dock=new DockPortState();
    this.rootPositionEciKm=new Vector3();this.rootVelocityEciKmS=new Vector3();this.rootToEci=new Quaternion();
    this.bodyOriginRootM=new Vector3();this.bodyToRoot=new Quaternion();
    this._rootInverse=new Quaternion();this._bodyInverse=new Quaternion();this._bodyQ=new Quaternion();
    this._bodyVelocity=new Vector3();this._bodyOmega=new Vector3();this._rootOmegaEci=new Vector3();this._rootOmega=new Vector3();
    this._offset=new Vector3();this._cross=new Vector3();this._armA=new Vector3();this._relativeEci=new Vector3();this._forceBody=new Vector3();
    this.pair={pointARootM:new Vector3(),pointBRootM:new Vector3(),relativeVelocityRootMps:new Vector3()};
    this.wrench={forceEciN:new Vector3(),torqueBodyNm:new Vector3(),reactionForceEciN:new Vector3(),reactionTorqueRootNm:new Vector3(),unbalancedCoupleRootNm:new Vector3(),vehiclePowerW:0,stationReactionPowerW:0,relativePowerW:0};
  }
  sample(t,rKm,vKmS,bodyToEci,omegaBody){
    this._ready=false;
    if(!Number.isFinite(t)||!finite3(rKm)||!finite3(vKmS)||!finiteQ(bodyToEci)||!finite3(omegaBody))throw new RangeError('Invalid contact-frame stage');
    // Descriptor mutation would move the collision world relative to the dock.
    this._checkPosition.set(NaN,NaN,NaN);this._checkQ.set(NaN,NaN,NaN,NaN);this._source.writeStationPose(this._checkPosition,this._checkQ);
    if(!this._checkPosition.equals(this._localPosition)||!this._checkQ.equals(this._localQ))throw new Error('Stale fixed contact-frame descriptor');
    const d=this._dock;d.r.set(NaN,NaN,NaN);d.v.set(NaN,NaN,NaN);d.attitude.set(NaN,NaN,NaN,NaN);d.omegaBody.set(NaN,NaN,NaN);
    if(this._source.read(t,d)!==d||!finite3(d.r)||!finite3(d.v)||!finiteQ(d.attitude)||!finite3(d.omegaBody))throw new Error('Invalid contact-frame dock sample');
    d.attitude.normalize();this.rootToEci.copy(d.attitude).multiply(this._localInverse).normalize();this._rootInverse.copy(this.rootToEci).invert();
    this._rootOmegaEci.copy(d.omegaBody).applyQuaternion(d.attitude);this._rootOmega.copy(this._rootOmegaEci).applyQuaternion(this._rootInverse);
    this._offset.copy(this._localPosition).applyQuaternion(this.rootToEci);
    this.rootPositionEciKm.copy(d.r).addScaledVector(this._offset,-.001);
    this.rootVelocityEciKmS.copy(d.v).addScaledVector(this._cross.crossVectors(this._rootOmegaEci,this._offset),-.001);
    this.bodyOriginRootM.copy(rKm).sub(this.rootPositionEciKm).multiplyScalar(1000).applyQuaternion(this._rootInverse);
    this.bodyToRoot.copy(this._rootInverse).multiply(bodyToEci).normalize();this._bodyQ.copy(bodyToEci).normalize();this._bodyInverse.copy(this._bodyQ).invert();
    this._bodyVelocity.copy(vKmS);this._bodyOmega.copy(omegaBody);
    if(!finite3(this.bodyOriginRootM)||this.bodyOriginRootM.length()>this._maxLocalM||!finite3(this.rootVelocityEciKmS)||!finite3(this._rootOmega))throw new RangeError('Contact-frame stage outside local domain');
    this._ready=true;return this;
  }
  evaluatePair(pointABodyM,pointBRootM){
    if(!this._ready)throw new Error('Contact frame needs a valid current stage');
    if(!finite3(pointABodyM)||!finite3(pointBRootM)||pointABodyM.length()>this._maxLocalM||pointBRootM.length()>this._maxLocalM)throw new RangeError('Invalid contact material points');
    const p=this.pair;this._armA.copy(pointABodyM).applyQuaternion(this._bodyQ);
    p.pointARootM.copy(pointABodyM).applyQuaternion(this.bodyToRoot).add(this.bodyOriginRootM);p.pointBRootM.copy(pointBRootM);
    // Subtract the common orbital velocity BEFORE scaling/adding angular terms.
    this._relativeEci.copy(this._bodyVelocity).sub(this.rootVelocityEciKmS).multiplyScalar(1000);
    this._cross.crossVectors(this._bodyOmega,pointABodyM).applyQuaternion(this._bodyQ);this._relativeEci.add(this._cross);
    this._offset.copy(pointBRootM).applyQuaternion(this.rootToEci);this._cross.crossVectors(this._rootOmegaEci,this._offset);this._relativeEci.sub(this._cross);
    p.relativeVelocityRootMps.copy(this._relativeEci).applyQuaternion(this._rootInverse);
    if(!finite3(p.pointARootM)||p.pointARootM.length()>this._maxLocalM||!finite3(p.relativeVelocityRootMps))throw new RangeError('Contact-point arithmetic overflow/domain');
    return p;
  }
  wrenchAtPair(forceRootN,pointABodyM,pointBRootM){
    if(!finite3(forceRootN))throw new RangeError('Invalid contact-frame force');
    const p=this.evaluatePair(pointABodyM,pointBRootM),w=this.wrench;
    w.forceEciN.copy(forceRootN).applyQuaternion(this.rootToEci);this._forceBody.copy(w.forceEciN).applyQuaternion(this._bodyInverse);
    w.torqueBodyNm.crossVectors(pointABodyM,this._forceBody);w.reactionForceEciN.copy(w.forceEciN).negate();w.reactionTorqueRootNm.crossVectors(pointBRootM,forceRootN).negate();
    w.vehiclePowerW=w.forceEciN.dot(this._bodyVelocity)*1000+w.torqueBodyNm.dot(this._bodyOmega);
    w.stationReactionPowerW=w.reactionForceEciN.dot(this.rootVelocityEciKmS)*1000+w.reactionTorqueRootNm.dot(this._rootOmega);
    w.relativePowerW=forceRootN.dot(p.relativeVelocityRootMps);
    // Separated witnesses + tangential force leave a couple. Expose it instead
    // of claiming angular closure; a future manifold must resolve this term.
    w.unbalancedCoupleRootNm.copy(p.pointARootM).sub(pointBRootM).cross(forceRootN);
    if(!finite3(w.forceEciN)||!finite3(w.torqueBodyNm)||!finite3(w.reactionTorqueRootNm)||!finite3(w.unbalancedCoupleRootNm)||!Number.isFinite(w.vehiclePowerW)||!Number.isFinite(w.stationReactionPowerW)||!Number.isFinite(w.relativePowerW))throw new RangeError('Contact-wrench arithmetic overflow');
    return w;
  }
}
