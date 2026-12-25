import { Matrix4, Quaternion, Vector3 } from 'three';
import { gmst, moonPositionEci } from '../core/Orbit.js';
import { applyMat3, bodyRotation, planetGeocentric, PLANETS, ttFromUtcDays } from '../core/Ephemeris.js';
import { GONDOLA_LAYOUT } from '../station/ObservatoryGondolaLayout.js';

const TAU=2*Math.PI,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const MOON_RADIUS=1737.4,EARTH_RADIUS=6371;

/** Closest direction in the actual two-axis envelope, measured on the unit sphere.
 * Azimuth/elevation differences are not perpendicular great-circle distances near the poles. */
export function sectorAccess(direction,limits=GONDOLA_LAYOUT,out={}) {
  const length=Math.hypot(direction.x,direction.y,direction.z);
  if(!Number.isFinite(length)||length<1e-12){out.reachable=false;out.gapRad=NaN;return out;}
  const x=direction.x/length,y=direction.y/length,z=direction.z/length;
  const az=Math.atan2(-x,-z),el=Math.asin(clamp(y,-1,1));
  const equivalent=az+TAU*Math.round(((limits.minAz+limits.maxAz)*.5-az)/TAU);
  out.az=equivalent;out.el=el;
  out.reachable=equivalent>=limits.minAz-1e-10&&equivalent<=limits.maxAz+1e-10&&el>=limits.minEl-1e-10&&el<=limits.maxEl+1e-10;
  if(out.reachable){out.closestAz=equivalent;out.closestEl=el;out.gapRad=0;return out;}
  let bestAz=clamp(equivalent,limits.minAz,limits.maxAz);
  let a=-x*Math.sin(bestAz)-z*Math.cos(bestAz);
  for(let i=0;i<2;i++) {
    const end=i?limits.maxAz:limits.minAz;
    const candidate=-x*Math.sin(end)-z*Math.cos(end);
    if(candidate>a){a=candidate;bestAz=end;}
  }
  const optimum=Math.atan2(y,a);
  let bestEl=limits.minEl,best=a*Math.cos(bestEl)+y*Math.sin(bestEl);
  const upper=a*Math.cos(limits.maxEl)+y*Math.sin(limits.maxEl);
  if(upper>best){best=upper;bestEl=limits.maxEl;}
  if(optimum>=limits.minEl&&optimum<=limits.maxEl){best=Math.hypot(a,y);bestEl=optimum;}
  out.closestAz=bestAz;out.closestEl=bestEl;
  out.gapRad=out.reachable?0:Math.acos(clamp(best,-1,1));
  return out;
}

/** Finite target endpoint is excluded, so a planet's centre is not its own occluder. */
export function bodyBlocksRay(origin,direction,distance,centre,radius) {
  const x=centre.x-origin.x,y=centre.y-origin.y,z=centre.z-origin.z;
  const along=x*direction.x+y*direction.y+z*direction.z;
  return along>0&&along<distance-radius*.001&&Math.max(0,x*x+y*y+z*z-along*along)<radius*radius;
}

export function accessLabel(access,prediction,now,version) {
  const gap=access.gapRad*180/Math.PI;
  let text=access.reachable?'✓ В секторе':`Вне сектора · до границы ${gap<.1?'<0,1':gap.toFixed(1)}°`;
  if(access.occluder)text+=access.occluder==='earth'?' · закрыто Землёй':access.occluder==='moon'?' · закрыто Луной':' · нет направления';
  if(access.reachable&&!access.occluder)return text+' · обзор открыт';
  if(!prediction||prediction.version!==version||prediction.state==='pending')return text+' · расчёт окна…';
  if(prediction.state==='not-found')return text+' · за 2 витка окно не найдено';
  const seconds=Math.max(0,Math.ceil((prediction.windowTime-now)/15)*15);
  return text+` · окно ≈ через ${seconds>=60?`${Math.floor(seconds/60)} мин `:''}${seconds%60} с`;
}

/** Shared, lazy two-orbit prediction. Samples use the live trajectory, Earth rotation and lunar
 * orientation. At most a bounded amount of CPU work runs per frame while the list is open.
 * This forecasts sector + opaque-body visibility, not servo arrival or traffic/interlock clearance. */
export class TargetAccessForecast {
  constructor(orbit,limits=GONDOLA_LAYOUT) {
    this.orbit=orbit;this.limits=limits;this.records=new Map();this.active=[];this.focused=null;
    this.version=0;this.baseTime=-Infinity;this.cursor=0;this.samples=[];
    this._x=new Vector3();this._y=new Vector3();this._z=new Vector3();this._matrix=new Matrix4();
    this._direction=new Vector3();this._normal=new Vector3();this._point=new Vector3();this._earth=new Vector3();this._sector={};this._precession=new Quaternion();
    this._baseInverse=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-limits.baseRoll);
    for(let i=0;i<1024;i++)this.samples.push({version:0,r:new Vector3(),v:new Vector3(),s:new Vector3(),dateRotation:new Matrix4(),
      toBase:new Quaternion(),moon:new Vector3(),earthRotation:new Quaternion(),moonRotation:new Float64Array(9),
      bodyVersions:new Uint32Array(PLANETS.length),bodies:PLANETS.map(()=>new Vector3())});
  }
  _record(entry) {
    let r=this.records.get(entry.id);
    if(!r){r={entry,version:-1,index:0,state:'pending',windowTime:null};this.records.set(entry.id,r);}
    return r;
  }
  setEntries(entries) {this.active.length=0;for(const entry of entries)this.active.push(this._record(entry));this.cursor=0;}
  focus(entry) {this.focused=entry?this._record(entry):null;}
  prepare() {
    const now=this.orbit.simTime||0,trajectory=this.orbit.maneuver?.segments.length||0;
    if(now<this.baseTime||now-this.baseTime>=60||trajectory!==this._trajectory) {
      this.baseTime=now;this._trajectory=trajectory;this.version++;this.cursor=0;
      this.horizonSeconds=Math.min(15000,2*this.orbit.periodSec);
      this.stepSeconds=Math.max(15,this.horizonSeconds/1023);this.count=Math.ceil(this.horizonSeconds/this.stepSeconds)+1;
    }
  }
  _sample(index) {
    const s=this.samples[index];if(s.version===this.version)return s;
    s.time=this.baseTime+Math.min(this.horizonSeconds,index*this.stepSeconds);
    this.orbit.computeState(s.time,s);
    this._y.copy(s.r).normalize();this._x.copy(s.v).addScaledVector(this._y,-s.v.dot(this._y)).normalize();
    this._z.crossVectors(this._x,this._y);this._matrix.makeBasis(this._x,this._y,this._z).transpose();
    s.toBase.setFromRotationMatrix(this._matrix).premultiply(this._baseInverse);
    if(this.orbit.ephemeris)this.orbit.ephemeris.moonPositionEci(s.time,s.moon);else moonPositionEci(s.n,s.moon);
    // Reuse a quaternion for precession; no scene object or live orbit state is changed.
    this._precession.setFromRotationMatrix(s.dateRotation);
    s.earthRotation.setFromAxisAngle(this._z.set(0,0,1),gmst(s.n)).premultiply(this._precession);
    bodyRotation('moon',ttFromUtcDays(s.n),s.moonRotation);
    s.version=this.version;return s;
  }
  available(entry,s) {
    const d=this._direction,n=this._normal,p=this._point;let distance=Infinity;
    if(entry.direction)d.copy(entry.direction);
    else {
      if(entry.local) {
        // Mesh local (x,north,-east) -> body fixed (x,east,north).
        n.set(entry.local.x,-entry.local.z,entry.local.y);
        if(entry.body==='moon'){applyMat3(s.moonRotation,n);p.copy(n).multiplyScalar(MOON_RADIUS).add(s.moon);}
        else {n.applyQuaternion(s.earthRotation);p.copy(n).multiplyScalar(EARTH_RADIUS);}
      }else if(entry.id==='earth')p.set(0,0,0);
      else if(entry.id==='moon')p.copy(s.moon);
      else if(entry.id==='sun')p.copy(s.s).multiplyScalar(s.sunDistanceKm);
      else {
        const i=PLANETS.indexOf(entry.body);if(i<0)return false;
        if(s.bodyVersions[i]!==this.version){planetGeocentric(entry.body,ttFromUtcDays(s.n),s.bodies[i]);s.bodyVersions[i]=this.version;}
        p.copy(s.bodies[i]);
      }
      d.subVectors(p,s.r);distance=d.length();if(distance<1e-9)return false;d.multiplyScalar(1/distance);
      if(entry.local&&n.dot(d)>=0)return false;
    }
    if(!(entry.local&&entry.body==='earth')&&bodyBlocksRay(s.r,d,distance,this._earth,EARTH_RADIUS))return false;
    if(!(entry.local&&entry.body==='moon')&&bodyBlocksRay(s.r,d,distance,s.moon,MOON_RADIUS))return false;
    d.applyQuaternion(s.toBase);
    return sectorAccess(d,this.limits,this._sector).reachable;
  }
  /** Returns a cached receipt; time is simulation seconds, independent of pause/playback rate. */
  result(entry) {return this.records.get(entry.id);}
  pump(budgetMs=1.5,includeList=true) {
    this.prepare();const now=this.orbit.simTime||0,end=performance.now()+budgetMs;
    const count=(includeList?this.active.length:0)+(this.focused?1:0);if(!count)return;
    let probes=0,idle=0;
    while(probes<1200&&performance.now()<end&&idle<count) {
      const slot=this.cursor++%count,r=includeList&&slot<this.active.length?this.active[slot]:this.focused;
      if(r.version!==this.version||(r.state==='found'&&r.windowTime<now-this.stepSeconds)){
        r.version=this.version;r.state='pending';r.index=Math.max(0,Math.ceil((now-this.baseTime)/this.stepSeconds));r.windowTime=null;
      }
      if(r.state!=='pending'){idle++;continue;}idle=0;
      for(let k=0;k<8&&r.index<this.count;k++,r.index++) {
        const s=this._sample(r.index);probes++;
        if(this.available(r.entry,s)){r.state='found';r.windowTime=s.time;break;}
      }
      if(r.index>=this.count)r.state='not-found';
    }
  }
}
