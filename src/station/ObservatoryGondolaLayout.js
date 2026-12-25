/** Authored, fictional habitat/instrument dimensions in metres and joint limits in radians.
 * These are design envelopes, not proof of clearance or flight-qualified hardware. */
const DEG=Math.PI/180;
const seatEye=Object.freeze([0,-1.05,-1.60]),rearEntry=Object.freeze([0,-4.70,0]);
export const GONDOLA_LAYOUT=Object.freeze({
  pivot:Object.freeze([-67,0,0]),
  baseRoll:Math.PI/2, sphereRadius:4.8, shellThickness:.16, embedFraction:.18,
  sweepRadius:14.8, // Conservative complete moving envelope, independent of sampled joint poses.
  floorY:-2.65, tubeOffsetZ:-7.925, tubeJoinZ:-3.175,
  ota:Object.freeze({frontZ:-5.55,rearZ:4.75,length:11.1,diameter:7.2,aperture:6}),
  capsule:Object.freeze({frontZ:-4.8,rearZ:4.8,radius:4.8}),
  seatEye,eye:seatEye,ocular:Object.freeze([0,-1.05,-2.20]),rearEntry,entry:rearEntry,
  bridge:Object.freeze({fixedTipZ:0,fixedX:-61.90,stroke:.32,clearRadius:.92,speedMps:.12,accelerationMps2:.15}),
  minAz:-135*DEG,maxAz:135*DEG,minEl:-5*DEG,maxEl:85*DEG,
  maxSpeed:3*DEG,maxAcceleration:1*DEG,
  // Assumed moving assembly inertia; the controller reports inferred drive work/reaction torque.
  inertiaAzKgM2:250000,inertiaElKgM2:170000,
  manualMaxSpeed:.10*DEG,manualMaxAcceleration:.02*DEG,
  hatchSpeed:.65,hatchAcceleration:1.5,captureSeconds:1.5,releaseSeconds:1.5,
  parkAngleTolerance:1e-5,parkSpeedTolerance:1e-6,maxFrameStep:.25,integrationStep:1/120,
  pressureKpa:101.3,pressureToleranceKpa:.5,equalizationKpaPerS:2,
  // One seated crew member; consumables and reserve margins are declared simulation assumptions.
  resources:Object.freeze({backupWh:500,oxygenKg:.12,co2CapacityKg:.14,maxSessionSeconds:7200,
    baseWatts:220,motorEfficiency:.7,motorIdleWatts:60,oxygenKgPerS:1e-5,co2KgPerS:1.16e-5,
    returnReserveWh:60,returnReserveOxygenKg:.015,returnReserveCo2Kg:.015,manualInputWatts:100}),
});
