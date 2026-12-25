import {PILOT_CABIN_DIMENSIONS as D} from './PilotCabinLayout.js';
const R=8.31446261815324,MO2=.0319988,MCO2=.0440095,MN2=.0280134;

/** Nominal polygonal frustum + physical neck to the closed inner hatch face.
 * Neck radius is an apothem; main body radii are circumradii, matching shell.
 *2m3 equipment/crew displacement is an authored estimate, NOT a measured net
 * volume. Window recesses, seal cavities and exact solid unions remain open. */
export function pilotCabinGasVolume(displacedM3=2){
 const n=D.facets,bodyM3=n/2*Math.sin(2*Math.PI/n)*(D.aftZ-D.forwardZ)/3*(D.forwardRadius**2+D.forwardRadius*D.aftRadius+D.aftRadius**2),neckM3=n*Math.tan(Math.PI/n)*D.neckRadius**2*(D.forwardZ-D.neckFrontZ),grossM3=bodyM3+neckM3;
 if(!Number.isFinite(displacedM3)||displacedM3<0||displacedM3>=grossM3)throw new RangeError('Invalid cabin displacement estimate');
 return Object.freeze({bodyM3,neckM3,grossM3,displacedM3,effectiveM3:grossM3-displacedM3,netVolumeMeasured:false});
}

/** Closed, well-mixed isothermal ideal gas inventory. P=sum(n)RT/V, partial
 * pressures from each species. NASA OCHMO-TB-004/HIDH nominal crew rates:
 * O2 5.68e-4kg/min, CO2 7.2e-4kg/min. Constant activity is an approximation.
 * Initial101325Pa/293.15K/20.95%O2/400ppmCO2 are authored initial conditions;
 * the inert balance is represented by N2 (argon/humidity omitted).
 * No purifier, makeup supply, leak, valve, thermal or health simulation.
 * Crew exchange is a bounded interface ledger, not a whole-body mass model. */
export class PilotCabinAtmosphere{
 #owner=null;#time;#oxygenMol;#co2Mol;#inertMol;#initialOxygenMol;#initialCo2Mol;#initialInertMol;#consumedMol=0;#producedMol=0;#oxygenExhaustedAt=null;
 #oxygenNetMol=0;#co2NetMol=0;#inertNetMol=0;
 constructor({time=0,volumeM3,temperatureK=293.15,pressurePa=101325,oxygenFraction=.2095,co2Fraction=.0004,crewCount=1}={}){
  if(![time,volumeM3,temperatureK,pressurePa,oxygenFraction,co2Fraction,crewCount].every(Number.isFinite)||volumeM3<1e-6||volumeM3>1e4||temperatureK<150||temperatureK>400||pressurePa<0||pressurePa>2e5||oxygenFraction<0||co2Fraction<0||oxygenFraction+co2Fraction>1||!Number.isInteger(crewCount)||crewCount<0||crewCount>2)throw new RangeError('Invalid cabin atmosphere');
  Object.defineProperty(this,'config',{value:Object.freeze({volumeM3,temperatureK,crewCount,oxygenKgS:5.68e-4/60,co2KgS:7.2e-4/60}),enumerable:true});
  const n=pressurePa*volumeM3/(R*temperatureK);this.#time=time;this.#initialOxygenMol=this.#oxygenMol=n*oxygenFraction;this.#initialCo2Mol=this.#co2Mol=n*co2Fraction;this.#initialInertMol=this.#inertMol=n*Math.max(0,1-oxygenFraction-co2Fraction);if(!this.#oxygenMol)this.#oxygenExhaustedAt=time;
 }
 get time(){return this.#time;}
 get owned(){return this.#owner!==null;}
 isOwnedBy(owner){return !!owner&&this.#owner===owner;}
 claim(owner,time){if(!owner||this.#owner||time!==this.#time)throw new Error('Atmosphere requires one aligned clock owner');this.#owner=owner;}
 release(owner){if(!owner||owner!==this.#owner)return false;this.#owner=null;return true;}
 advanceTo(owner,time){
  if(!owner||owner!==this.#owner||!Number.isFinite(time)||time<this.#time)throw new RangeError('Invalid atmosphere advance');
  const c=this.config,dt=time-this.#time,rate=c.crewCount*c.oxygenKgS/MO2;
  if(dt>0&&rate>0&&this.#oxygenMol>0){
   const availableS=this.#oxygenMol/rate,duration=Math.min(dt,availableS),used=dt>=availableS?this.#oxygenMol:duration*rate,produced=used*(c.co2KgS/MCO2)/(c.oxygenKgS/MO2);
   this.#oxygenMol-=used;this.#co2Mol+=produced;this.#consumedMol+=used;this.#producedMol+=produced;if(dt>=availableS)this.#oxygenExhaustedAt=this.#time+duration;
  }
  this.#time=time;
 }
 /** Atomic bulk advection: copy the well-mixed donor composition, not just
  * pressure. Both inventories need the SAME owner, endpoint and temperature.
  * This primitive supplies no valve/seal authority; the pressure link owns it. */
 transferMolesTo(owner,receiver,moles){
  if(!(receiver instanceof PilotCabinAtmosphere)||receiver===this||!this.isOwnedBy(owner)||!receiver.isOwnedBy(owner)||receiver.#time!==this.#time||receiver.config.temperatureK!==this.config.temperatureK||!Number.isFinite(moles)||moles<0)throw new RangeError('Invalid gas transfer');
  const total=this.#oxygenMol+this.#co2Mol+this.#inertMol,amount=Math.min(moles,total);
  if(!amount)return 0;
  const fraction=amount/total,o=this.#oxygenMol*fraction,c=this.#co2Mol*fraction,n=this.#inertMol*fraction;
  this.#oxygenMol-=o;this.#co2Mol-=c;this.#inertMol-=n;receiver.#oxygenMol+=o;receiver.#co2Mol+=c;receiver.#inertMol+=n;
  this.#oxygenNetMol-=o;this.#co2NetMol-=c;this.#inertNetMol-=n;receiver.#oxygenNetMol+=o;receiver.#co2NetMol+=c;receiver.#inertNetMol+=n;
  if(!this.#oxygenMol)this.#oxygenExhaustedAt=this.#time;if(receiver.#oxygenMol>0)receiver.#oxygenExhaustedAt=null;return amount;
 }
 writeState(out){
  const c=this.config,n=this.#oxygenMol+this.#co2Mol+this.#inertMol,k=R*c.temperatureK/c.volumeM3;
  out.time=this.#time;out.volumeM3=c.volumeM3;out.temperatureK=c.temperatureK;out.crewCount=c.crewCount;out.pressurePa=n*k;out.oxygenPa=this.#oxygenMol*k;out.co2Pa=this.#co2Mol*k;
  out.oxygenPercent=n>0?100*this.#oxygenMol/n:NaN;out.co2Ppm=n>0?1e6*this.#co2Mol/n:NaN;out.oxygenKg=this.#oxygenMol*MO2;out.co2Kg=this.#co2Mol*MCO2;out.inertKg=this.#inertMol*MN2;out.totalMassKg=out.oxygenKg+out.co2Kg+out.inertKg;
  out.initialOxygenKg=this.#initialOxygenMol*MO2;out.initialCo2Kg=this.#initialCo2Mol*MCO2;out.initialInertKg=this.#initialInertMol*MN2;out.oxygenConsumedKg=this.#consumedMol*MO2;out.co2ProducedKg=this.#producedMol*MCO2;out.oxygenNetTransferKg=this.#oxygenNetMol*MO2;out.co2NetTransferKg=this.#co2NetMol*MCO2;out.inertNetTransferKg=this.#inertNetMol*MN2;out.oxygenExhaustedAt=this.#oxygenExhaustedAt;out.status=n===0?'vacuum':this.#oxygenMol===0?'oxygen-empty':'closed';return out;
 }
}
