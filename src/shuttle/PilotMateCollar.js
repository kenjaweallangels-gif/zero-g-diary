import {Group,Mesh,MeshStandardMaterial,BufferGeometry,Float32BufferAttribute,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {h1Lathe,H1_TRANSFER} from '../station/parts/H1Transfer.js';
import {PILOT_CABIN_DIMENSIONS as C} from './PilotCabinLayout.js';
import {PILOT_NECK_MATERIAL as N} from './PilotCabinShell.js';

/** Authored welded ship-side reducer, in port metres (+Z outwards). Its land
 * matches the existing H1 tube face; no legacy port/crew opening is filled.
 * The captured gasket is shown in its closed reference section. This is dry
 * construction, NOT a leak/elasticity/load model or sealed-mate authority.
 * The constrained departure stroke clears the existing forward capture proxy
 * plus40mm; a short stroke left the wide collar inside its narrow annular gap. */
export const PILOT_MATE_COLLAR=Object.freeze({facets:H1_TRANSFER.facets,neckApothemM:N.outerApothemM,landInnerM:1.180,landOuterM:1.190,landFrontM:.002,landBackM:.026,landBoreBackM:.014,rootBoreFrontM:.168,rootOuterM:.700,rootFrontM:.180,rootBackM:.230,sealInnerM:1.183,sealOuterM:1.187,sealFrontM:0,sealBackM:.004,grooveFloorM:.004,releaseStrokeM:H1_TRANSFER.captureProxyFrontM+.04});
// Equivalent capture wrench, still not a contact/petal fit proof. The longer
// collar requires a20cm acquisition range and18cm guide target outside H1.
// A softer1/s spring fits that travel inside the existing250J energy reserve;
// force, torque, alignment, speed and remaining-energy refusals stay enforced.
export const PILOT_MATE_CAPTURE=Object.freeze({axialM:PILOT_MATE_COLLAR.releaseStrokeM+.04,frequency:1});
export const PILOT_MATE_RETURN=Object.freeze({maxAxialM:20,standOffM:PILOT_MATE_COLLAR.releaseStrokeM+.02});
const D=PILOT_MATE_COLLAR,V=(x,y,z)=>new Vector3(x,y,z),bodyZ=z=>z+C.dockingPlaneZ;
const outerZ=r=>D.landBackM+(D.landOuterM-r)*(D.rootFrontM-D.landBackM)/(D.landOuterM-D.rootOuterM);
export function pilotMateCollarProfiles(){
 // A real recessed seat: the rubber occupies the groove and bridges the2mm
 // face gap to the station. Its radial edges remain inside the14mm H1 rim.
 return{
  shell:[[D.neckApothemM,D.rootBoreFrontM],[D.landInnerM,D.landBoreBackM],[D.landInnerM,D.landFrontM],[D.sealInnerM,D.landFrontM],[D.sealInnerM,D.grooveFloorM],[D.sealOuterM,D.grooveFloorM],[D.sealOuterM,D.landFrontM],[D.landOuterM,D.landFrontM],[D.landOuterM,D.landBackM],[D.rootOuterM,D.rootFrontM],[D.rootOuterM,D.rootBackM],[D.neckApothemM,D.rootBackM]],
  seal:[[D.sealInnerM,D.sealFrontM],[D.sealOuterM,D.sealFrontM],[D.sealOuterM,D.sealBackM],[D.sealInnerM,D.sealBackM]],
 };
}
function rib(angle){
 const points=[[D.rootOuterM,D.rootFrontM],[.99,outerZ(.99)],[D.rootOuterM,D.rootBackM]],p=[],normal=V(0,0,0),a=V(0,0,0),b=V(0,0,0),positions=[],cos=Math.cos(angle),sin=Math.sin(angle);
 for(const t of[-.004,.004])for(const[r,z]of points)p.push(V(r*cos-t*sin,r*sin+t*cos,bodyZ(z)));
 const centre=V(0,0,0);for(const v of p)centre.addScaledVector(v,1/6);
 for(const face of[[0,1,2],[3,5,4],[0,3,4],[0,4,1],[1,4,5],[1,5,2],[2,5,3],[2,3,0]]){
  let[x,y,z]=face;normal.subVectors(p[y],p[x]).cross(a.subVectors(p[z],p[x]));b.copy(p[x]).add(p[y]).add(p[z]).multiplyScalar(1/3).sub(centre);if(normal.dot(b)<0)[y,z]=[z,y];for(const i of[x,y,z])positions.push(...p[i].toArray());
 }
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.computeVertexNormals();return g;
}
export function createPilotMateCollar(){
 const group=new Group();group.name='PilotH1MateCollar';const metal=new MeshStandardMaterial({color:0x8e9b9f,metalness:.66,roughness:.36}),rubber=new MeshStandardMaterial({color:0x242b2c,metalness:0,roughness:.86}),profiles=pilotMateCollarProfiles(),geometries=[];
 const add=(name,geometry,material)=>{const m=new Mesh(geometry,material);m.name=name;m.castShadow=m.receiveShadow=true;m.userData.noBatch=true;group.add(m);geometries.push(geometry);return m;};
 for(const[name,profile]of Object.entries(profiles)){const g=h1Lathe(profile);g.translate(0,0,C.dockingPlaneZ);add('pilot-mate:'+name,g,name==='seal'?rubber:metal);}
 const ribs=[];for(let i=0;i<8;i++)ribs.push(rib(i*Math.PI/4));const merged=mergeGeometries(ribs);for(const g of ribs)g.dispose();add('pilot-mate:welded-ribs',merged,metal);
 return{group,geometries,materials:[metal,rubber],manifest:Object.freeze({dimensions:D,authored:true,pressureQualified:false,sealState:'closed-reference-section',stationFaceInnerM:H1_TRANSFER.inner.at(-1)[0],stationFaceOuterM:H1_TRANSFER.inner.at(-1)[0]+H1_TRANSFER.thickness,draws:3,ribs:8}),dispose(){group.removeFromParent();for(const g of geometries)g.dispose();metal.dispose();rubber.dispose();}};
}
