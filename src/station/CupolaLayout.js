/** Shared pressure-envelope dimensions, metres; +Y runs from the node towards nadir. */
export const CUPOLA = Object.freeze({
  baseInsideRadius: 2.50, windowBaseDepth: 1.16, windowTopDepth: 4.26,
  windowBaseRadius: 3.10, windowTopRadius: 0,
  domeRadius: 3.10, paneInnerRadius: 3.075, paneOuterRadius: 3.105,
  sectors: 8, latitudes: Object.freeze([.055, Math.PI/6, Math.PI/3, Math.PI/2]),
  nadirClearRadius: 0, nadirPaneRadius: 0, frameThickness: .10,
});

/** Preserved helper for historical map consumers; the new envelope is circular. */
export function cupolaHexRadius(angle, radius) { return radius; }

export const OBSERVATORY = Object.freeze({
  stationX: -18.5, stationY: -10.45,
  eye: Object.freeze([-.95, 1.75, -.45]), optic: Object.freeze([-.95, 2.45, -.45]),
  panel: Object.freeze([-.10, 2.20, -.50]), screen: Object.freeze([-.10, 2.80, -.50]),
});

/** Conservative faceted containment of the hemisphere, below the actual inner pane by >=30 mm.
 * More planes than a frustum are needed because a true dome cannot be represented by six walls. */
export function cupolaPlanes() {
  const planes=[],r=3.015,segments=32,rings=8;
  for(let j=0;j<=rings;j++)for(let i=0;i<(j?segments:1);i++) {
    const t=j*Math.PI/(2*rings),a=i*Math.PI*2/segments;
    const n=[Math.sin(t)*Math.cos(a),Math.cos(t),Math.sin(t)*Math.sin(a)];
    planes.push({normal:n,offset:r*.990+ n[1]*CUPOLA.windowBaseDepth});
  }
  planes.push({normal:[0,-1,0],offset:-(CUPOLA.windowBaseDepth-.025)});
  return planes;
}
