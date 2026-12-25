import {C_KM_S} from './Ephemeris.js';

export {C_KM_S};
const C2=C_KM_S*C_KM_S,C_M_S=C_KM_S*1000;
export const MAX_PN_POTENTIAL=1e-4,MAX_PN_BETA2=1e-4;
const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const mass=m=>{if(!Number.isFinite(m)||m<=0||!Number.isFinite(m*C_M_S))throw new RangeError('Invalid relativistic rest mass');};
const speed=v=>{if(!Number.isFinite(v)||v<0||v>=C_KM_S)throw new RangeError('A massive local inertial velocity must be below c');return v/C_KM_S;};
const vectorSpeed=v=>{if(!finite3(v))throw new RangeError('Invalid relativistic vector');return Math.hypot(v.x,v.y,v.z);};
const srRoot=b=>Math.sqrt(b<.5?1-b*b:(1-b)*(1+b));

/** Flat spacetime ONLY, in one specified inertial frame. These functions do not
 * make the existing Newtonian vehicle/ECI transforms relativistic. */
export function properTimeRateSr(speedKmS){return srRoot(speed(speedKmS));}
export function properTimeDeficitSr(speedKmS){const b=speed(speedKmS);return b*b/(1+srRoot(b));}
export function lorentzFactor(speedKmS){return 1/properTimeRateSr(speedKmS);}
export function kineticEnergySrJ(restMassKg,speedKmS){
  mass(restMassKg);const s=properTimeRateSr(speedKmS),v=speedKmS*1000;
  // Rationalised gamma-1 retains the ordinary low-speed kinetic energy.
  const energy=restMassKg*v*v/(s*(1+s));if(!Number.isFinite(energy))throw new RangeError('Relativistic energy overflow');return energy;
}
export function momentumFromVelocity(restMassKg,velocityKmS,outKgMps){
  mass(restMassKg);const gamma=lorentzFactor(vectorSpeed(velocityKmS));outKgMps.copy(velocityKmS).multiplyScalar(gamma*restMassKg*1000);
  if(!finite3(outKgMps))throw new RangeError('Relativistic momentum overflow');return outKgMps;
}
export function velocityFromMomentum(restMassKg,momentumKgMps,outKmS){
  mass(restMassKg);const p=vectorSpeed(momentumKgMps);if(!Number.isFinite(p))throw new RangeError('Relativistic momentum overflow');
  if(p===0)return outKmS.set(0,0,0);const beta=p/Math.hypot(restMassKg*C_M_S,p);
  if(!(beta<1))throw new RangeError('Momentum exceeds subluminal floating-point resolution');
  outKmS.copy(momentumKgMps).divideScalar(p).multiplyScalar(C_KM_S*beta);speed(vectorSpeed(outKmS));return outKmS;
}
/** Velocity seen by an observer moving at boostKmS in the ORIGINAL frame.
 * Both vectors use those original nonrotating axes. No Galilean addition. */
export function boostVelocity(velocityKmS,boostKmS,outKmS){
  speed(vectorSpeed(velocityKmS));const s=properTimeRateSr(vectorSpeed(boostKmS)),dot=velocityKmS.dot(boostKmS)/C2,denominator=1-dot,k=dot/(1+s)-1;
  const x=(s*velocityKmS.x+k*boostKmS.x)/denominator,y=(s*velocityKmS.y+k*boostKmS.y)/denominator,z=(s*velocityKmS.z+k*boostKmS.z)/denominator;
  outKmS.set(x,y,z);speed(vectorSpeed(outKmS));return outKmS;
}

function pnDomain(potentialKm2S2,speedKmS){
  if(!Number.isFinite(potentialKm2S2)||potentialKm2S2<0)throw new RangeError('Invalid positive Newtonian potential');
  const b=speed(speedKmS);if(potentialKm2S2/C2>MAX_PN_POTENTIAL||b*b>MAX_PN_BETA2)throw new RangeError('Outside qualified weak-field/slow-motion PN domain');return b*b;
}
/** Leading proper-clock deficit in specified weak-field harmonic coordinates.
 * U is POSITIVE; frame/time-scale/external potential must be supplied coherently.
 * Return the small deficit directly to retain ns/day-scale comparisons. This is
 * order c^-2, not a high-speed SR+GR composition or a TCB/TCG/TT conversion. */
export function weakFieldClockDeficit(potentialKm2S2,speedKmS){return potentialKm2S2/C2+.5*pnDomain(potentialKm2S2,speedKmS);}

/** Exact exterior spherical, NONROTATING Schwarzschild clock expression.
 * r is AREAL radius, velocities dr/dt and r*d(angle)/dt in Schwarzschild
 * coordinates, NOT local physical speeds or existing harmonic/ECI velocities.
 * No interior matter, spin/oblateness, tides or trajectory integration here. */
export function schwarzschildClockRate(muKm3S2,arealRadiusKm,bodyRadiusKm,radialCoordinateKmS=0,tangentialCoordinateKmS=0){
  if(!Number.isFinite(muKm3S2)||muKm3S2<0||!Number.isFinite(arealRadiusKm)||arealRadiusKm<=0||!Number.isFinite(bodyRadiusKm)||bodyRadiusKm<0||arealRadiusKm<bodyRadiusKm||!Number.isFinite(radialCoordinateKmS)||!Number.isFinite(tangentialCoordinateKmS)||tangentialCoordinateKmS<0)throw new RangeError('Invalid exterior Schwarzschild clock coordinates');
  const f=1-2*muKm3S2/(arealRadiusKm*C2);if(!(f>0))throw new RangeError('Schwarzschild clock chart requires r greater than horizon');
  const radial=radialCoordinateKmS/C_KM_S,tangent=tangentialCoordinateKmS/C_KM_S,squared=f-radial*radial/f-tangent*tangent;
  if(!(squared>0))throw new RangeError('Schwarzschild clock path must be timelike');return Math.sqrt(squared);
}

/** Test-particle monopole 1PN CORRECTION ONLY, in mass-centred harmonic
 * coordinates. Add once to Newtonian monopole acceleration in the SAME frame.
 * Not full multi-body EIH, rotating body, or a high-speed geodesic solver. */
export function monopole1PnCorrection(muKm3S2,positionKm,velocityKmS,bodyRadiusKm,outKmS2){
  const r=vectorSpeed(positionKm),v=vectorSpeed(velocityKmS);
  if(!Number.isFinite(muKm3S2)||muKm3S2<=0||!Number.isFinite(bodyRadiusKm)||bodyRadiusKm<0||!Number.isFinite(r)||r<=0||r<bodyRadiusKm)throw new RangeError('Invalid exterior PN monopole');
  pnDomain(muKm3S2/r,v);const radial=positionKm.dot(velocityKmS),k=muKm3S2/(C2*r*r*r),a=4*muKm3S2/r-v*v;
  // Cache scalars so output may alias either vector input.
  const x=k*(a*positionKm.x+4*radial*velocityKmS.x),y=k*(a*positionKm.y+4*radial*velocityKmS.y),z=k*(a*positionKm.z+4*radial*velocityKmS.z);
  outKmS2.set(x,y,z);if(!finite3(outKmS2))throw new RangeError('PN acceleration overflow');return outKmS2;
}
