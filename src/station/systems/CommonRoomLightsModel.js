import {BoundedActuator} from '../../observatory/BoundedActuator.js';

/** Authored 120 V common-room LED circuit. Fixture count comes from the built room.
 * Four watts per diffuser, 8% night output and .3 W controller are assumptions,
 * not measured flight luminaire data. All electrical input becomes local heat;
 * optics/thermal radiation and manual hand reaction are outside this model. */
export class CommonRoomLightsModel {
 constructor({fixtureCount=12,ratedWatts=4}={}){
  if(!Number.isInteger(fixtureCount)||fixtureCount<1||!Number.isFinite(ratedWatts)||ratedWatts<=0)throw new RangeError('Invalid common-room lighting circuit');
  this.fixtureCount=fixtureCount;this.ratedWatts=ratedWatts;this.selector=new BoundedActuator(2,0,2,8,60,12);
  this.contactMode=2;this.supplyPower=false;this.energyJ=0;this.heatJ=0;this.powerWatts=0;this.manualWorkJ=0;
 }
 get selectedFraction(){return this.contactMode===2?1:this.contactMode===1?.08:0;}
 get outputFraction(){return this.supplyPower?this.selectedFraction:0;}
 get requestedWatts(){return .3+this.fixtureCount*this.ratedWatts*this.selectedFraction;}
 validateCheckpoint(state){
  const q=state?.selector,s=this.selector,fail=()=>{throw Error('Недопустимое состояние цепи освещения');};
  if(!state||state.fixtureCount!==this.fixtureCount||state.ratedWatts!==this.ratedWatts)fail();
  if(typeof state.supplyPower!=='boolean'||!Number.isInteger(state.contactMode)||state.contactMode<0||state.contactMode>2)fail();
  for(const key of ['energyJ','heatJ','powerWatts','manualWorkJ'])if(!Number.isFinite(state[key])||state[key]<0)fail();
  if(state.energyJ!==state.heatJ||state.powerWatts>.3+this.fixtureCount*this.ratedWatts+1e-6)fail();
  if(!q||['min','max','maxSpeed','maxAcceleration','response'].some(key=>q[key]!==s[key]))fail();
  if(!Number.isFinite(q.position)||q.position<s.min||q.position>s.max
    ||!Number.isInteger(q.target)||q.target<s.min||q.target>s.max
    ||!Number.isFinite(q.velocity)||Math.abs(q.velocity)>s.maxSpeed+1e-9||typeof q.moving!=='boolean')fail();
  // A command may be pending before the next actuator step; its contact is open.
  if(state.contactMode>0&&(q.moving||q.position!==q.target||state.contactMode!==q.target))fail();
 }
 command(){this.selector.command((this.selector.target+1)%3);this.contactMode=0;}
 update(dt,environment){
  if(!(dt>0&&Number.isFinite(dt)))return;
  if(environment)this.supplyPower=environment.supplyPower===true;
  const count=Math.ceil(dt*120),h=dt/count;let electrical=0;
  for(let i=0;i<count;i++){
   const before=this.selector.position;this.selector.step(h);
   if(Math.abs(this.selector.target-this.selector.position)<1e-5&&Math.abs(this.selector.velocity)<1e-4){this.selector.position=this.selector.target;this.selector.velocity=0;this.selector.moving=false;}
   // Break before make: the intermediate angle is never a fourth light setting.
   this.contactMode=this.selector.position===this.selector.target&&!this.selector.moving?this.selector.target:0;
   this.manualWorkJ+=Math.abs(this.selector.position-before)*Math.PI/3*.015;
   if(this.supplyPower)electrical+=this.requestedWatts*h;
  }
  this.energyJ+=electrical;this.heatJ+=electrical;this.powerWatts=electrical/dt;
 }
}
