// Shared authored slotted extrusion, metres; not a certified aircraft seat-track profile.
export const MOUNTING_RAIL=Object.freeze({width:.025,depth:.016,standOff:.008,slotWidth:.008,slotDepth:.004});
const P=MOUNTING_RAIL,shoulder=(P.width-P.slotWidth)/2;
export const MOUNTING_RAIL_SECTIONS=Object.freeze([
 Object.freeze({y:0,z:-P.slotDepth/2,width:P.width,depth:P.depth-P.slotDepth}),
 ...[-1,1].map(side=>Object.freeze({y:side*(P.slotWidth+shoulder)/2,z:(P.depth-P.slotDepth)/2,width:shoulder,depth:P.slotDepth})),
]);
