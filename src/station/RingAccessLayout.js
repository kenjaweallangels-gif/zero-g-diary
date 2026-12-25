import { LAYOUT } from './parts/Layout.js';

/** Invented station transfer passage, shared by its interior and exterior pressure envelope (metres). */
export const RING_ACCESS = Object.freeze({
  shaftX: 0.5,
  shaftBottom: -6.6,
  axisY: -1.0,
  clearRadius: 0.85,
  junctionHalf: 1.0,
  hubPortX: LAYOUT.ringX + 5.1,
  pressureInner: 0.90,
  pressureOuter: 0.915,
  shieldInner: 1.035,
  shieldOuter: 1.05,
});
