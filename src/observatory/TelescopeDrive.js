import { Quaternion, Vector3 } from 'three';
import { BoundedActuator } from './BoundedActuator.js';

const TAU=2*Math.PI, DEG=Math.PI/180, ARCSEC=DEG/3600;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const wrap=x=>((x+Math.PI)%TAU+TAU)%TAU-Math.PI;
const finite=(x,fallback)=>Number.isFinite(x)?x:fallback;

/** Fictional 6-m station instrument, not a flight-qualified controller or a wave-optics model.
 * Angles/rates use radians; focusMm is an effective image-plane displacement from infinity focus.
 * The optical forward axis is -Z: Ry(azimuth) Rx(elevation). Mirror trims are mirror-surface arcsec,
 * hence their reflected chief-ray error is twice that angle. All update-time objects are reused. */
export class TelescopeDrive {
  constructor(config={}) {
    this.maxSpeed=finite(config.maxSpeed,3*DEG);
    this.maxAcceleration=finite(config.maxAcceleration,1.5*DEG);
    this.minAz=finite(config.minAz,-3*Math.PI);this.maxAz=finite(config.maxAz,3*Math.PI);
    this.minEl=finite(config.minEl,-85*DEG);this.maxEl=finite(config.maxEl,85*DEG);
    this.apertureM=finite(config.apertureM,6);this.solarApertureM=finite(config.solarApertureM,.5);
    this.focalLengthM=finite(config.focalLengthM,60);this.solarIrradiance=1361;
    this.sunAvoidanceRad=finite(config.sunAvoidanceRad,5*DEG);
    if(this.maxSpeed<=0||this.maxAcceleration<=0||this.apertureM<=0||this.solarApertureM<=0||this.focalLengthM<=0||this.minAz>=this.maxAz||this.minEl>=this.maxEl)throw new RangeError('Invalid telescope dimensions or drive limits');
    this.actualAz=clamp(finite(config.initialAz,0),this.minAz,this.maxAz);
    this.actualEl=clamp(finite(config.initialEl,0),this.minEl,this.maxEl);
    this.commandedAz=this.actualAz;this.commandedEl=this.actualEl;
    this.azVelocity=0;this.elVelocity=0;this.trackingErrorRad=0;
    this.targetDistanceKm=Infinity;this.focusMm=0;this.mirrorXArcsec=0;this.mirrorYArcsec=0;
    this.filter='clear';this.shutterOpen=true;this.solarMode=false;this.exposure=0;
    this.mechanisms={focus:new BoundedActuator(0,-2,30,10,20),mirrorX:new BoundedActuator(0,-120,120,120,240),
      mirrorY:new BoundedActuator(0,-120,120,120,240),filter:new BoundedActuator(0,-Infinity,Infinity,Math.PI,2*Math.PI),
      shutter:new BoundedActuator(0,0,1,3,12),cover:new BoundedActuator(1,0,1,.6,1.2),solarStop:new BoundedActuator(0,0,1,2,8),status:'parked'};
    this.actualFocusMm=0;this.actualMirrorXArcsec=0;this.actualMirrorYArcsec=0;this.actualFilter='clear';
    this._filterCommand='clear';this._filterIndex=0;this._mechanismHold=false;this._sunGuard=false;
    this.direction=new Vector3(0,0,-1);this.opticalDirection=new Vector3(0,0,-1);
    this.quaternion=new Quaternion();this.opticalQuaternion=new Quaternion();
    this.targetDirection=new Vector3(0,0,-1);this.sunDirection=new Vector3(0,0,-1);
    this._x=new Vector3(1,0,0);this._y=new Vector3(0,1,0);
    this._q=new Quaternion();this._trim=new Quaternion();
    this._sunKnown=false;this._blocked=false;this._blockReason='';this._limitBlocked=false;
    this._mode='park';this.state='parked';this._manualAz=0;this._manualEl=0;
    this._previousCommandAz=this.commandedAz;this._previousCommandEl=this.commandedEl;
    this._targetChanged=false;this._newTarget=true;
    this.trackingRateSeconds=Math.max(0,finite(config.trackingRateSeconds,.18));this._azTrackRate=0;this._elTrackRate=0;this._azDemand=0;this._elDemand=0;
    this.optics={blurArcsec:0,diffractionArcsec:0,defocusArcsec:0,collimationArcsec:0,
      throughput:1,collectionRatio:1,displayGain:1,recommendedExposure:0,tint:[1,1,1],blocked:false,reason:'',
      mainCoverClosed:false,solarApertureActive:false,effectiveShutterOpen:false,
      apertureM:this.apertureM,incidentWatts:0,heatRejectedWatts:0,
      focusTargetMm:0,focusErrorMm:0,sunSeparationRad:Math.PI};
    this.update(0);
  }
  /** Set a station-frame unit direction; no motor position is teleported to the command. */
  point(direction,distanceKm=Infinity) {
    const len=Math.hypot(direction.x,direction.y,direction.z);
    if(!Number.isFinite(len)||len<1e-12)return false;
    this.targetDirection.copy(direction).multiplyScalar(1/len);
    const az=Math.hypot(direction.x,direction.z)<1e-10?this.actualAz:Math.atan2(-direction.x,-direction.z);
    let desired=this.actualAz+wrap(az-this.actualAz);
    // Choose the nearest equivalent angle that does not wind the service loop past its hard stops.
    if(desired<this.minAz&&desired+TAU<=this.maxAz)desired+=TAU;
    if(desired>this.maxAz&&desired-TAU>=this.minAz)desired-=TAU;
    const el=Math.asin(clamp(direction.y/len,-1,1));
    this._limitBlocked=desired<this.minAz||desired>this.maxAz||el<this.minEl||el>this.maxEl;
    this.commandedAz=clamp(desired,this.minAz,this.maxAz);this.commandedEl=clamp(el,this.minEl,this.maxEl);
    if(this._mode!=='tracking')this._newTarget=true;
    this._mode='tracking';this._targetChanged=true;
    this.targetDistanceKm=distanceKm>0&&Number.isFinite(distanceKm)?distanceKm:Infinity;
    // A paused mechanism must still describe the NEW command, not report its previous target
    // as acquired until the next nonzero physics step. No motor/optical pose is changed here.
    this.trackingErrorRad=Math.acos(clamp(this.direction.dot(this.targetDirection),-1,1));
    this.state=this._blocked||this._limitBlocked?'blocked':this.trackingErrorRad<.02*DEG?'tracking':'slewing';
    return true;
  }
  /** Rates are physical rad/s, normally derived from held keys or a joystick. */
  manual(azRate,elRate) {
    this._mode='manual';this._newTarget=true;this._limitBlocked=false;
    this._manualAz=clamp(finite(azRate,0),-this.maxSpeed,this.maxSpeed);
    this._manualEl=clamp(finite(elRate,0),-this.maxSpeed,this.maxSpeed);
    this.commandedAz=this.actualAz;this.commandedEl=this.actualEl;
  }
  park() {
    this._mode='park';this._newTarget=true;this._limitBlocked=false;
    this.commandedAz=clamp(0,this.minAz,this.maxAz);this.commandedEl=clamp(0,this.minEl,this.maxEl);
  }
  setBlocked(blocked,reason='obstruction') {
    this._blocked=!!blocked;this._blockReason=this._blocked?reason:'';
    // A collision interlock holds the mechanism in place; it is not a normal slewing manoeuvre.
    if(this._blocked){this.azVelocity=0;this.elVelocity=0;this._azDemand=0;this._elDemand=0;}
  }
  setSunDirection(direction) {
    const len=direction?Math.hypot(direction.x,direction.y,direction.z):0;
    this._sunKnown=Number.isFinite(len)&&len>1e-12;
    if(this._sunKnown)this.sunDirection.copy(direction).multiplyScalar(1/len);
  }
  /** Actual optical-axis range, resolved against the current Earth/Moon ray, not a catalogue label. */
  setOpticalRange(distanceKm) {
    this.targetDistanceKm=distanceKm>0&&Number.isFinite(distanceKm)?distanceKm:Infinity;
    this._updateOptics();
  }
  /** Explicit autofocus command; selecting/zooming a target alone never changes focus. */
  focusAt(distanceKm=this.targetDistanceKm) {
    this.focusMm=clamp(this._focusFor(distanceKm),-2,30);return this.focusMm;
  }
  _focusFor(distanceKm) {
    const distanceM=distanceKm*1000,f=this.focalLengthM;
    return Number.isFinite(distanceM)&&distanceM>f?1000*f*f/(distanceM-f):0;
  }
  setOptics(settings={}) {
    if('focusMm' in settings)this.focusMm=clamp(finite(settings.focusMm,0),-2,30);
    if('mirrorXArcsec' in settings)this.mirrorXArcsec=clamp(finite(settings.mirrorXArcsec,0),-120,120);
    if('mirrorYArcsec' in settings)this.mirrorYArcsec=clamp(finite(settings.mirrorYArcsec,0),-120,120);
    if('filter' in settings&&['clear','nd','solar-white'].includes(settings.filter))this.filter=settings.filter;
    if('shutterOpen' in settings)this.shutterOpen=!!settings.shutterOpen;
    if('solarMode' in settings)this.solarMode=!!settings.solarMode;
    if('exposure' in settings)this.exposure=clamp(finite(settings.exposure,0),-12,24);
  }
  _axis(position,velocity,target,targetRate,h,demand,min=-Infinity,max=Infinity,margin=0) {
    // Velocity demand has a braking envelope; changing targets can overshoot physically, but never snap.
    const error=target-position;
    const correction=Math.sign(error)*Math.min(Math.abs(error)*3,Math.sqrt(2*this.maxAcceleration*Math.abs(error)));
    let wanted=clamp(targetRate+correction,-this.maxSpeed,this.maxSpeed);
    if(demand!==undefined&&this.trackingRateSeconds>0)wanted=demand+(wanted-demand)*-Math.expm1(-h/(this.trackingRateSeconds*.45));
    // Filtering must never delay the joint's immediate braking envelope.
    wanted=clamp(wanted,-Math.sqrt(2*this.maxAcceleration*Math.max(0,position-min-margin)),Math.sqrt(2*this.maxAcceleration*Math.max(0,max-position-margin)));
    this._axisDemand=wanted;
    const next=velocity+clamp(wanted-velocity,-this.maxAcceleration*h,this.maxAcceleration*h);
    // Results are scalar scratch fields so the hot loop needs no arrays or objects.
    this._axisPosition=position+(velocity+next)*.5*h;this._axisVelocity=next;
    if(Math.abs(error)<1e-10&&Math.abs(velocity)<=this.maxAcceleration*h&&Math.abs(targetRate)<1e-10){
      this._axisPosition=target;this._axisVelocity=0;
    }
  }
  update(dt) {
    const elapsed=clamp(finite(dt,0),0,60);
    let azRate=0,elRate=0;
    if(this._mode==='tracking'&&this._targetChanged&&!this._newTarget&&elapsed>0){
      azRate=clamp((this.commandedAz-this._previousCommandAz)/elapsed,-this.maxSpeed,this.maxSpeed);
      elRate=clamp((this.commandedEl-this._previousCommandEl)/elapsed,-this.maxSpeed,this.maxSpeed);
    }
    // Sampled ephemerides otherwise alternate a large one-frame feed-forward pulse
    // with zero. Filter the physical rate demand, retaining the real position error,
    // joint limits, acceleration bound and immediate collision interlocks.
    if(this._mode!=='tracking'||this._newTarget){this._azTrackRate=0;this._elTrackRate=0;}
    else if(elapsed>0){
      const alpha=this.trackingRateSeconds>0?-Math.expm1(-elapsed/this.trackingRateSeconds):1;
      this._azTrackRate+=(azRate-this._azTrackRate)*alpha;this._elTrackRate+=(elRate-this._elTrackRate)*alpha;
    }
    azRate=this._azTrackRate;elRate=this._elTrackRate;
    this._previousCommandAz=this.commandedAz;this._previousCommandEl=this.commandedEl;
    this._targetChanged=false;this._newTarget=false;
    const targetSun=this._mode==='tracking'&&this._sunKnown&&this.targetDirection.dot(this.sunDirection)>Math.cos(this.sunAvoidanceRad);
    {
      const steps=Math.max(1,Math.ceil(elapsed/(1/120))),h=elapsed/steps;
      const azMargin=Math.min(this.maxSpeed/30,(this.maxAz-this.minAz)*.05);
      const elMargin=Math.min(this.maxSpeed/30,(this.maxEl-this.minEl)*.05);
      const targetAz=clamp(this.commandedAz,this.minAz+azMargin,this.maxAz-azMargin);
      const targetEl=clamp(this.commandedEl,this.minEl+elMargin,this.maxEl-elMargin);
      for(let i=0;i<steps;i++){
        const cosine=this._sunKnown?this.sunDirection.x*(-Math.sin(this.actualAz)*Math.cos(this.actualEl))+this.sunDirection.y*Math.sin(this.actualEl)+this.sunDirection.z*(-Math.cos(this.actualAz)*Math.cos(this.actualEl)):-1;
        const separation=Math.acos(clamp(cosine,-1,1));
        // Keep the full two-axis stopping envelope for slews/manual control. Once the target
        // is actually acquired, its bounded low tracking rate needs its actual stopping arc,
        // not the maximum slew speed forever (which permanently hid Venus7..10deg from Sun).
        const speed=Math.abs(this.azVelocity)+Math.abs(this.elVelocity);
        const fineTracking=this._mode==='tracking'&&!this._limitBlocked
          &&Math.abs(this.actualAz-this.commandedAz)<.05*DEG&&Math.abs(this.actualEl-this.commandedEl)<.05*DEG&&speed<.5*DEG;
        const stoppingArc=.5*speed*Math.max(Math.abs(this.azVelocity),Math.abs(this.elVelocity))/this.maxAcceleration;
        // Retain the2deg reserve for shutter/cover closure and station-frame Sun motion.
        const margin=fineTracking?stoppingArc+2*DEG:this.maxSpeed*this.maxSpeed/this.maxAcceleration+2*DEG;
        const guardAngle=this.sunAvoidanceRad+margin,hysteresis=fineTracking?.25*DEG:2*DEG;
        this._sunGuard=this._sunKnown&&separation<guardAngle+(this._sunGuard?hysteresis:0);
        this._mechanismHold=(this.solarMode||targetSun||this._sunGuard)&&this.mechanisms.cover.position<.99999;
        if(this._blocked){this.azVelocity=0;this.elVelocity=0;this._azDemand=0;this._elDemand=0;}
        else if(this._mechanismHold){
          this._azDemand=0;this._elDemand=0;
          this._axis(this.actualAz,this.azVelocity,this.actualAz,0,h);this.actualAz=this._axisPosition;this.azVelocity=this._axisVelocity;
          this._axis(this.actualEl,this.elVelocity,this.actualEl,0,h);this.actualEl=this._axisPosition;this.elVelocity=this._axisVelocity;
        }else if(this._mode==='manual'){
          this._azDemand=this.azVelocity;this._elDemand=this.elVelocity;
          // Begin braking a few servo periods before the hard stop, allowing for sampled control latency.
          const azDemand=clamp(this._manualAz,-Math.sqrt(2*this.maxAcceleration*Math.max(0,this.actualAz-this.minAz-azMargin)),Math.sqrt(2*this.maxAcceleration*Math.max(0,this.maxAz-this.actualAz-azMargin)));
          const elDemand=clamp(this._manualEl,-Math.sqrt(2*this.maxAcceleration*Math.max(0,this.actualEl-this.minEl-elMargin)),Math.sqrt(2*this.maxAcceleration*Math.max(0,this.maxEl-this.actualEl-elMargin)));
          this._axis(this.actualAz,this.azVelocity,this.actualAz,azDemand,h);
          this.actualAz=this._axisPosition;this.azVelocity=this._axisVelocity;
          this._axis(this.actualEl,this.elVelocity,this.actualEl,elDemand,h);
          this.actualEl=this._axisPosition;this.elVelocity=this._axisVelocity;
        }else{
          this._axis(this.actualAz,this.azVelocity,targetAz,azRate,h,this._mode==='tracking'?this._azDemand:undefined,this.minAz,this.maxAz,azMargin);
          this.actualAz=this._axisPosition;this.azVelocity=this._axisVelocity;this._azDemand=this._axisDemand;
          this._axis(this.actualEl,this.elVelocity,targetEl,elRate,h,this._mode==='tracking'?this._elDemand:undefined,this.minEl,this.maxEl,elMargin);
          this.actualEl=this._axisPosition;this.elVelocity=this._axisVelocity;this._elDemand=this._axisDemand;
        }
        if(this.actualAz<this.minAz||this.actualAz>this.maxAz){this.actualAz=clamp(this.actualAz,this.minAz,this.maxAz);this.azVelocity=0;}
        if(this.actualEl<this.minEl||this.actualEl>this.maxEl){this.actualEl=clamp(this.actualEl,this.minEl,this.maxEl);this.elVelocity=0;}
        this.quaternion.setFromAxisAngle(this._y,this.actualAz).multiply(this._q.setFromAxisAngle(this._x,this.actualEl));
        this.direction.set(0,0,-1).applyQuaternion(this.quaternion);
        // Interleave protection and motor integration so a large simulation step cannot slew
        // through the Sun before updating a slowly closing entrance mechanism.
        this._updateMechanisms(h,targetSun||this._sunGuard);
      }
    }
    this.quaternion.setFromAxisAngle(this._y,this.actualAz).multiply(this._q.setFromAxisAngle(this._x,this.actualEl));
    this.direction.set(0,0,-1).applyQuaternion(this.quaternion);
    this.opticalQuaternion.copy(this.quaternion)
      .multiply(this._trim.setFromAxisAngle(this._y,2*this.actualMirrorYArcsec*ARCSEC))
      .multiply(this._trim.setFromAxisAngle(this._x,2*this.actualMirrorXArcsec*ARCSEC));
    this.opticalDirection.set(0,0,-1).applyQuaternion(this.opticalQuaternion);
    this.trackingErrorRad=this._mode==='tracking'?Math.acos(clamp(this.direction.dot(this.targetDirection),-1,1)):
      Math.hypot(this.commandedAz-this.actualAz,this.commandedEl-this.actualEl);
    const settled=Math.abs(this.azVelocity)+Math.abs(this.elVelocity)<1e-6&&this.trackingErrorRad<1e-5;
    this.state=this._blocked||this._limitBlocked?'blocked':this._mode==='manual'?'manual':this._mode==='park'&&settled?'parked':this._mode==='tracking'&&this.trackingErrorRad<.02*DEG?'tracking':'slewing';
    this._updateOptics();return this;
  }
  _updateMechanisms(dt,targetSun) {
    const m=this.mechanisms;
    if(this.filter!==this._filterCommand){
      this._filterCommand=this.filter;this._filterIndex=this.filter==='nd'?1:this.filter==='solar-white'?2:0;
      m.filter.command(m.filter.position+wrap(this._filterIndex*TAU/3-m.filter.position));
    }
    m.focus.command(this.focusMm);m.mirrorX.command(this.mirrorXArcsec);m.mirrorY.command(this.mirrorYArcsec);
    const nearSun=this._sunKnown&&this.direction.dot(this.sunDirection)>Math.cos(this.sunAvoidanceRad);
    const protectedCover=this.solarMode||nearSun||targetSun||(this._mode==='park'&&!this.opticalEnabled);
    const steps=Math.max(1,Math.ceil(dt/(1/120))),h=dt/steps;
    for(let i=0;i<steps;i++){
      const filterAligned=Math.abs(m.filter.position-m.filter.target)<1e-5&&Math.abs(m.filter.velocity)<1e-5;
      const coverReady=!m.cover.moving&&(protectedCover?m.cover.position>.99999:m.cover.position<.00001);
      const solarWanted=this.solarMode&&this.filter==='solar-white'&&filterAligned&&m.cover.position>.99999&&!m.cover.moving;
      const solarReady=!m.solarStop.moving&&(solarWanted?m.solarStop.position>.99999:m.solarStop.position<.00001);
      const allowOpen=this.shutterOpen&&!(this.independentOptics?!this.opticalEnabled:this._blocked)&&(this._mode!=='park'||this.opticalEnabled)&&filterAligned&&coverReady&&solarReady
        &&(!nearSun||solarWanted)&&(!this._sunGuard||solarWanted)&&(!this.solarMode||solarWanted)&&!(!this.solarMode&&this.filter==='solar-white');
      m.shutter.command(allowOpen?1:0);
      m.shutter.step(h);
      // Optical train movement occurs behind an actually closed internal shutter.
      if(m.shutter.position<.001){
        m.cover.command(protectedCover?1:0);m.cover.step(h);
        m.filter.step(h);m.solarStop.command(solarWanted?1:0);m.solarStop.step(h);
      }
      m.focus.step(h);m.mirrorX.step(h);m.mirrorY.step(h);
    }
    this.actualFocusMm=m.focus.position;this.actualMirrorXArcsec=m.mirrorX.position;this.actualMirrorYArcsec=m.mirrorY.position;
    this.actualFilter=Math.abs(m.filter.position-m.filter.target)<1e-5&&Math.abs(m.filter.velocity)<1e-5?this._filterCommand:'transition';
    m.status=(this._mode==='park'&&!this.opticalEnabled)?'parked':m.cover.moving?'cover':this.actualFilter==='transition'?'filter':m.solarStop.moving?'solar-stop':m.shutter.moving?'shutter':'ready';
  }
  _updateOptics() {
    const o=this.optics;
    o.sunSeparationRad=this._sunKnown?Math.acos(clamp(this.opticalDirection.dot(this.sunDirection),-1,1)):Math.PI;
    const nearSun=this._sunKnown&&o.sunSeparationRad<this.sunAvoidanceRad;
    const solarGuard=nearSun||this._sunGuard;
    const m=this.mechanisms,solarReady=this.solarMode&&this.actualFilter==='solar-white'&&m.cover.position>.999&&m.solarStop.position>.999;
    o.mainCoverClosed=m.cover.position>.999;
    o.solarApertureActive=solarReady;
    o.apertureM=this.solarMode?this.solarApertureM:this.apertureM;
    // The thermal entrance area follows hardware, not the requested imaging mode. The cover
    // fractional stroke is a conservative open-area proxy; its actual petal projection is nonlinear.
    const openMainFraction=Math.max(0,1-m.cover.position);
    const solarFraction=m.solarStop.position;
    o.actualEntranceAreaM2=Math.PI*.25*(this.apertureM*this.apertureM*openMainFraction+this.solarApertureM*this.solarApertureM*solarFraction);
    o.actualEntranceEquivalentM=Math.sqrt(4*o.actualEntranceAreaM2/Math.PI);
    const mechanicalReady=(this.solarMode?solarReady:m.cover.position<.001&&m.solarStop.position<.001)&&this.actualFilter!=='transition'&&m.shutter.position>.999;
    o.blocked=!this.shutterOpen||(this.independentOptics?!this.opticalEnabled:this._blocked)||(this._mode==='park'&&!this.opticalEnabled)||(this.solarMode&&!solarReady)||(solarGuard&&!solarReady)||(!this.solarMode&&this.filter==='solar-white')||!mechanicalReady;
    o.reason=!this.shutterOpen?'shutter':(this.independentOptics?!this.opticalEnabled:this._blocked)?this._blockReason:(this._mode==='park'&&!this.opticalEnabled)?'parked':this.solarMode&&!solarReady?'solar-filter':solarGuard&&!solarReady?'sun-interlock':!this.solarMode&&this.filter==='solar-white'?'solar-mode':!mechanicalReady?'mechanism-moving':'';
    o.effectiveShutterOpen=!o.blocked;
    o.focusTargetMm=this._focusFor(this.targetDistanceKm);o.focusErrorMm=this.actualFocusMm-o.focusTargetMm;
    o.diffractionArcsec=1.22*550e-9/o.apertureM/ARCSEC;
    o.defocusArcsec=o.apertureM*Math.abs(o.focusErrorMm)*.001/(this.focalLengthM*this.focalLengthM)/ARCSEC;
    o.collimationArcsec=Math.hypot(this.actualMirrorXArcsec,this.actualMirrorYArcsec)*.08;
    // Blur is a bounded PSF proxy combining Rayleigh width, defocus cone and collimation error.
    o.blurArcsec=Math.hypot(o.diffractionArcsec,o.defocusArcsec,o.collimationArcsec);
    o.throughput=o.blocked?0:this.actualFilter==='solar-white'?1e-5:this.actualFilter==='nd'?.082:.82;
    // At the same effective focal length an entrance stop also reduces focal-plane irradiance.
    o.collectionRatio=(o.apertureM/this.apertureM)**2;
    const nominalTransmission=this.filter==='solar-white'?1e-5:this.filter==='nd'?.082:.82;
    o.recommendedExposure=Math.log2(.82/(nominalTransmission*o.collectionRatio));
    o.displayGain=o.throughput*o.collectionRatio*2**this.exposure;
    o.tint[0]=1;o.tint[1]=1;o.tint[2]=1; // White-light solar viewing is not simulated H-alpha.
    const cosine=this._sunKnown?Math.max(0,this.opticalDirection.dot(this.sunDirection)):0;
    o.incidentWatts=this.solarIrradiance*o.actualEntranceAreaM2*cosine;
    o.heatRejectedWatts=solarReady?o.incidentWatts*.999:0;
  }
}
