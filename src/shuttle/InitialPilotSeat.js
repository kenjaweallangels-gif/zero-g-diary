import {Vector3,Quaternion,Euler} from 'three';
import {CrewRoute,CrewRouteValidator,crewRoutePose} from '../player/CrewRoute.js';
import {fitHeadDirection} from '../player/EyeContact.js';
import {DockPortState} from './DockPortState.js';

/** Initial condition of a NEW seated scenario, never an in-world boarding or
 * donning shortcut. Owns the existing head/torso proxy at the actual body eye.
 * Static closed-fit webbing is not a proof of belt loads or its donning route. */
export class InitialPilotSeat{
  constructor({app,flight,layout,restraint,hatch,seatId='pilot'}={}){
    const seat=layout?.seats.find(s=>s.id===seatId);
    if(!app?.ready||app.frameCount!==0||app.params?.get('scenario')!=='orbital-pilot'||app.pilotContext||flight?.phase!=='docked'||!seat||app.player?.state.suited||!restraint?.closedFitOnly||!restraint.buckle?.model?.captured||!hatch?.departureSafe)throw new Error('A seated initial condition requires a new ready unrendered scenario, a closed ship and the actual captured restraint');
    this.app=app;this.flight=flight;this.layout=layout;this.restraint=restraint;this.hatch=hatch;this.seat=seat;this.context=null;
    const pose=crewRoutePose();pose.eye.copy(seat.eye);pose.look.copy(seat.look);pose.bodyBack.copy(seat.bodyBack);pose.headBack.set(0,0,1).applyQuaternion(seat.look);
    const route=new CrewRoute([pose,pose],{suited:false}),result=new CrewRouteValidator().certify(route,layout.volumes,layout.solids,{marginM:.002});
    if(!result.ok)throw new Error('Initial seated crew does not fit the installed cabin: '+result.reason);
    this.minimumGapM=result.minimumCertifiedGapM;this.eyeBodyM=seat.eye.clone();this.lookBody=seat.look.clone();this.headBack=pose.headBack.clone();this.yaw=0;this.pitch=0;
    this._euler=new Euler(0,0,0,'YXZ');this._lookOffset=new Quaternion();this._bodyToStation=new Quaternion();this._inverse=new Quaternion();this._desired=new Vector3();this._offset=new Vector3();this._velocity=new Vector3();this._omega=new Vector3();this._point=new Vector3();this._scratch=new Vector3();this._dock=new DockPortState();
  }
  get safe(){return this.restraint.buckle.model.captured&&this.hatch.departureSafe&&this.app.player.state.suited===false;}
  bind(context){if(this.context||context.app!==this.app||context.flight!==this.flight||!this.safe||this.app.frameCount!==0)throw new Error('Initial seat ownership is invalid or already consumed');this.context=context;}
  updateLook(input,cursorLook=false){
    if(!input?.enabled||input.keyboardFocusActive||!(input.pointerLocked||this.app.isShot||!input.wantPointerLock||cursorLook)||!(input.mouse.dx||input.mouse.dy))return;
    this.yaw=Math.max(-1.2,Math.min(1.2,this.yaw-input.mouse.dx*.0022));this.pitch=Math.max(-.7,Math.min(.7,this.pitch-input.mouse.dy*.0022));
    this._euler.set(this.pitch,this.yaw,0);this._lookOffset.setFromEuler(this._euler);this.lookBody.copy(this.seat.look).multiply(this._lookOffset);
    this._desired.set(0,0,1).applyQuaternion(this.lookBody);fitHeadDirection(this.eyeBodyM,this.headBack,this._desired,false,this.layout.volumes,this.layout.solids,this.headBack);
  }
  present(){
    const a=this.app,p=a.player,v=this.flight.vehicle,u=a.universe,st=p.state;
    // Player stores station coordinates even while the independent spacecraft
    // owns its render frame. Update both pose and its rotating-frame velocity.
    this._inverse.copy(u.stationRoot.quaternion).invert();this._bodyToStation.copy(this._inverse).multiply(u.frame.quat).multiply(v.attitude);
    // A third-person camera is an observer, not the astronaut's physical eye.
    // The same seat/body point remains authoritative in either camera mode.
    this._point.copy(this.eyeBodyM).applyQuaternion(v.attitude).multiplyScalar(.001).add(v.r);u.eciToRender(this._point,this._desired).multiplyScalar(1000);u.renderToStation(this._desired,p.position);p.quaternion.copy(this._bodyToStation).multiply(this.lookBody);p.camQuat.copy(p.quaternion);
    this.flight.readDockState(v.time,this._dock);
    this._offset.copy(this.eyeBodyM).applyQuaternion(v.attitude);this._omega.copy(v.omega).applyQuaternion(v.attitude);
    this._velocity.copy(v.v).multiplyScalar(1000).add(this._scratch.crossVectors(this._omega,this._offset));
    this._point.copy(v.r).sub(a.orbit.positionEci).multiplyScalar(1000).add(this._offset);this._omega.copy(this._dock.omegaBody).applyQuaternion(this._dock.attitude);
    this._velocity.addScaledVector(a.orbit.velocityEci,-1000).sub(this._scratch.crossVectors(this._omega,this._point));
    p.velocity.copy(this._velocity).applyQuaternion(u.frame.quat).applyQuaternion(this._inverse);p.body.omega.set(0,0,0);p.body.thrusting=false;
    p.iva._bodyBack.copy(this.seat.bodyBack).applyQuaternion(this._bodyToStation);p.iva._headBack.copy(this.headBack).applyQuaternion(this._bodyToStation);p.iva._headPoseReady=true;
    st.mode='pilot';st.inside=true;st.pilotSeated=true;st.autoLevel=false;st.gravity=0;st.speedRelative=p.velocity.length();st.compartment='Кабина корабля · кресло пилота';st.prompt='';
  }
}
