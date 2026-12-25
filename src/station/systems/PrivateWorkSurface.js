import {BoundedActuator} from '../../observatory/BoundedActuator.js';
import {PRIVATE_WORK_SURFACE as D} from '../QuarterWorkSurfaceLayout.js';

/** Manual damped hinge; explicit friction work, no motor, hand forces or station reaction solver. */
export class PrivateWorkSurface{
 constructor(){this.hinge=new BoundedActuator(0,0,1,.55,1.6);this.obstructed=false;this.latched=true;this.manualWorkJ=0;}
 command(){this.hinge.command(this.hinge.target>.5?0:1);this.latched=false;}
 step(dt){
  if(!(dt>0&&Number.isFinite(dt)))return;const h=this.hinge,before=h.position;
  if(this.obstructed){h.velocity=0;h.moving=false;return;}h.step(dt);
  if(Math.abs(h.target-h.position)<.0002&&Math.abs(h.velocity)<.002){h.position=h.target;h.velocity=0;h.moving=false;}
  this.manualWorkJ+=Math.abs(h.position-before)*Math.PI/2*D.damperTorqueNm;this.latched=h.position===h.target&&(h.position===0||h.position===1);
 }
}
