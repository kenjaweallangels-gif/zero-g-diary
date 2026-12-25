import {roomLightFixtureCount} from '../RoomLightingLayout.js';
import {CommonRoomLightsModel} from './CommonRoomLightsModel.js';

/** Contextual crew controls for existing diffusers. New room circuits use the
 * same authored LED assumptions and finite VECTOR bus as MERIDIAN, not new wall hardware. */
export class RoomLightsSystem{
 constructor(ctx,interior){
  this.ctx=ctx;this.interior=interior;this.rooms=new Map();this.owned=[];this.noSupply={supplyPower:false};
  const bus=interior.vectorSystems?.model;
  for(const zone of interior.zones){
   const quarter=interior.quarters?.rooms.find(r=>r.zone===zone);
   if(zone===interior.commonLights?.zone){this.rooms.set(zone.id,{zone,existing:interior.commonLights.model});continue;}
   if(quarter){this.rooms.set(zone.id,{zone,quarter:interior.quarters.model.rooms[quarter.index??interior.quarters.rooms.indexOf(quarter)]});continue;}
   const model=new CommonRoomLightsModel({fixtureCount:roomLightFixtureCount(zone.id)});
   model.supplyPower=bus?.busLive===true;
   this.rooms.set(zone.id,{zone,model,disconnect:bus?.connectConsumer(`room-lights:${zone.id}`,model),glows:[],surfaces:[],environment:[]});
  }
 }
 registerExternal(zone,model){
  if(this.rooms.has(zone.id)||model.fixtureCount!==roomLightFixtureCount(zone.id)||model.fixtureCount!==zone.lampCount)throw new Error('Invalid external room-light circuit');
  this.rooms.set(zone.id,{zone,model,external:true});
 }
 afterMaterials(){
  for(const r of this.rooms.values()){
   if(!r.model||r.external)continue;
   const seen=new Set(),copies=new Map();
   r.zone.group.traverse(mesh=>{
    if(!mesh.isMesh)return;const bucket=mesh.userData.interiorBucket||'';
    if(bucket.startsWith('egress:'))return;
    const lamp=bucket.endsWith('roomLight');
    const surface=this.interior.lite&&/^(?:[^:]+:)?(?:paint|equip|metal|plant|cloth|clothFine)$/.test(bucket);
    const bind=original=>{
     let material=original;
     if(lamp||surface){if(!copies.has(original)){const clone=original.clone();clone.onBeforeCompile=original.onBeforeCompile;clone.customProgramCacheKey=original.customProgramCacheKey;copies.set(original,clone);this.owned.push(clone);}material=copies.get(original);}
     if(!seen.has(material)){seen.add(material);if(lamp)r.glows.push({material,color:material.color.clone()});else if(surface)r.surfaces.push({material,color:material.color.clone()});else if(material.envMap)r.environment.push({material,base:material.envMapIntensity});}
     return material;
    };
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(bind):bind(mesh.material);
   });
  }
  this.update(0,this.ctx);
 }
 current(){return this.ctx.mode==='play'&&this.ctx.player?.state.mode==='iva'?this.rooms.get(this.ctx.player.iva.zone?.id):null;}
 mode(r){return r.quarter?r.quarter.lightMode:(r.model||r.existing).selector.target;}
 command(){const r=this.current();if(!r||this.ctx.player.state.sequence||this.ctx.time.paused||this.ctx.time.rate>10)return false;if(r.quarter)r.quarter.lightMode=(r.quarter.lightMode+1)%3;else(r.model||r.existing).command();this.ctx.audio?.play?.('click');return true;}
 update(dt,ctx){
  for(const r of this.rooms.values()){
   if(!r.model||r.external)continue;if(!r.disconnect)r.model.update(ctx.time?.paused||ctx.time?.rate>10?0:Math.max(0,dt||0),this.noSupply);
   const f=r.model.outputFraction;r.zone.lightIntensity=f;
   for(let i=0;i<r.glows.length;i++){const p=r.glows[i];p.material.color.copy(p.color).multiplyScalar(f);}
   for(let i=0;i<r.surfaces.length;i++){const p=r.surfaces[i];p.material.color.copy(p.color).multiplyScalar(.06+.94*f);}
   for(let i=0;i<r.environment.length;i++){const p=r.environment[i];p.material.envMapIntensity=p.base*(.02+.98*f);}
  }
 }
 dispose(){for(const r of this.rooms.values())r.disconnect?.();for(const m of this.owned)m.dispose();}
}
