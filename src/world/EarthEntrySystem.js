import {Vector3} from 'three';
import {EarthEntryModel,ENTRY_POLICY} from './EarthEntryModel.js';
import {EarthAirFrame} from './EarthAirFrame.js';
import {standardAtmosphere} from './StandardAtmosphere.js';

/** Accepted body endpoints only: not the camera or RK trials. All current actors
 * lack landing protection. Destruction ends this bounded scene; debris/ablation
 * and future TPS modules are separate. Geometry, mass and orbit are not rewritten. */
export class EarthEntrySystem{
 constructor(app){this.app=app;this.actors=new Map();this.air=new EarthAirFrame(app.time.epochMs);this.terminal=false;this.hasHotActors=false;this.summary={};this._r=new Vector3();this._v=new Vector3();this._omega=new Vector3();this._airVelocity=new Vector3();this._sample={};}
 _record(key,name,kind,radius,object,time){let r=this.actors.get(key);if(!r){r={key,name,kind,object,model:new EarthEntryModel({kind,time,noseRadiusM:radius}),lastPosition:new Vector3(),sampled:false,heatingShown:false,materials:null};this.actors.set(key,r);}return r;}
 _warm(record){
  const m=record.model;if(!record.object||m.temperatureK<450)return;
  if(!record.materials){
   // One-time transition allocation, not a per-frame clone. Optical glow only;
   // no new geometry or collision-registry exemption is introduced.
   record.materials=[];const clones=new Map();record.object.traverse(o=>{if(!o.material)return;const convert=source=>{if(!source?.isMeshStandardMaterial||source.transparent)return source;let c=clones.get(source);if(!c){c=source.clone();c.emissive.setHex(0xff4108);clones.set(source,c);record.materials.push(c);}return c;};o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);});
  }
  const intensity=Math.min(8,Math.max(0,(m.temperatureK-450)/70));for(let i=0;i<record.materials.length;i++)record.materials[i].emissiveIntensity=intensity;
 }
 _fail(record,error=null){
  this.terminal=true;record.model.writeState(this.summary);this.summary.actor=record.name;this.summary.error=error?String(error.message||error):null;this.summary.sceneEnded=true;
  const a=this.app,c=a.pilotContext;if(c&&record.key===c.flight.vehicle&&record.model.destroyed)c.flight.destroyForAtmosphere(record.model);
  if(c)c.driver.abortAdvance('Атмосферный вход завершён');else a.time.setPaused(true);a.input.endFrame();a.player.state.entryDestroyed=true;
  a.hud.notify(error?'Расчёт входа приостановлен: уменьшите ускорение времени перед входом в атмосферу.':record.name+': разрушение при входе в атмосферу. Теплозащиты нет.');a.events.emit('atmosphere:entry-ended',this.summary);
 }
 _sampleBody(record,r,v,time){
  const m=record.model,height=r.length()-6371;if(time<m.time){if(height>ENTRY_POLICY.topKm&&m.heatLoadJm2===0)m.rebaseColdClock(time);else{this._fail(record,new Error('Hot entry clock cannot rewind'));return;}}
  let speed=0,density=0;if(height<=ENTRY_POLICY.topKm&&height>ENTRY_POLICY.unprotectedLimitKm){this.air.angularVelocityAt(time,this._omega);this._airVelocity.crossVectors(this._omega,r);speed=this._v.copy(v).sub(this._airVelocity).length()*1000;density=standardAtmosphere(height,this._sample).densityKgM3;}
  try{m.advanceTo(time,height,speed,density);}catch(e){this._fail(record,e);return;}record.lastPosition.copy(r);record.sampled=true;this._warm(record);if(m.heatLoadJm2>0||m.fluxWm2>0)this.hasHotActors=true;if(m.destroyed){this._fail(record);return;}
  if(m.fluxWm2>1000&&!record.heatingShown&&record.kind!=='craft'){record.heatingShown=true;this.app.hud.notify(record.name+': атмосферный нагрев. Для входа нужна теплозащита.');}
 }
 _worldObject(key,name,radius,object,time){const a=this.app,r=this._r;object.getWorldPosition(r).multiplyScalar(.001);a.universe.renderToEci(r,r);const rec=this._record(key,name,'craft',radius,object,time),dt=time-rec.model.time;if(rec.sampled&&dt>0&&dt<=2)this._v.copy(r).sub(rec.lastPosition).multiplyScalar(1/dt);else this._v.copy(a.orbit.velocityEci);this._sampleBody(rec,r,this._v,time);}
 update(){
  const a=this.app,t=a.time.sim;if(this.terminal){a.time.setPaused(true);return;}this.hasHotActors=false;const station=this._record(a.station,'Станция «Аврора»','station',10,a.station,t);this._sampleBody(station,a.orbit.positionEci,a.orbit.velocityEci,t);if(this.terminal)return;
  const c=a.pilotContext;if(c){const v=c.flight.vehicle,rec=this._record(v,'Корабль','craft',1.5,a.pilotScenario?.hardware||c.view.object,v.time);c.entry=rec.model;this._sampleBody(rec,v.r,v.v,v.time);if(this.terminal)return;}
  else if(a.player.state.mode==='eva'){const rec=this._record(a.player,'Космонавт','suit',.25,null,t),r=this._r;a.universe.stationToRender(a.player.hip||a.player.position,r).multiplyScalar(.001);a.universe.renderToEci(r,r);const dt=t-rec.model.time;if(rec.sampled&&dt>0&&dt<=2)this._v.copy(r).sub(rec.lastPosition).multiplyScalar(1/dt);else this._v.copy(a.orbit.velocityEci);this._sampleBody(rec,r,this._v,t);if(this.terminal)return;}
  for(let i=0;i<(a.ships?.ships.length||0);i++){const ship=a.ships.ships[i];if(ship.state==='idle'||ship.state==='gone')continue;this._worldObject(ship,ship.name,Math.max(.1,Math.min(20,ship.boundRadius||1.5)),ship.group,t);if(this.terminal)return;}
 }
 dispose(){for(const rec of this.actors.values())if(rec.materials)for(const mat of rec.materials)mat.dispose();this.actors.clear();}
}
