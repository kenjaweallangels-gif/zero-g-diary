import {Matrix4,Vector3} from 'three';
import {H1_TRANSFER as T} from '../station/parts/H1Transfer.js';
import {H1_HATCH as H} from '../station/systems/H1HatchModel.js';
import {H1_SEAL_INTERFACE as S} from '../station/systems/H1HatchInterface.js';
import {ROUND_HATCH_LEAF as L} from '../station/interior/RoundHatchSupport.js';
import {PILOT_CABIN_DIMENSIONS as C} from './PilotCabinLayout.js';
import {PILOT_HATCH_DIMENSIONS as P} from './PilotCabinHatch.js';
import {PILOT_NECK_MATERIAL as N} from './PilotCabinShell.js';
import {PILOT_MATE_COLLAR as M} from './PilotMateCollar.js';

const EPS=2e-7;
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=EPS;
const fail=()=>{throw new Error('Closed H1 design geometry is absent or does not match the actual mating frames');};
const integral=(profile,n)=>{let v=0;for(let i=0;i<profile.length;i++){const [r,z]=profile[i],[s,w]=profile[(i+1)%profile.length];v+=(w-z)*(r*r+r*s+s*s)/3;}return n*Math.tan(Math.PI/n)*v;};

/** COLD design measurement at the real initial closed pose. This is a geometric
 * upper bound before secondary hardware displacement, NOT a gas inventory or
 * live seal certificate. It never authorizes a valve, hatch or crew transfer.
 * Hollow ship leaf/neck cavities belong to the ship and must not be counted as
 * vestibule gas. Gland recesses belong to the connected primary envelope.
 * All dimensions are authored, not measured/qualified spacecraft hardware. */
export function measureClosedPilotVestibule({port,stationHatch,shipHatch}={}){
  if(port?.id!=='H1'||!port.position?.isVector3||!port.quaternion?.isQuaternion||!stationHatch?.frame?.isMatrix4||!stationHatch.model?.departureSafe||!shipHatch?.departureSafe)fail();
  const portFrame=new Matrix4().compose(port.position,port.quaternion,new Vector3(1,1,1));
  const relative=portFrame.invert().multiply(stationHatch.frame),e=relative.elements;
  // The actual station hatch faces inward, opposite the outward port/craft Z.
  // Refuse a moved, scaled, rolled or offset hatch instead of reusing a volume.
  const expected=[-1,0,0,0,0,1,0,0,0,0,-1,0,0,0,e[14],1];
  if(!e.every((v,i)=>near(v,expected[i]))||!near(e[14]-S.back,T.inner[0][1])||T.facets!==S.facets||T.facets!==C.facets||!near(M.neckApothemM,N.outerApothemM))fail();
  const rootZ=e[14],leafFaceLocal=H.hingeZ+H.leafOffsetZ-L.depth/2;
  const halfHeight=(leafFaceLocal-S.grooveFloor)/2,halfWidth=S.cordRadius**2/halfHeight;
  if(!(halfHeight>0&&halfHeight<S.cordRadius&&halfWidth<S.grooveHalfWidth&&H.leafRadius*Math.cos(Math.PI/L.segments)>S.meanApothem+halfWidth))fail();
  const seal=stationHatch.seal,positions=seal?.mesh?.geometry?.attributes?.position;
  if(seal?.metrics?.contactSections!==S.facets||positions?.count!==S.facets*S.sectionSegments)fail();
  // Verify all actual Float32 seal vertices against the closed reference. A
  // rotated/open/stale/deformed render seal must not pass as this design pose.
  const scale=1/Math.cos(Math.PI/S.facets);let maximumSealErrorM=0;
  for(let i=0;i<S.facets;i++)for(let j=0;j<S.sectionSegments;j++){
    const phi=-Math.PI/2+(i+.5)*2*Math.PI/S.facets,a=j*2*Math.PI/S.sectionSegments,r=(S.meanApothem+halfWidth*Math.cos(a))*scale,k=i*S.sectionSegments+j;
    const error=Math.hypot(positions.getX(k)-r*Math.cos(phi),positions.getY(k)-r*Math.sin(phi),positions.getZ(k)-(S.grooveFloor+halfHeight+halfHeight*Math.sin(a)));
    maximumSealErrorM=Math.max(maximumSealErrorM,error);if(error>EPS)fail();
  }
  const stationFaceZ=rootZ-leafFaceLocal,profile=[[0,stationFaceZ],[S.meanApothem,stationFaceZ]];
  // Inner half of the ACTUAL discretised seal, from leaf contact to gland floor.
  for(let j=S.sectionSegments/4+1;j<=3*S.sectionSegments/4;j++){
    const a=j*2*Math.PI/S.sectionSegments;profile.push([S.meanApothem+halfWidth*Math.cos(a),rootZ-(S.grooveFloor+halfHeight+halfHeight*Math.sin(a))]);
  }
  const glandInner=S.meanApothem-S.grooveHalfWidth;
  profile.push([glandInner,rootZ-S.grooveFloor],[glandInner,rootZ-S.front],[H.radius,rootZ-S.front],[H.radius,rootZ-S.back],...T.inner.slice(1).map(p=>[...p]));
  // The2mm face gap reaches the INNER edge of the captured mate gasket. Above
  // the lip it returns to the reducer bore, then meets the actual neck heel.
  if(!near(M.landInnerM,T.inner.at(-1)[0])||M.sealFrontM!==0||M.landFrontM>M.sealBackM)fail();
  profile.push([M.sealInnerM,0],[M.sealInnerM,M.landFrontM],[M.landInnerM,M.landFrontM],[M.landInnerM,M.landBoreBackM],[M.neckApothemM,M.rootBoreFrontM],[0,M.rootBoreFrontM]);
  const grossShellM3=integral(profile,T.facets),neckFrontZ=C.neckFrontZ-C.dockingPlaneZ,shipLeafBackZ=P.pivotZM+P.thicknessM/2-C.dockingPlaneZ;
  if(!near(neckFrontZ,shipLeafBackZ)||!(neckFrontZ<M.rootBoreFrontM&&N.outerApothemM<P.radiusM*Math.cos(Math.PI/64)))fail();
  const neckExcludedM3=T.facets*Math.tan(Math.PI/T.facets)*N.outerApothemM**2*(M.rootBoreFrontM-neckFrontZ);
  // Leaf skins enclose an isolated hollow core: exclude the complete64-sided
  // envelope, not just the metal. Its radius is circumradius, unlike the neck.
  const leafExcludedM3=32*Math.sin(2*Math.PI/64)*P.radiusM**2*P.thicknessM;
  const primaryVoidUpperM3=grossShellM3-neckExcludedM3-leafExcludedM3;
  if(!(primaryVoidUpperM3>0))fail();
  return Object.freeze({kind:'closed-design-primary-envelope',frame:'H1 port metres',facets:T.facets,profile:Object.freeze(profile.map(p=>Object.freeze(p))),stationRootZ:rootZ,stationFaceZ,neckFrontZ,shipLeafFrontZ:shipLeafBackZ-P.thicknessM,rootClosureZ:M.rootBoreFrontM,grossShellM3,neckExcludedM3,leafExcludedM3,primaryVoidUpperM3,maximumSealErrorM,netGasVolumeM3:null,inventoryKnown:false,pressureQualified:false,remainingDisplacement:'Hinge/grips/fasteners, trapped secondary cavities and all connected fittings must be audited before using a net gas volume.'});
}
