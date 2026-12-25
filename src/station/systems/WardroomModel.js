import {checkpointRange,checkpointFixed,checkpointActuator} from './ProcessCheckpointDomain.js';
import {validateCrewPackage} from './CrewPackageCheckpoint.js';
import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {WARDROOM_INDEX as P} from '../MeridianLayout.js';

/** Authored manual meal/work leaf. Slots transfer the actual finite GalleyModel packages;
 * they never create food or repeat its delivered-mass/energy accounting. WardroomDrinkModel separately
 * accounts for retained-package heat/water. Eating, waste and hand forces remain unimplemented. */
export class WardroomModel {
 constructor(){
  this.hinge=new BoundedActuator(0,0,1,.22,.8);this.pin=new BoundedActuator(0,0,P.travel,.040,.30);this.obstructed=false;this.manualWorkJ=0;this.manualLatchWorkJ=0;
  this.slots=[null,null,null,null];this.reason='';this.damperTorqueNm=1.4;
 }
 validateCheckpoint(state){
  const fail=()=>{throw Error('Неверное состояние стола или закреплённых пакетов');};
  if(!state||typeof state!=='object'||Array.isArray(state)||typeof state.obstructed!=='boolean'||!Array.isArray(state.slots)||state.slots.length!==4)fail();
  checkpointFixed(state,this,['damperTorqueNm'],fail);checkpointActuator(state.hinge,this.hinge,fail);checkpointActuator(state.pin,this.pin,fail);
  checkpointRange(state.manualWorkJ,0,Infinity,fail);checkpointRange(state.manualLatchWorkJ,0,Infinity,fail);
  for(let i=0;i<state.slots.length;i++)if(state.slots[i]!==null)validateCrewPackage(state.slots[i],[`wardroom-${i}`]);
 }
 command(){this.reason='';this.hinge.command(this.hinge.target>.5?0:1);return true;}
 transfer(index,inventory){
  this.reason='';
  if(!Number.isInteger(index)||index<0||index>=this.slots.length||!Array.isArray(inventory))throw new TypeError('Invalid meal retention transfer');
  if(this.hinge.moving||Math.abs(this.hinge.target-this.hinge.position)>1e-5||this.pin.position>0||this.pin.moving){this.reason='moving';return false;}
  const held=this.slots[index];
  if(held){
   if(inventory.includes(held))throw new Error('A retained meal cannot have two owners');
   if(inventory.length>=4){this.reason='crew-full';return false;}
   inventory.push(held);this.slots[index]=null;held.location='crew';return true;
  }
  if(!inventory.length){this.reason='no-package';return false;}
  const packet=inventory[0];
  if(this.slots.includes(packet)||inventory.indexOf(packet,1)>=0)throw new Error('Duplicate finite meal reference');
  if(!packet||!['meal','drink'].includes(packet.kind)||!Number.isFinite(packet.waterKg)||packet.waterKg<0||!Number.isFinite(packet.dryKg)||packet.dryKg<0||!Number.isFinite(packet.energyJ))throw new TypeError('Invalid finite meal package');
  inventory.shift();this.slots[index]=packet;packet.location=`wardroom-${index}`;return true;
 }
 step(dt){
  if(!(dt>0&&Number.isFinite(dt)))return;
  if(this.obstructed){this.hinge.velocity=0;this.hinge.moving=false;this.pin.velocity=0;this.pin.moving=false;return;}
  const count=Math.ceil(dt*120),h=dt/count;
  for(let i=0;i<count;i++){
   const before=this.hinge.position,wantsMove=Math.abs(this.hinge.target-before)>1e-5||Math.abs(this.hinge.velocity)>1e-5;
   const endpoint=before===0||before===1,pinBefore=this.pin.position;
   this.pin.command(wantsMove||!endpoint?this.pin.max:0);this.pin.step(h);
   // A manual close settles into the actual pin stop; do not spend seconds on micrometre creep.
   if(Math.abs(this.pin.target-this.pin.position)<.00005&&Math.abs(this.pin.velocity)<.0004){this.pin.position=this.pin.target;this.pin.velocity=0;this.pin.moving=false;}
   this.manualLatchWorkJ+=Math.abs(this.pin.position-pinBefore)*8;
   if(wantsMove&&this.pin.position===this.pin.max)this.hinge.step(h);
   else if(wantsMove){this.hinge.velocity=0;this.hinge.moving=false;}
   if(this.pin.position===this.pin.max&&Math.abs(this.hinge.target-this.hinge.position)<.0002&&Math.abs(this.hinge.velocity)<.002){this.hinge.position=this.hinge.target;this.hinge.velocity=0;this.hinge.moving=false;}
   this.manualWorkJ+=Math.abs(this.hinge.position-before)*Math.PI/2*this.damperTorqueNm;
  }
 }
}
