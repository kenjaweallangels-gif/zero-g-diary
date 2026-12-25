/** Optical angular magnification; does not enlarge or relocate scene objects.
 * 1000x is a game helmet camera capability, not an existing EVA suit spec. */
export const HELMET_MAX_ZOOM=1000;
export const HELMET_BASE_FOV=70;
export function helmetFov(zoom){return 2*Math.atan(Math.tan(HELMET_BASE_FOV*Math.PI/360)/Math.max(1,Math.min(HELMET_MAX_ZOOM,zoom)))*180/Math.PI;}
export function helmetZoomStep(zoom,wheel){return Math.max(1,Math.min(HELMET_MAX_ZOOM,zoom*Math.pow(2,-wheel/2)));}
