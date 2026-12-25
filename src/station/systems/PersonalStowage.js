import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {PERSONAL_STOWAGE as S,PERSONAL_LOAD,personalCarrierHardwareMassKg} from '../QuarterStowageLayout.js';

/** Immutable home manifest and bounded manual drawer. QuarterPouchModel owns live
 * drawer/ledge locations. Extra travelling hardware has a separate nominal mass;
 * old payload estimates remain unchanged. No contents use, cloth dynamics or hand IK. */
export class PersonalStowage{
 constructor(index){
  this.drawer=new BoundedActuator(0,0,1,.6,1.8);this.obstructed=false;this.latched=true;this.manualWorkJ=0;
  this.items=Object.freeze(PERSONAL_LOAD.map(p=>Object.freeze({...p,id:`CQ${index+1}-${p.code}`,location:`meridian-cq-${index===0?'port':'stbd'}/drawer`,restrained:true})));
  this.contentsMassKg=this.items.reduce((sum,p)=>sum+p.massKg,0);
 }
 get carrierHardwareMassKg(){let mass=0;for(let i=0;i<this.items.length;i++)mass+=personalCarrierHardwareMassKg(this.items[i]);return mass;}
 command(){this.drawer.command(this.drawer.target>.5?0:1);if(this.drawer.target>0)this.latched=false;}
 step(dt){
  if(!(dt>0&&Number.isFinite(dt)))return;
  const d=this.drawer,before=d.position;
  if(this.obstructed){d.velocity=0;d.moving=false;return;}
  d.step(dt);
  if(Math.abs(d.target-d.position)<.0002&&Math.abs(d.velocity)<.002){d.position=d.target;d.velocity=0;d.moving=false;}
  this.manualWorkJ+=Math.abs(d.position-before)*S.travel*S.frictionN;
  this.latched=d.position===0&&d.target===0;
 }
}
