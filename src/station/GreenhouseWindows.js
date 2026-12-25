/** Authored existing greenhouse glazing dimensions in metres, shared by both views.
 * These are geometric apertures, not pressure/thermal glazing qualification. */
export const GREENHOUSE_WINDOW=Object.freeze({centre:.4,halfLength:4.5,halfWidth:.35,
  normals:Object.freeze([[0,1,0],[1,0,0],[-1,0,0]].map(Object.freeze))});
