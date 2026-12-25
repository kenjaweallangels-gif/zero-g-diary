import * as THREE from 'three';
import { Ephemeris, PLANETS, BODY_DATA, ttFromUtcDays } from '../core/Ephemeris.js';
import { bodyBlocksRay } from './TargetAccess.js';
import {PARSEC_KM,LIGHT_YEAR_KM,formatObservationDistance} from './ObservationDistance.js';

const D = Math.PI/180, observer = new THREE.Vector3(), normal = new THREE.Vector3(), sight = new THREE.Vector3();
const centre = new THREE.Vector3(), rangePoint=new THREE.Vector3(), BODIES=['earth','moon'];
export const CATEGORIES = { all:'Все объекты', earth:'Земля', moon:'Луна', body:'Солнечная система', star:'Звёзды', dso:'Дальний космос',
  city:'Города', country:'Страны', continent:'Материки', island:'Острова', river:'Реки', mountain:'Горы', region:'Регионы', landmark:'Ориентиры', lunar:'Лунные объекты' };
export class ObservationCatalog {
  constructor(ctx) { this.ctx=ctx; this.entries=[]; this.byId=new Map(); this.ephemeris=new Ephemeris(); this.images=[]; }
  async load() {
    const load=async name=>{const r=await fetch(this.ctx.assetUrl(name));if(!r.ok)throw new Error(`${name}: HTTP ${r.status}`);return r.json();};
    const [geo,stars,dso,images,distances]=await Promise.all([load('data/observatory.json'),load('data/sky/star_targets.json'),load('data/sky/dso.json'),load('data/sky/dso_images.json'),load('data/sky/distances.json')]);
    this.sources=geo.sources; this.images=images;
    this.entries=[{id:'sun',name:'Солнце',kind:'body',body:'sun'}, {id:'earth',name:'Земля',kind:'body',body:'earth'}, {id:'moon',name:'Луна',kind:'body',body:'moon'},
      ...PLANETS.map(id=>({id,name:BODY_DATA[id].ru,body:id,kind:'body'})),
      ...geo.entries.sort((a,b)=>a.rank-b.rank||((b.diameterKm||0)-(a.diameterKm||0))),...stars,...dso.map(e=>({...e,kind:'dso',name:e.ru||e.name||e.id,alt:`${e.id} ${e.ngc||''} ${e.name||''}`}))];
    for(const e of this.entries) {
      if(e.kind==='dso')e.distanceRecord=distances.entries[e.id]||null;
      e.search=`${e.name} ${e.alt||''} ${e.id}`.toLocaleLowerCase('ru').replaceAll('ё','е');
      if(e.ra!==undefined) {
        const ra=e.ra*D,dec=e.dec*D;
        e.direction=new THREE.Vector3(Math.cos(dec)*Math.cos(ra),Math.cos(dec)*Math.sin(ra),Math.sin(dec));
      }
      if(e.lat!==undefined) {
        const lat=e.lat*D,lon=e.lon*D;
        // THREE spherical-map convention used by both existing Earth and lunar colour maps.
        e.local=new THREE.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
      }
      this.byId.set(e.id,e);
    }
  }
  update() {
    this.ctx.universe.cameraEci(observer);
    this.ephemeris.update(ttFromUtcDays(this.ctx.orbit.daysSinceJ2000),observer);
  }
  /** World render position in km. Local maps and their actual runtime mesh rotations are authoritative. */
  point(e,out) {
    const c=this.ctx;
    if(e.local) {
      const mesh=e.body==='moon'?c.earth.moon:c.earth.earth;
      return out.copy(e.local).multiplyScalar(e.body==='moon'?1737.4:6371).applyQuaternion(mesh.quaternion).add(mesh.position).add(c.earth.group.position);
    }
    if(e.id==='sun')return c.universe.eciToRender(c.orbit.sunEci,out);
    if(e.id==='earth') return out.copy(c.orbit.earthCenterFar);
    if(e.id==='moon') return out.copy(c.earth.moon.position).add(c.earth.group.position);
    if(e.kind==='body') return c.universe.eciToRender(this.ephemeris.bodies[e.body].geo,out);
    return out.copy(e.direction).multiplyScalar(1.3e6).applyMatrix4(c.universe.frame.eciToRender);
  }
  direction(e,out,eyeKm) {
    // A star is a direction at infinity, not a point fixed to a spectator camera's origin.
    if(e.direction&&!e.local)return this.ctx.universe.eciDirToRender(e.direction,out).normalize();
    return this.point(e,out).sub(eyeKm).normalize();
  }
  /** Body ranges are to the centre; named surface anchors are to the actual rotating point. */
  distanceKm(e,eyeKm) {
    if(!e)return null;
    if(e.kind==='star')return Number.isFinite(e.distancePc)&&e.distancePc>0?e.distancePc*PARSEC_KM:null;
    if(e.kind==='dso')return e.distanceRecord?.lightYears>0?e.distanceRecord.lightYears*LIGHT_YEAR_KM:null;
    if(e.direction&&!e.local)return null;
    return this.point(e,rangePoint).distanceTo(eyeKm);
  }
  distanceLabel(e,eyeKm){return formatObservationDistance(this.distanceKm(e,eyeKm),e?.kind==='star'||e?.kind==='dso');}
  /** Opaque body horizon occlusion; labels never show through the far hemisphere or through Earth. */
  visible(e,eyeKm) {return this.occluder(e,eyeKm)==='';}
  occluder(e,eyeKm) {
    let distance=Infinity;
    if(e.direction&&!e.local)this.direction(e,sight,eyeKm);
    else {this.point(e,sight);sight.sub(eyeKm);distance=sight.length();if(!distance)return 'unknown';sight.multiplyScalar(1/distance);}
    if(e.local) {
      const mesh=e.body==='moon'?this.ctx.earth.moon:this.ctx.earth.earth;
      normal.copy(e.local).applyQuaternion(mesh.quaternion);
      if(normal.dot(sight)>=0)return e.body;
    }
    for(const name of BODIES) {
      if(e.local&&e.body===name)continue;
      centre.copy(name==='earth'?this.ctx.orbit.earthCenterFar:this.ctx.earth.moon.position);
      if(name==='moon')centre.add(this.ctx.earth.group.position);
      const radius=name==='earth'?6371:1737.4;
      if(bodyBlocksRay(eyeKm,sight,distance,centre,radius))return name;
    }
    return '';
  }
  find(query='',category='all',limit=80) {
    const text=query.toLocaleLowerCase('ru').replaceAll('ё','е').trim();
    return this.entries.filter(e=>(!text||e.search.includes(text))&&(category==='all'||e.kind===category||e.body===category)).slice(0,limit);
  }
}
