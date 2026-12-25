const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

/** Bounded rate/acceleration servo in caller-selected physical units. No update-time allocations. */
export class BoundedActuator {
  constructor(position,min,max,speed,acceleration,response=3) {
    this.position=position;this.target=position;this.velocity=0;
    this.min=min;this.max=max;this.maxSpeed=speed;this.maxAcceleration=acceleration;this.response=response;
    this.moving=false;
  }
  command(target) {this.target=clamp(Number.isFinite(target)?target:this.target,this.min,this.max);}
  step(dt) {
    if(!(dt>0))return;
    const error=this.target-this.position;
    const wanted=Math.sign(error)*Math.min(this.maxSpeed,Math.abs(error)*this.response,Math.sqrt(2*this.maxAcceleration*Math.abs(error)));
    const next=this.velocity+clamp(wanted-this.velocity,-this.maxAcceleration*dt,this.maxAcceleration*dt);
    let position=this.position+(this.velocity+next)*.5*dt;
    // The proportional braking region settles at a hard stop before this numerical guard is needed.
    position=clamp(position,this.min,this.max);
    this.position=position;this.velocity=next;
    if(Math.abs(error)<1e-6&&Math.abs(this.velocity)<=this.maxAcceleration*dt){this.position=this.target;this.velocity=0;}
    this.moving=Math.abs(this.target-this.position)>1e-5||Math.abs(this.velocity)>1e-5;
  }
}
