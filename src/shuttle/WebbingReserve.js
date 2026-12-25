import {BoundedActuator} from '../observatory/BoundedActuator.js';

/** Authored manual folded reserve, not a certified restraint or spring reel.
 * A translating180-degree bend exchanges two reserve legs for one issued leg.
 * The neutral line is a fixed-resolution regular polygon, so the SAME finite
 * material coordinate spans the entire strip, including the stored bend.
 * Prescribed motion does not qualify hand force, friction, wear or belt loads. */
export class WebbingReserve{
 #drive;#braked=true;
 constructor({stockM=.800,issuedM=.080,minIssuedM=.080,maxIssuedM=.600,radiusM=.018,segments=64,speedMps=.040,accelerationMps2=.120}={}){
  if(![stockM,issuedM,minIssuedM,maxIssuedM,radiusM,speedMps,accelerationMps2].every(Number.isFinite)||!Number.isInteger(segments)||segments<32||segments>128||radiusM<.010||radiusM>.050||!(speedMps>0&&accelerationMps2>0)||minIssuedM<.020||maxIssuedM<=minIssuedM||issuedM<minIssuedM||issuedM>maxIssuedM)throw new RangeError('Invalid finite webbing reserve dimensions or motion limits');
  const bendM=2*segments*radiusM*Math.sin(Math.PI/(2*segments)),minimumCarriageM=(stockM-maxIssuedM-bendM)/2,maximumCarriageM=(stockM-minIssuedM-bendM)/2;
  if(minimumCarriageM<.025||maximumCarriageM>.500)throw new RangeError('Reserve stroke cannot contain the fixed stock and minimum lead-in');
  Object.defineProperty(this,'spec',{value:Object.freeze({stockM,minIssuedM,maxIssuedM,radiusM,segments,bendM,minimumCarriageM,maximumCarriageM,speedMps,accelerationMps2}),enumerable:true});
  this.#drive=new BoundedActuator(issuedM,minIssuedM,maxIssuedM,speedMps,accelerationMps2);
 }
 get issuedM(){return this.#drive.position;}
 get reserveM(){return this.spec.stockM-this.#drive.position;}
 get carriageM(){return(this.reserveM-this.spec.bendM)/2;}
 get velocityMps(){return this.#drive.velocity;}
 get targetM(){return this.#drive.target;}
 get braked(){return this.#braked;}
 get settled(){return this.#drive.position===this.#drive.target&&this.#drive.velocity===0;}
 setBrake(closed){
  if(typeof closed!=='boolean')throw new TypeError('Brake state must be explicit');
  // Refuse a fictional instantaneous stop. This fixture's brake only closes
  // after the prescribed feed has fully settled; forces need a later model.
  if(closed&&!this.settled)return false;this.#braked=closed;return true;
 }
 commandIssued(metres){
  if(!Number.isFinite(metres)||metres<this.spec.minIssuedM||metres>this.spec.maxIssuedM)throw new RangeError('Requested feed exceeds the retained finite stock/stroke');
  if(this.#braked)return false;this.#drive.command(metres);return true;
 }
 step(dt){
  if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Reserve needs a finite physical interval within one second');
  if(this.#braked||this.settled||dt===0)return false;
  const before=this.issuedM;let left=dt;while(left>0){const h=Math.min(left,1/240);left-=h;this.#drive.step(h);}return before!==this.issuedM;
 }
 /** Caller-owned six-number output: position XYZ then unit segment tangent XYZ.
  * s is material distance from the fixed captured end, never a normalized phase.
  * Linear stations describe the exact polygonal neutral line used by the view. */
 sample(s,out){
  if(!Number.isFinite(s)||s<0||s>this.spec.stockM||!out||out.length<6)throw new RangeError('A material coordinate and reusable six-number output are required');
  const c=this.carriageM,d=this.spec;
  if(s<=c){out[0]=s;out[1]=0;out[3]=1;out[4]=0;}
  else if(s<c+d.bendM){const part=(s-c)/d.bendM*d.segments,i=Math.floor(part),u=part-i,a=i*Math.PI/d.segments,b=(i+1)*Math.PI/d.segments,ax=d.radiusM*Math.sin(a),ay=d.radiusM*Math.cos(a),bx=d.radiusM*Math.sin(b),by=d.radiusM*Math.cos(b),length=d.bendM/d.segments;out[0]=c+ax+(bx-ax)*u;out[1]=-d.radiusM+ay+(by-ay)*u;out[3]=(bx-ax)/length;out[4]=(by-ay)/length;}
  else{out[0]=c-(s-c-d.bendM);out[1]=-2*d.radiusM;out[3]=-1;out[4]=0;}
  out[2]=out[5]=0;return out;
 }
}
