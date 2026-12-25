import {Vector3,Quaternion} from 'three';
import {standardAtmosphere} from './StandardAtmosphere.js';
import {EarthAirFrame} from './EarthAirFrame.js';
import {EARTH_RADIUS_KM as R} from '../core/constants.js';

/** Nominal ballistic drag preview. Projected enclosing-box area depends on attitude.
 * Cd2.2 is an authored constant, not identified aerodynamic hardware data. No lift,
 * aerodynamic moment, heating/material survival, winds or landing reaction is invented.
 * Every evaluation is pure with respect to physical state; scratch buffers are retained.
 */
export class EarthAerodynamics {
  constructor({epochMs,dimensionsM,cd=2.2,minimumAltitudeKm=1,surfaceGrid=null,requirePreparedSurface=true}={}){
    if(!Array.isArray(dimensionsM)||dimensionsM.length!==3||!dimensionsM.every(x=>Number.isFinite(x)&&x>0&&x<100)||!Number.isFinite(cd)||!(cd>0&&cd<=4)||!(minimumAltitudeKm>=0&&minimumAltitudeKm<10))throw new RangeError('Finite bounded aerodynamic configuration required');
    this.config=Object.freeze({dimensionsM:Object.freeze([...dimensionsM]),cd,minimumAltitudeKm,requirePreparedSurface,qualifiedHardware:false});this.surfaceGrid=surfaceGrid;this.frame=new EarthAirFrame(epochMs);
    this._air=new Vector3();this._relative=new Vector3();this._body=new Vector3();this._omega=new Vector3();this._fixed=new Vector3();this._inverse=new Quaternion();this._rotation=new Quaternion();this._atmosphere={};this._surface={};
    this.force=(r,v,q,t,out)=>this.evaluate(r,v,q,t,out);Object.freeze(this);
  }
  evaluate(r,v,attitude,time,out){
    const height=r.length()-R,c=this.config;
    out.forceEciN.set(0,0,0);out.dissipatedPowerW=0;out.heightKm=height;out.dynamicPressurePa=0;out.projectedAreaM2=0;out.densityKgM3=out.temperatureK=out.pressurePa=NaN;out.airSpeedMps=NaN;out.status='upper-atmosphere-neglected';
    if(!Number.isFinite(height)||!Number.isFinite(time))throw new RangeError('Invalid aerodynamic stage');
    if(height>1000)return out; // explicit finite model domain, not a vacuum assertion
    if(height<c.minimumAltitudeKm)throw new Error('Предел расчёта снижения: посадка и контакт с поверхностью не подтверждены.');
    if(height<10&&c.requirePreparedSurface){
      if(!this.surfaceGrid)throw new Error('Низкий полёт: участок поверхности не подготовлен.');
      this.frame.rotationAt(time,this._rotation);this._fixed.copy(r).applyQuaternion(this._inverse.copy(this._rotation).invert());this.surfaceGrid.sampleDirection(this._fixed,this._surface);
      if(!this._surface.ready)throw new Error('Низкий полёт: участок поверхности не подготовлен.');
      if(height<this._surface.heightM*.001+.05)throw new Error('Предел сближения с рельефом: физический контакт не рассчитан.');
    }
    const a=standardAtmosphere(height,this._atmosphere),omega=this.frame.angularVelocityAt(time,this._omega);
    this._air.crossVectors(omega,r);this._relative.copy(v).sub(this._air).multiplyScalar(1000);
    const speed=this._relative.length();if(!Number.isFinite(speed)||speed>15000)throw new RangeError('Air speed exceeds the15km/s ballistic preview domain');
    out.status='nominal-ballistic-preview';out.airSpeedMps=speed;out.densityKgM3=a.densityKgM3;out.temperatureK=a.temperatureK;out.pressurePa=a.pressurePa;
    if(speed<1e-9)return out;
    this._body.copy(this._relative).applyQuaternion(this._inverse.copy(attitude).invert());
    const d=c.dimensionsM,area=(Math.abs(this._body.x)*d[1]*d[2]+Math.abs(this._body.y)*d[0]*d[2]+Math.abs(this._body.z)*d[0]*d[1])/speed;
    const pressure=.5*a.densityKgM3*speed*speed,drag=pressure*c.cd*area;
    out.projectedAreaM2=area;out.dynamicPressurePa=pressure;out.forceEciN.copy(this._relative).multiplyScalar(-drag/speed);out.dissipatedPowerW=drag*speed;
    return out;
  }
}
