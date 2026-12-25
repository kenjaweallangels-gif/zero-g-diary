import { GONDOLA_LAYOUT as G } from './ObservatoryGondolaLayout.js';

/** Axial pressure passage from the de-spun aft habitat hub to the terminal observatory. */
export const OBSERVATORY_LAYOUT=Object.freeze({
  zone:'observatory',center:Object.freeze([(-47+G.bridge.fixedX)/2,0,0]),axis:Object.freeze([-1,0,0]),
  startX:-47,endX:G.bridge.fixedX,length:-47-G.bridge.fixedX,outerRadius:1.08,innerRadius:.96,linerOuterRadius:1.01,
  eye:Object.freeze([G.bridge.fixedX+1.8,0,0]),gimbal:G.pivot,tubeLength:G.ota.length,tubeDiameter:G.ota.diameter,aperture:G.ota.aperture,
});
