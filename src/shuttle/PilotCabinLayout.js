import {Vector3,Quaternion} from 'three';
import {createPilotCabinHarness} from './PilotCabinHarness.js';

/** Authored two-seat orbital capsule, not a Dragon/Orion reconstruction. Body-Z
 * forward, docking planeZ=-4m, CoM at0. Gross envelope is not net usable volume.
 * NASA crew-systems/HIDH inform reach/restraint/ingress requirements; all dimensions
 * below are prototype choices. This static clearance fixture has no hatch actuator,
 * pressure model, full-body rig or station-side connection yet. */
export const PILOT_CABIN_DIMENSIONS=Object.freeze({
  forwardZ:-2.7,aftZ:-.6,forwardRadius:.88,aftRadius:1.72,facets:64,
  neckFrontZ:-4.15,neckPhysicalEndZ:-2.7,neckContainmentEndZ:-1.75,neckRadius:.65,dockingPlaneZ:-4,
  seatX:.68,eyeY:.55,eyeZ:-1.35,boardingHighY:.96,
});
const V=(x,y,z)=>new Vector3(x,y,z);
const box=(name,center,halfSize,quaternion=new Quaternion())=>({type:'box',name,center,halfSize,quaternion});

export function createPilotCabinLayout({hatchOpen=false,hatchCollider=null,hatchColliders=null}={}){
  if(hatchCollider!==null&&(!hatchCollider.a?.isVector3||!hatchCollider.b?.isVector3||hatchCollider.type!=='cyl'||!Number.isFinite(hatchCollider.r)||hatchCollider.r<=0||![hatchCollider.a.x,hatchCollider.a.y,hatchCollider.a.z,hatchCollider.b.x,hatchCollider.b.y,hatchCollider.b.z].every(Number.isFinite)||hatchCollider.a.distanceToSquared(hatchCollider.b)<1e-12))throw new RangeError('Invalid dynamic cabin hatch collider');
  if(hatchColliders!==null&&(!Array.isArray(hatchColliders)||!hatchColliders.length||hatchCollider||hatchColliders.some(c=>!c||!['box','cyl','capsule','prism'].includes(c.type))))throw new RangeError('Invalid complete cabin hatch collider set');
  const d=PILOT_CABIN_DIMENSIONS,slope=(d.aftRadius-d.forwardRadius)/(d.aftZ-d.forwardZ),cos=Math.cos(Math.PI/d.facets),planes=[];
  for(let i=0;i<d.facets;i++){
    const angle=i*2*Math.PI/d.facets,normal=V(Math.cos(angle),Math.sin(angle),-slope*cos),length=normal.length();
    planes.push({normal:normal.multiplyScalar(1/length),offset:(d.forwardRadius-slope*d.forwardZ)*cos/length});
  }
  planes.push({normal:V(0,0,-1),offset:-d.forwardZ},{normal:V(0,0,1),offset:d.aftZ});
  const volumes=[{type:'convex',name:'cabin-envelope',planes},{type:'cyl',name:'neck-overlap',a:V(0,0,d.neckFrontZ),b:V(0,0,d.neckContainmentEndZ),r:d.neckRadius,passage:true}];
  const solids=[],seats=[],handControllers=[];
  for(const sign of [-1,1]){
    const x=sign*d.seatX,id=sign<0?'pilot':'companion';
    solids.push(box(`${id}:pan`,V(x,-.55,-1.2),V(.45,.04,.3)),box(`${id}:back`,V(x,.05,-.85),V(.45,.4,.04)));
    // Authored cantilever cradle: pan saddles meet two closed-section rails,
    // whose rear ends meet bolted feet at the actual aft bulkhead. These are
    // conservative crew solids, not a stress/crash-load certification.
    for(const side of [-1,1]){
      const railX=x+side*.32;
      solids.push(box(`${id}:pan-rail:${side}`,V(railX,-.63,-1.034),V(.02,.02,.426)));
      solids.push(box(`${id}:pan-foot:${side}`,V(railX,-.63,-.606),V(.052,.052,.006)));
      for(const z of [-1.35,-1.02])solids.push(box(`${id}:pan-saddle:${side}:${z}`,V(railX,-.61,z),V(.03,.02,.025)));
    }
    for(const side of [-1,1])solids.push(box(`${id}:arm:${side}`,V(x+side*.50,-.12,-1.15),V(.035,.035,.25)));
    // One authored fixed, isometric six-axis grip on the outboard armrest.
    // A raised inboard grip would obstruct the retained central ingress curve.
    // Force sensing is represented by the existing command source, not by a
    // second force solver or a claim of measured human/hardware biomechanics.
    const controller=box(`${id}:hand-controller`,V(x+sign*.50,0,-1.34),V(.055,.095,.085));solids.push(controller);
    handControllers.push({id:controller.name,seatId:id,armName:`${id}:arm:${sign}`,grip:V(controller.center.x,.025,-1.348),shoulder:V(x+sign*.215,d.eyeY-.275,d.eyeZ+.06),role:'six-axis-isometric'});
    for(const y of [-.25,.25])solids.push(box(`${id}:wall-support:${y}`,V(x,y,-.73),V(.04,.04,.13)));
    solids.push(box(`${id}:console`,V(sign*.67,.3,-1.95),V(.20,.15,.05),new Quaternion().setFromAxisAngle(V(1,0,0),-Math.PI/12)));
    const mountStart=V(sign*.86,.3,-1.95),direction=V(sign,0,0);let distance=Infinity;
    for(let i=0;i<d.facets;i++){const p=planes[i],denominator=p.normal.dot(direction);if(denominator>0)distance=Math.min(distance,(p.offset-p.normal.dot(mountStart))/denominator);}
    solids.push({type:'capsule',name:`${id}:console-wall-standoff`,a:mountStart,b:mountStart.clone().addScaledVector(direction,distance),radius:.025,wallAnchor:true});
    // Entry is already on the ship side of the dock: no station/hatch crossing claim.
    const route=[
      {eye:V(0,0,-3),bodyBack:V(0,0,-1),look:new Quaternion().setFromAxisAngle(V(0,1,0),Math.PI)},
      {eye:V(0,0,-1.65),bodyBack:V(0,0,-1),look:new Quaternion().setFromAxisAngle(V(0,1,0),Math.PI)},
      {eye:V(0,d.boardingHighY,-1.65),bodyBack:V(0,-1,0),look:new Quaternion()},
      {eye:V(0,d.boardingHighY,-1.45),bodyBack:V(0,-1,0),look:new Quaternion()},
      {eye:V(x,d.boardingHighY,-1.45),bodyBack:V(0,-1,0),look:new Quaternion()},
      {eye:V(x,d.eyeY,d.eyeZ),bodyBack:V(0,-1,0),look:new Quaternion()},
    ];
    seats.push({id,eye:V(x,d.eyeY,d.eyeZ),look:new Quaternion(),bodyBack:V(0,-1,0),route});
  }
  const cabinHarness=createPilotCabinHarness(solids,planes);solids.push(...cabinHarness.solids);
  if(hatchColliders)solids.push(...hatchColliders);
  else if(hatchCollider)solids.push(hatchCollider);
  else if(!hatchOpen)solids.push({type:'cyl',name:'closed-hatch-snapshot',a:V(0,0,-4.03),b:V(0,0,-3.97),r:.66});
  const h=d.aftZ-d.forwardZ,frustumVolumeM3=Math.PI*h/3*(d.forwardRadius**2+d.forwardRadius*d.aftRadius+d.aftRadius**2),neckVolumeM3=Math.PI*d.neckRadius**2*(d.neckPhysicalEndZ-d.dockingPlaneZ);
  return {dimensions:d,volumes,solids,seats,handControllers,cabinHarness:cabinHarness.harnesses,hatchOpen:hatchCollider||hatchColliders?null:hatchOpen,staticSnapshot:!hatchCollider&&!hatchColliders,idealCircularEnvelopeVolumeM3:frustumVolumeM3+neckVolumeM3};
}
