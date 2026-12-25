import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {PersonalStowage} from './PersonalStowage.js';
import {PrivateWorkSurface} from './PrivateWorkSurface.js';
import {checkpointRange,checkpointFixed,checkpointBooleans,checkpointActuator,checkpointNear} from './ProcessCheckpointDomain.js';

/** Authored quiet-cabin hardware: manual assisted shutters and two series ventilation fans.
 * RPM/flow are a lumped affinity approximation, not CFD, measured sensors or respiratory certification.
 * VECTOR owns the electrical ledger. No independent oxygen/CO2 source or fake room temperature. */
export class QuarterModel{
 constructor(count=2){
  this.rooms=Array.from({length:count},(_,index)=>({door:new BoundedActuator(0,0,1,.55,1.5),doorObstructed:false,stowage:new PersonalStowage(index),workSurface:new PrivateWorkSurface(),
   fanLevel:1,fanFault:[false,false],rpm:[0,0],angle:[0,.2],flowM3s:0,airVolumeM3:0,lightMode:2,manualWorkJ:0}));
  this.supplyPower=false;this.energyJ=0;this.heatJ=0;this.rotorEnergyJ=0;
 }
 validateCheckpoint(state){
  const fail=()=>{throw Error('Неверное состояние механизмов или вентиляции кают');};
  if(!state||!Array.isArray(state.rooms)||state.rooms.length!==this.rooms.length)fail();checkpointBooleans(state,['supplyPower'],fail);
  for(const key of ['energyJ','rotorEnergyJ'])checkpointRange(state[key],0,Infinity,fail);let kinetic=0;
  for(let i=0;i<this.rooms.length;i++){
   const r=state.rooms[i],live=this.rooms[i];if(!r||![1,2].includes(r.fanLevel)||![0,1,2].includes(r.lightMode))fail();checkpointBooleans(r,['doorObstructed'],fail);checkpointActuator(r.door,live.door,fail);checkpointRange(r.manualWorkJ,0,Infinity,fail);
   for(const key of ['fanFault','rpm','angle'])if(!Array.isArray(r[key])||r[key].length!==2)fail();let squared=0;
   for(let j=0;j<2;j++){if(typeof r.fanFault[j]!=='boolean')fail();checkpointRange(r.rpm[j],0,2600+1e-9,fail);checkpointRange(r.angle[j],0,Math.PI*2+1e-9,fail);squared+=(r.rpm[j]/2600)**2;kinetic+=.5e-6*(r.rpm[j]*Math.PI/30)**2;}
   checkpointRange(r.flowM3s,0,.010+1e-9,fail);checkpointNear(r.flowM3s,.010*Math.sqrt(squared/2),fail);checkpointRange(r.airVolumeM3,0,Infinity,fail);
   for(const [key,actuator]of [['stowage','drawer'],['workSurface','hinge']]){const part=r[key];if(!part)fail();checkpointBooleans(part,['obstructed','latched'],fail);checkpointActuator(part[actuator],live[key][actuator],fail);checkpointRange(part.manualWorkJ,0,Infinity,fail);}
   checkpointFixed(r.stowage,live.stowage,['contentsMassKg'],fail);
  }
  checkpointNear(state.rotorEnergyJ,kinetic,fail);checkpointNear(state.heatJ+state.rotorEnergyJ,state.energyJ,fail);
 }
 get trackedMassKg(){let mass=0;for(let i=0;i<this.rooms.length;i++)mass+=this.rooms[i].stowage.contentsMassKg+this.rooms[i].stowage.carrierHardwareMassKg;return mass;}
 get requestedWatts(){let w=0;for(let i=0;i<this.rooms.length;i++){const r=this.rooms[i];w+=.6+(r.fanLevel===1?6:12)+(r.lightMode===2?3.2:r.lightMode===1?.25:0);}return w;}
 command(index,action){
  const r=this.rooms[index];if(!r)return false;
  if(action==='door'){r.door.command(r.door.target>.5?0:1);return true;}
  if(action==='light'){r.lightMode=(r.lightMode+1)%3;return true;}
  if(action==='vent'){r.fanLevel=r.fanLevel===1?2:1;return true;}
  if(action==='stowage'){r.stowage.command();return true;}
  if(action==='work-surface'){r.workSurface.command();return true;}
  return false;
 }
 update(dt,environment){
  if(!(dt>0&&Number.isFinite(dt)))return;if(environment)this.supplyPower=environment.supplyPower===true;
  const steps=Math.ceil(dt/(1/120)),h=dt/steps;
  for(let step=0;step<steps;step++){
   let watts=0,kinetic=0;
   for(let i=0;i<this.rooms.length;i++){
    const r=this.rooms[i],before=r.door.position;
    r.stowage.step(h);
    r.workSurface.step(h);
    if(r.doorObstructed){r.door.velocity=0;r.door.moving=false;}else{
     r.door.step(h);
     // The last <0.1 mm settles into the compliant end stop rather than creeping indefinitely.
     if(Math.abs(r.door.target-r.door.position)<.0002&&Math.abs(r.door.velocity)<.002){r.door.position=r.door.target;r.door.velocity=0;r.door.moving=false;}
    }
    // The hand/assisted stroke is kinematic; its friction work is explicit, not drawn from the bus.
    r.manualWorkJ+=Math.abs(r.door.position-before)*.49*12*2;
    if(this.supplyPower)watts+=.6+(r.lightMode===2?3.2:r.lightMode===1?.25:0);
    let squared=0;
    for(let j=0;j<2;j++){
     const target=this.supplyPower&&!r.fanFault[j]?(r.fanLevel===1?1800:2600):0;
     r.rpm[j]=target+(r.rpm[j]-target)*Math.exp(-h/.7);r.angle[j]=(r.angle[j]+r.rpm[j]*Math.PI/30*h)%(Math.PI*2);
     const normalized=r.rpm[j]/2600;squared+=normalized*normalized;
     kinetic+=.5e-6*(r.rpm[j]*Math.PI/30)**2;
     if(this.supplyPower&&!r.fanFault[j])watts+=1.2+4.8*normalized**3;
    }
    // Both fans serve the same air stream; their flow rates must not be added twice.
    r.flowM3s=.010*Math.sqrt(squared/2);r.airVolumeM3+=r.flowM3s*h;
   }
   const used=watts*h;this.energyJ+=used;this.heatJ+=used-(kinetic-this.rotorEnergyJ);this.rotorEnergyJ=kinetic;
  }
 }
}
