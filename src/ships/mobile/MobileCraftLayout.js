// Fictional layout proposal in metres. These are reserved proxies, not measured crew or EVA-07 envelopes.
export const MOBILE_LAYOUT = Object.freeze({
 id:'mobile-group-layout-v1', state:'isolated_static_proposal', ordinaryInstalled:false,
 floorY:-.90, roofY:1.15, shellBuildUpM:.05,
 crossSection:[[-1.60,-.9],[1.60,-.9],[1.70,-.75],[1.70,.95],[1.50,1.15],[-1.50,1.15],[-1.70,.95],[-1.70,-.75]],
 shellZ:[-4.05,4.95], seatX:[-.97,.97], seatZ:[-2.6,-.9,.8],
 standingProxyM:[.85,1.95,.75], seatedReservationM:[.85,1.55,1.10],
 suitStorageM:[.85,1.95,.8], suitStorageX:[-1.16,1.16], suitStorageZ:2,
 airlock:{innerZ:2.65,outerZ:4.95,sideX:.7,radius:.625,centreY:.10,leafRadius:.66,hingeX:.70,leafThickness:.04},
 floatingSuitProxyM:[.85,.75,1.95],
 qualification:{dimensionsAccepted:false,bodyRig:false,restraintForces:false,pressure:false,massInertia:false,aerodynamics:false,propulsion:false,carrier:false,lunarMission:false}
});
export function mobileSeatReservations(){
 return MOBILE_LAYOUT.seatZ.flatMap((z,row)=>MOBILE_LAYOUT.seatX.map((x,col)=>({
  id:`seat-${row}-${col}`,role:row===0?'pilot':'passenger',centre:[x,.415,z-.16],size:[...MOBILE_LAYOUT.seatedReservationM],
  approach:{centre:[x,.075,z-.83],size:[...MOBILE_LAYOUT.standingProxyM]}
 })));
}
// This restricts inspection poses only; it is not a pressure/actuator interlock.
export function validateInspectionHatches(inner,outer){
 if(![inner,outer].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw new RangeError('Hatch pose must be finite in [0,1]');
 if(inner>0&&outer>0)throw new RangeError('Inspection refuses two open hatch poses');
 return {inner,outer};
}
