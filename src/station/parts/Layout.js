/**
 * Station layout constants (meters, station frame: +X prograde, +Y zenith, +Z = X x Y).
 * Shared attachment coordinates. Clearance is checked separately against the constructed meshes.
 * Aft telescope -> habitat hub -> inhabited cluster -> forward power/thermal service spine.
 * The truss keeps all 32 original 5.5 m bays; its origin moves by exactly seven bays.
 */
export const LAYOUT = {
  spineHalf: 88, spineCenterX: 38.5, // 176 m retained, from -49.5 to +126.5
  get spineStart() { return this.spineCenterX-this.spineHalf; },
  get spineEnd() { return this.spineCenterX+this.spineHalf; },
  spineSize: 4.5,         // square section
  clusterY: -8,           // centreline of the pressurised modules (below the spine)
  ringX: -42, ringR: 40, ringTube: 3.5, ringHubR: 5.0,
  arrayJointX: 76, aftArrayJointX: 114.5, arrayInner: 8, arrayLen: 36, arrayWidth: 12,
  radiatorX: [90, 98], radiatorLen: 15, radiatorWidth: 7,
  oruCenters: [104, 62.4], equipmentX: [-9.5, 86.5], palletX: 104,
  transporterX: 54.5, payloadCenters: [123.5, 58],
  hubX: 39,               // docking hub centre (x), on the cluster centreline
  airlock: { x: -18.5, zStart: 2.4, len: 7.2, r: 2.0 },
  stationName: 'АВРОРА',
  stationNameLatin: 'AURORA',
};
