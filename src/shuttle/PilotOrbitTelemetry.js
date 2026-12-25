import {Vector3} from 'three';
import {stateToElements} from '../core/Astro.js';
import {MU_EARTH} from '../core/Orbit.js';
import {EARTH_RADIUS_KM} from '../core/constants.js';
const DEG=180/Math.PI,finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const ELEMENT_KEYS=Object.freeze(['a','e','i','raan','argp','nu','p','h','energy','periapsis','apoapsis','periapsisAlt','apoapsisAlt','period','E','M']);
const SHIP_KEYS=Object.freeze(['heightKm','speedKmS','radialMps','perigeeKm','apogeeKm','inclinationDeg','eccentricity','periodS','escapeSpeedKmS','specificEnergyKm2S2','c3Km2S2','vInfinityKmS','speedToEscapeMps','idealMainDeltaVMps']);
const STATION_KEYS=Object.freeze(['stationHeightKm','stationSpeedKmS','stationPerigeeKm','stationApogeeKm','stationPeriodS','stationInclinationDeg','stationRangeM','relativeSpeedMps','rangeRateMps','radialOffsetM','alongOffsetM','normalOffsetM','phaseAngleDeg','planeAngleDeg']);

/** Read-only Earth-centred OSCULATING two-body elements from the actual accepted
 * state. The vehicle still flies under its existing full force callback; these
 * elements are an instantaneous conic, not a prediction under future burns/J2.
 * Station-relative values compare both centres at the SAME accepted time.
 * Relative speed is inertial |vShip-vStation|; RTN fields are position offsets,
 * not derivatives in a rotating frame and not docking-interface errors. */
export class PilotOrbitTelemetry{
  constructor(flight,{readStationState,mu=MU_EARTH,earthRadiusKm=EARTH_RADIUS_KM}={}){
    if(!flight?.vehicle||typeof readStationState!=='function'||!Number.isFinite(mu)||mu<=0||!Number.isFinite(earthRadiusKm)||earthRadiusKm<=0)throw new RangeError('Flight, same-time station sampler and Earth constants required');
    this.flight=flight;this.readStationState=readStationState;this.mu=mu;this.earthRadiusKm=earthRadiusKm;
    this.shipPositionEciKm=new Vector3();this.shipVelocityEciKmS=new Vector3();this.stationPositionEciKm=new Vector3();this.stationVelocityEciKmS=new Vector3();
    this.shipElements={};this.stationElements={};this._r=new Vector3();this._t=new Vector3();this._n=new Vector3();this._h=new Vector3();this._dr=new Vector3();this._dv=new Vector3();
  }
  _elements(r,v,out){
    for(const k of ELEMENT_KEYS)out[k]=NaN;
    const radius=r.length(),speed=v.length();this._h.crossVectors(r,v);
    if(!(radius>0&&this._h.length()>1e-12)||!Number.isFinite(radius)||!Number.isFinite(speed)||!Number.isFinite(this._h.lengthSq()))return false;
    stateToElements(r,v,this.mu,out,this.earthRadiusKm);
    if(!Number.isFinite(out.p)||out.p<=0||!Number.isFinite(out.e)||!Number.isFinite(out.i)||!Number.isFinite(out.periapsis))return false;
    // A numerically parabolic state has neither finite apogee nor period. Do not
    // show an enormous accidental ellipse from the sign of a rounded epsilon.
    if(Math.abs(out.energy)<=64*Number.EPSILON*this.mu/radius&&Math.abs(out.e-1)<1e-12){out.apoapsis=out.apoapsisAlt=out.period=Infinity;out.a=Infinity;}
    return true;
  }
  sample(out){
    const v=this.flight.vehicle;out.valid=false;out.orbitValid=false;out.stationValid=false;out.time=v.time;out.orbitKind='unavailable';out.earthIntersection=false;
    for(const k of SHIP_KEYS)out[k]=NaN;for(const k of STATION_KEYS)out[k]=NaN;for(const k of ELEMENT_KEYS){this.shipElements[k]=NaN;this.stationElements[k]=NaN;}
    this.shipPositionEciKm.set(NaN,NaN,NaN);this.shipVelocityEciKmS.set(NaN,NaN,NaN);this.stationPositionEciKm.set(NaN,NaN,NaN);this.stationVelocityEciKmS.set(NaN,NaN,NaN);
    if(!Number.isFinite(v.time)||!Number.isFinite(this.flight.time)||Math.abs(v.time-this.flight.time)>1e-8||!finite3(v.r)||!finite3(v.v))return out;
    const radius=v.r.length(),speed=v.v.length();if(!(radius>0)||!Number.isFinite(radius)||!Number.isFinite(speed))return out;
    this.shipPositionEciKm.copy(v.r);this.shipVelocityEciKmS.copy(v.v);out.heightKm=radius-this.earthRadiusKm;out.speedKmS=speed;out.radialMps=v.r.dot(v.v)/radius*1000;
    out.escapeSpeedKmS=Math.sqrt(2*this.mu/radius);out.specificEnergyKm2S2=speed*speed/2-this.mu/radius;out.c3Km2S2=2*out.specificEnergyKm2S2;out.vInfinityKmS=out.c3Km2S2>0?Math.sqrt(out.c3Km2S2):NaN;out.speedToEscapeMps=Math.max(0,(out.escapeSpeedKmS-speed)*1000);
    // Ideal rocket-equation capability only; finite-burn steering/gravity losses
    // and reservations for return/RCS reduce usable mission delta-v.
    if(Number.isFinite(v.mainIspS)&&v.mainIspS>0&&Number.isFinite(v.massKg)&&Number.isFinite(v.dryMassKg)&&v.massKg>=v.dryMassKg&&v.dryMassKg>0)out.idealMainDeltaVMps=9.80665*v.mainIspS*Math.log(v.massKg/v.dryMassKg);
    out.valid=true;
    out.orbitValid=this._elements(v.r,v.v,this.shipElements);
    if(out.orbitValid){const e=this.shipElements;out.perigeeKm=e.periapsisAlt;out.apogeeKm=e.apoapsisAlt;out.inclinationDeg=e.i*DEG;out.eccentricity=e.e;out.periodS=e.period;out.orbitKind=e.a===Infinity?'parabolic':e.e<1?'elliptic':'hyperbolic';out.earthIntersection=e.periapsis<this.earthRadiusKm;}else out.orbitKind='radial';
    const r=this.stationPositionEciKm,w=this.stationVelocityEciKmS;
    try{this.readStationState(v.time,r,w);}catch{return out;}
    if(!finite3(r)||!finite3(w)||!this._elements(r,w,this.stationElements))return out;
    const e=this.stationElements;this._r.copy(r).normalize();this._n.crossVectors(r,w).normalize();this._t.crossVectors(this._n,this._r).normalize();this._dr.subVectors(v.r,r).multiplyScalar(1000);this._dv.subVectors(v.v,w).multiplyScalar(1000);
    out.stationHeightKm=r.length()-this.earthRadiusKm;out.stationSpeedKmS=w.length();out.stationPerigeeKm=e.periapsisAlt;out.stationApogeeKm=e.apoapsisAlt;out.stationPeriodS=e.period;out.stationInclinationDeg=e.i*DEG;
    out.stationRangeM=this._dr.length();out.relativeSpeedMps=this._dv.length();out.rangeRateMps=out.stationRangeM>1e-6?this._dr.dot(this._dv)/out.stationRangeM:NaN;
    out.radialOffsetM=this._dr.dot(this._r);out.alongOffsetM=this._dr.dot(this._t);out.normalOffsetM=this._dr.dot(this._n);out.phaseAngleDeg=Math.atan2(v.r.dot(this._t),v.r.dot(this._r))*DEG;
    out.planeAngleDeg=out.orbitValid?Math.acos(Math.max(-1,Math.min(1,this._h.crossVectors(v.r,v.v).normalize().dot(this._n))))*DEG:NaN;out.stationValid=true;return out;
  }
}
