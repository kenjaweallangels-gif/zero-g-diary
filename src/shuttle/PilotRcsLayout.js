/** Authored compact service-module layout for this prototype cabin/cover.
 * Positions are real force application points, not render offsets. The legacy
 * symmetric bench remains RcsBank's default; armM there is the solver's torque
 * weighting scale, not a replacement for each actual geometric lever arm.
 * No measured spacecraft, qualified feed/thermal layout or mass ledger implied. */
export const PILOT_RCS_LAYOUT=Object.freeze({lateralRadiusM:1.8,axialM:.45,axialJetHalfSpanM:1.3});
export function pilotRcsPositions(){
  const p=new Float64Array(72),d=PILOT_RCS_LAYOUT;let j=0;
  // Match RcsBank's stable direction/jet ordering; opposite nozzles share one
  // bored manifold. Both signs of each coordinate preserve CoM symmetry.
  for(let axis=0;axis<3;axis++)for(const sign of[-1,1])for(const a of[-1,1])for(const b of[-1,1]){
    const k=(axis+1)%3,l=(axis+2)%3;
    p[j*3+k]=a*(axis===2?d.axialJetHalfSpanM:k===2?d.axialM:d.lateralRadiusM);
    p[j*3+l]=b*(axis===2?d.axialJetHalfSpanM:l===2?d.axialM:d.lateralRadiusM);j++;
  }
  return p;
}
