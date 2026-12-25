import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {checkpointRange,checkpointBooleans,checkpointActuator,checkpointNear} from './ProcessCheckpointDomain.js';

/** Authored local filtered recirculator, not an ISS ORU or a complete cabin-air model.
 * VECTOR owns electrical stepping. Flow is a fan-affinity approximation through
 * a clean fixed filter; no oxygen, CO2, dust, pressure or CFD is invented here. */
export class CabinCirculatorModel {
 constructor(){
  this.mode=1;this.supplyPower=false;this.fanFault=false;
  this.filter=new BoundedActuator(0,0,.18,.045,.16);this.obstructed=false;
  this.rpm=0;this.angle=0;this.flowM3s=0;this.airVolumeM3=0;
  this.energyJ=0;this.heatJ=0;this.rotorEnergyJ=0;this.powerWatts=0;this.manualWorkJ=0;this.elapsedS=0;
 }
 validateCheckpoint(state){
  const fail=()=>{throw Error('Неверное состояние вентилятора или фильтра');};
  if(!state||![0,1,2].includes(state.mode))fail();checkpointBooleans(state,['supplyPower','fanFault','obstructed'],fail);checkpointActuator(state.filter,this.filter,fail);
  checkpointRange(state.rpm,0,2800+1e-9,fail);checkpointRange(state.angle,0,Math.PI*2+1e-9,fail);checkpointRange(state.powerWatts,0,26.5+1e-9,fail);
  for(const key of ['airVolumeM3','energyJ','rotorEnergyJ','manualWorkJ','elapsedS'])checkpointRange(state[key],0,Infinity,fail);
  checkpointRange(state.flowM3s,0,.070+1e-9,fail);checkpointNear(state.flowM3s,.070*state.rpm/2800,fail);checkpointNear(state.rotorEnergyJ,.5e-5*(state.rpm*Math.PI/30)**2,fail);checkpointNear(state.heatJ+state.rotorEnergyJ,state.energyJ,fail);
 }
 get sealed(){return this.filter.position===0&&this.filter.target===0&&!this.filter.moving;}
 get requestedWatts(){return .5+(this.sealed&&!this.fanFault?(this.mode===2?26:this.mode===1?12:0):0);}
 command(action){
  if(action==='mode'){
   if(!this.sealed)return false;
   this.mode=(this.mode+1)%3;return true;
  }
  if(action==='filter'){
   this.mode=0;this.filter.command(this.filter.target>0?0:.18);return true;
  }
  return false;
 }
 update(dt,environment){
  if(!(Number.isFinite(dt)&&dt>0))return;
  this.elapsedS+=dt;
  if(environment)this.supplyPower=environment.supplyPower===true;
  const count=Math.ceil(dt*120),h=dt/count;let electrical=0;
  for(let i=0;i<count;i++){
   const driven=this.supplyPower&&this.sealed&&!this.fanFault&&this.mode>0;
   const target=driven?(this.mode===2?2800:1800):0,tau=driven?.7:1.2;
   const before=this.rpm,decay=Math.exp(-h/tau);
   this.rpm=target+(before-target)*decay;
   // Integrate the first-order speed exactly, including unpowered coast.
   this.angle=(this.angle+(target*h+(before-target)*tau*(1-decay))*Math.PI/30)%(Math.PI*2);
   this.flowM3s=.070*this.rpm/2800;this.airVolumeM3+=this.flowM3s*h;
   const kinetic=.5e-5*(this.rpm*Math.PI/30)**2,used=(this.supplyPower?this.requestedWatts:0)*h;
   electrical+=used;this.heatJ+=used-(kinetic-this.rotorEnergyJ);this.rotorEnergyJ=kinetic;
   // A commanded service withdrawal first removes motor power and waits for coast.
   // The manual cassette still closes without power; it never pushes the astronaut.
   const previous=this.filter.position;
   if(!this.obstructed&&this.rpm<60){
    this.filter.step(h);
    if(Math.abs(this.filter.target-this.filter.position)<.0001&&Math.abs(this.filter.velocity)<.001){this.filter.position=this.filter.target;this.filter.velocity=0;this.filter.moving=false;}
   }else{this.filter.velocity=0;this.filter.moving=false;}
   this.manualWorkJ+=Math.abs(this.filter.position-previous)*8;
  }
  this.energyJ+=electrical;this.powerWatts=electrical/dt;
 }
}
