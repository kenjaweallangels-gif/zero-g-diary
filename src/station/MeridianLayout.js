// Existing module/aisle dimensions, shared with its newly built equipment. Station metres.
export const MERIDIAN=Object.freeze({x:9,y:-8,length:12,radius:2.6,aisleHalfWidth:1.12,corner:.28});
export const MERIDIAN_GALLEY=Object.freeze({x:5.85,y:MERIDIAN.y,z:-MERIDIAN.aisleHalfWidth,
 trackAcross:MERIDIAN.aisleHalfWidth-MERIDIAN.corner-.02});

// Existing port bay 3, beside the galley and before the real window alcove. No aisle pedestal.
export const MERIDIAN_WARDROOM=Object.freeze({x:7.425,y:MERIDIAN.y,z:-MERIDIAN.aisleHalfWidth,
 width:1.00,height:1.60,trackAcross:MERIDIAN.aisleHalfWidth-MERIDIAN.corner-.02,
 leafWidth:.94,leafDepth:.60,leafThickness:.014,hingeY:.28,hingeZ:.060});
export const WARDROOM_INDEX=Object.freeze({y:-.016,z:.090,travel:.010,
 plateX:-.4855,plateY:.225,plateZ:.095,plateWidth:.170,plateHeight:.180,plateThickness:.003});

// Existing bays 0/1. Controller above the aisle, two passive deck service guards.
export const MERIDIAN_COMMON_LIGHTS=Object.freeze({x:4.275,secondX:5.325,y:MERIDIAN.y,
 wall:MERIDIAN.aisleHalfWidth,trackAcross:MERIDIAN.aisleHalfWidth-MERIDIAN.corner-.02});

// Overhead bay 2, before the retained window bays. Intake and outlet share a
// closed local plenum; this unit does not imply an unbuilt intermodule air duct.
export const MERIDIAN_CIRCULATOR=Object.freeze({x:6.375,y:MERIDIAN.y+MERIDIAN.aisleHalfWidth,z:0,
 trackAcross:MERIDIAN.aisleHalfWidth-MERIDIAN.corner-.02,filterX:-.22,fanX:.22,
 faceZ:.330,filterRadius:.171,travel:.18});
