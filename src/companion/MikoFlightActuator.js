import {Vector3} from 'three';
import {OrbitalVehicle} from '../shuttle/OrbitalVehicle.js';
import {RcsBank} from '../shuttle/RcsBank.js';
import {MikoStationClearance} from './MikoStationClearance.js';

const MOVEMENT = new Set(['follow','dock','approach-object']);
const finite = Number.isFinite;
const axis = v => finite(v) && v >= -1 && v <= 1;

/** Bounded free-flight actuation, not guidance/navigation or a Miko hardware spec.
 * All hardware is explicit. Reuses the vehicle's ECI RK4/fuel-boundary trial and
 * symmetric24-jet allocator; gas is a CoM point mass with fixed dry inertia.
 * An ideal finite electrical store powers a base load and proportional valves.
 * No recharge, rail forces, capture, contact response, thermal or articulated mass.
 */
export class MikoFlightActuator {
  #vehicle; #bank; #assess; #energyJ; #capacityJ; #initialEnergyJ;
  #basePowerW; #valvePowerW; #spentJ=0; #busy=false; #initialFuelKg;
  #trial={data:new Float64Array(180)};
  #gate={revision:null,requestId:null,powerW:0,actuating:false};
  #force=new Vector3(); #torque=new Vector3();
  #outcome={status:'not-advanced',reason:null,startS:0,endS:0,acceptedS:0,steps:0};
  #stationClearance=null; #disposed=false;

  constructor({hardware,initialState,gravity,power,assessInterval,stationClearance=null}={}) {
    if (!hardware || !power || !initialState || typeof assessInterval!=='function' ||
      !finite(hardware.dryMassKg) || !finite(hardware.fuelKg) || !finite(hardware.maxStepS) ||
      !hardware.inertia || !hardware.rcs ||
      ![hardware.rcs.armM,hardware.rcs.jetThrustN,hardware.rcs.ispS].every(v=>finite(v)&&v>0) ||
      ![power.capacityJ,power.energyJ,power.basePowerW,power.valvePowerW].every(finite) ||
      power.capacityJ<=0 || power.energyJ<0 || power.energyJ>power.capacityJ || power.basePowerW<=0 || power.valvePowerW<0 ||
      !initialState.attitude || !initialState.omega || !finite(initialState.time)) throw new TypeError('Explicit flight hardware, state, finite supply and interval assessor required');
    this.#vehicle=new OrbitalVehicle({gravity,dryMassKg:hardware.dryMassKg,fuelKg:hardware.fuelKg,inertia:hardware.inertia,
      maxStepS:hardware.maxStepS,mainThrustN:0,mainIspS:hardware.rcs.ispS,rcs:hardware.rcs});
    // State cannot replace the explicitly declared initial gas supply.
    this.#vehicle.setState({...initialState,fuelKg:hardware.fuelKg});
    this.#bank=new RcsBank(hardware.rcs);this.#assess=assessInterval;
    this.#initialFuelKg=hardware.fuelKg;
    this.#initialEnergyJ=this.#energyJ=power.energyJ;this.#capacityJ=power.capacityJ;
    this.#basePowerW=power.basePowerW;this.#valvePowerW=power.valvePowerW;
    if(stationClearance!==null)this.#stationClearance=new MikoStationClearance({...stationClearance,vehicle:this.#vehicle});
  }

  get time(){return this.#vehicle.time;}
  get disposed(){return this.#disposed;}

  #authorized(intent,permit,t) {
    return intent && MOVEMENT.has(intent.kind) && Number.isSafeInteger(intent.requestId) && intent.requestId>=0 &&
      typeof intent.targetId==='string' && intent.targetId.length>0 && intent.targetId.length<=128 &&
      finite(intent.issuedAtS) && finite(intent.expiresAtS) && intent.issuedAtS<=t && intent.expiresAtS>t &&
      intent.expiresAtS-intent.issuedAtS<=0.25+1e-12 && permit &&
      Number.isSafeInteger(permit.revision) && permit.revision>=0 && intent.contextRevision===permit.revision &&
      permit.targetId===intent.targetId && permit.requestId===intent.requestId &&
      finite(permit.observedAtS) && permit.observedAtS<=t && t<permit.observedAtS+0.25 &&
      finite(permit.validUntilS) && permit.validUntilS>t && permit.motionAllowed===true && permit.docked===false;
  }

  /** toS is absolute simulation time, no more than1s ahead. A rejected interval
   * publishes no part of that substep. Earlier accepted prefixes remain real;
   * caller must reconcile its clock to endS. Missing/expired authority coasts,
   * including after battery loss: it never cancels inertia or invents braking.
   * Axes are bounded manual RCS fractions from a separate future guidance owner.
   */
  advanceTo(toS,{intent=null,permit=null,tx=0,ty=0,tz=0,rx=0,ry=0,rz=0,motionWindow=null,clearanceFrame=null}={}) {
    if (this.#busy) throw new Error('Reentrant flight advance');
    if (this.#disposed) throw new Error('Disposed flight actuator');
    const v=this.#vehicle;
    if (!finite(toS) || toS<v.time || toS-v.time>1 || !axis(tx)||!axis(ty)||!axis(tz)||!axis(rx)||!axis(ry)||!axis(rz)) throw new RangeError('Invalid flight clock or bounded axes');
    const out=this.#outcome;out.startS=v.time;out.endS=v.time;out.acceptedS=0;out.steps=0;out.status='accepted';out.reason=null;
    // This model has no joint/reaction owner. A known docked body must not be
    // silently advanced as a free body, even with zero requested thrust.
    if(permit?.docked===true){out.status='refused';out.reason='joint-controller-required';return out;}
    this.#busy=true;
    try {
      while(v.time<toS) {
        const now=v.time,authorized=this.#authorized(intent,permit,now),powered=this.#energyJ>0;
        const active=authorized&&powered&&v.fuelKg>=1e-10;
        const target=intent?.targetId,requestId=intent?.requestId,revision=intent?.contextRevision;
        const issued=intent?.issuedAtS,expires=intent?.expiresAtS,kind=intent?.kind;
        const observed=permit?.observedAtS,permittedUntil=permit?.validUntilS;
        v.setManual(0,active?tx:0,active?ty:0,active?tz:0,active?rx:0,active?ry:0,active?rz:0);
        let h=Math.min(toS-now,v.maxStepS),powerW=powered?this.#basePowerW:0;
        if(active) {
          this.#force.set(tx,ty,tz).multiplyScalar(v.rcs.jetThrustN*4);
          this.#torque.set(rx,ry,rz).multiplyScalar(v.rcs.jetThrustN*v.rcs.armM*4);
          this.#bank.solve(this.#force,this.#torque);
          let valves=0;for(let i=0;i<this.#bank.count;i++)valves+=this.#bank.levels[i];
          powerW+=valves*this.#valvePowerW;
          h=Math.min(h,intent.expiresAtS-now,permit.validUntilS-now,permit.observedAtS+0.25-now);
        }
        if(powerW>0)h=Math.min(h,this.#energyJ/powerW);
        if(!(h>0&&now+h>now)) {out.status='refused';out.reason='unrepresentable-boundary';break;}
        let serial=null;
        try {
          serial=v.prepareTrialStep(h,true);v.writeTrialStep(this.#trial);
          if(this.#trial.status!=='ready')throw new Error('No finite flight trial');
          if(this.#stationClearance&&!this.#stationClearance.assess(motionWindow,clearanceFrame)){
            out.status='refused';out.reason='station-clearance-refused';v.discardTrialStep(serial);break;
          }
          this.#gate.revision=authorized?permit.revision:null;this.#gate.requestId=authorized?intent.requestId:null;
          this.#gate.powerW=powerW;this.#gate.actuating=active;
          const accepted=this.#assess(this.#trial,this.#gate);
          if(accepted!==true){out.status='refused';out.reason='interval-not-cleared';v.discardTrialStep(serial);break;}
          if(this.#stationClearance&&!this.#stationClearance.isCurrent()){
            out.status='refused';out.reason='station-clearance-stale';v.discardTrialStep(serial);break;
          }
          if(permit?.docked===true){out.status='refused';out.reason='joint-controller-required';v.discardTrialStep(serial);break;}
          if(active && (!this.#authorized(intent,permit,now) || intent.targetId!==target || intent.requestId!==requestId ||
            intent.contextRevision!==revision || intent.issuedAtS!==issued || intent.expiresAtS!==expires || intent.kind!==kind ||
            permit.observedAtS!==observed || permit.validUntilS!==permittedUntil)) {
            out.status='refused';out.reason='authority-changed';v.discardTrialStep(serial);break;
          }
          // Assessor sees a detached record, never the private live vehicle.
          // Restore exact pending metadata in case its scratch record was changed.
          v.writeTrialStep(this.#trial);const duration=this.#trial.durationS;
          if(!(duration>0)||!v.commitTrialStep(serial))throw new Error('Flight trial became stale');
          const spent=Math.min(this.#energyJ,powerW*duration);
          this.#energyJ=powerW>0&&duration>=this.#energyJ/powerW?0:this.#energyJ-spent;this.#spentJ+=spent;
          out.steps++;out.endS=v.time;out.acceptedS=out.endS-out.startS;
        }catch(error){if(serial!==null)v.discardTrialStep(serial);out.status='refused';out.reason=String(error?.message||error);break;}
      }
      return out;
    }finally{try{this.#stationClearance?.invalidate();}finally{this.#busy=false;}}
  }

  /** Caller owns output vectors. No references to the private vehicle escape. */
  writeState(out) {
    const v=this.#vehicle;
    out.r.copy(v.r);out.v.copy(v.v);out.attitude.copy(v.attitude);out.omega.copy(v.omega);
    out.time=v.time;out.dryMassKg=v.dryMassKg;out.fuelKg=v.fuelKg;out.massKg=v.massKg;
    out.consumedKg=v.consumedKg;out.rcsImpulseNs=v.rcsImpulseNs;
    // Existing vehicle kernel discards sub1e-10kg remainders. Expose rather than
    // calling that numerical cutoff physically expelled gas.
    out.initialFuelKg=this.#initialFuelKg;out.fuelClosureErrorKg=this.#initialFuelKg-v.fuelKg-v.consumedKg;
    out.energyJ=this.#energyJ;out.capacityJ=this.#capacityJ;out.initialEnergyJ=this.#initialEnergyJ;out.spentJ=this.#spentJ;
    out.stationClearanceEnabled=this.#stationClearance!==null;
    return out;
  }

  writeClearance(out){if(this.#stationClearance)return this.#stationClearance.writeState(out);out.status='not-configured';out.current=false;return out;}
  dispose(){if(this.#busy)throw new Error('Cannot dispose during a flight assessment');this.#disposed=true;this.#stationClearance?.dispose();}
}
