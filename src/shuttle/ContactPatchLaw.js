import {Vector3} from 'three';

const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

/** Authored local surface-pressure law, not a collision detector/manifold.
 * Caller owns a coherent signed distance, OUTWARD unit field gradient, actual
 * relative material-point velocity (including both angular arms), and a fixed
 * physical quadrature area. Increasing penetration stores spring energy.
 *
 * Pressure cap integrates into the SAME piecewise spring potential. Normal
 * damping clips without tension; regularised Coulomb friction opposes slip.
 * F dot relativeVelocity + dU/dt + lossPower = 0 for dDistance/dt = n dot v.
 * Moving fields can exchange work; this law does not solve their reaction.
 * Defaults are prototype settings, not material/stress/crew qualification.
 */
export class ContactPatchLaw{
  constructor({stiffnessPaPerM=2e6,dampingPaSPerM=2e4,pressureLimitPa=2e5,skinM=.001,friction=.25,slipRegularizationMps=.001}={}){
    if(!Number.isFinite(stiffnessPaPerM)||stiffnessPaPerM<=0||!Number.isFinite(dampingPaSPerM)||dampingPaSPerM<0||!Number.isFinite(pressureLimitPa)||pressureLimitPa<=0||!Number.isFinite(skinM)||skinM<0||!Number.isFinite(friction)||friction<0||!Number.isFinite(slipRegularizationMps)||slipRegularizationMps<=0)throw new RangeError('Invalid contact-patch law');
    this.stiffnessPaPerM=stiffnessPaPerM;this.dampingPaSPerM=dampingPaSPerM;this.pressureLimitPa=pressureLimitPa;this.skinM=skinM;this.friction=friction;this.slipRegularizationMps=slipRegularizationMps;
    this._normal=new Vector3();this._tangent=new Vector3();
    this.result={forceN:new Vector3(),penetrationM:0,springPressurePa:0,normalPressurePa:0,potentialJ:0,dissipatedPowerW:0,normalVelocityMps:0,slipMps:0};
    // Changing spring parameters at runtime could create stored energy for free.
    // Configure a new law explicitly; the retained workspaces remain mutable.
    Object.freeze(this);
  }
  evaluate(distanceM,normal,relativeVelocityMps,areaM2){
    if(!Number.isFinite(distanceM)||!finite3(normal)||Math.abs(normal.lengthSq()-1)>1e-9||!finite3(relativeVelocityMps)||!Number.isFinite(areaM2)||areaM2<=0)throw new RangeError('Invalid physical contact-patch sample');
    const r=this.result,n=this._normal.copy(normal).normalize(),v=relativeVelocityMps,vn=n.dot(v),delta=Math.max(0,this.skinM-distanceM);
    if(!Number.isFinite(vn)||!Number.isFinite(delta))throw new RangeError('Contact-patch arithmetic overflow');
    r.forceN.set(0,0,0);r.penetrationM=delta;r.springPressurePa=r.normalPressurePa=r.potentialJ=r.dissipatedPowerW=r.slipMps=0;r.normalVelocityMps=vn;
    if(delta===0)return r;
    const k=this.stiffnessPaPerM,limit=this.pressureLimitPa,yieldDepth=limit/k,spring=Math.min(k*delta,limit),pressure=Math.min(limit,Math.max(0,spring-this.dampingPaSPerM*vn)),fn=pressure*areaM2;
    r.springPressurePa=spring;r.normalPressurePa=pressure;r.potentialJ=areaM2*(delta<=yieldDepth?.5*k*delta*delta:limit*(delta-.5*yieldDepth));
    this._tangent.copy(v).addScaledVector(n,-vn);const speed=this._tangent.length(),frictionScale=this.friction*fn/Math.max(speed,this.slipRegularizationMps);
    r.slipMps=speed;r.forceN.copy(n).multiplyScalar(fn).addScaledVector(this._tangent,-frictionScale);
    r.dissipatedPowerW=Math.max(0,(spring-pressure)*vn*areaM2)+frictionScale*speed*speed;
    if(!finite3(r.forceN)||!Number.isFinite(r.potentialJ)||!Number.isFinite(r.dissipatedPowerW)||!Number.isFinite(r.normalVelocityMps))throw new RangeError('Contact-patch arithmetic overflow');
    return r;
  }
}
