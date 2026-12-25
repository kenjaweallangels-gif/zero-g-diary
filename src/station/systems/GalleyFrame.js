import {formedCover} from './FormedCover.js';
import {MOUNTING_RAIL} from '../interior/MountingRailProfile.js';
import {MERIDIAN_GALLEY} from '../MeridianLayout.js';
import {GALLEY_UTILITY as U} from './GalleyUtilityLayout.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';

/** Authored 3 mm returned frame and external rail clamps, not solid load-bearing bars.
 * Clamps wrap the existing rail without fictitious drilling through it. No structural certification. */
export function buildGalleyFrame(B,g){
 const M=B.mats,gauge=.003,track=MERIDIAN_GALLEY.trackAcross,trackInner=track-MOUNTING_RAIL.width/2,
  trackOuter=track+MOUNTING_RAIL.width/2,pad=.0045,outer=trackInner-pad,
  railBack=MOUNTING_RAIL.standOff-MOUNTING_RAIL.depth/2,railFront=MOUNTING_RAIL.standOff+MOUNTING_RAIL.depth/2;
 // These two unrotated sheets share the assembly Y rolling/brush direction; batching may translate them.
 // Keep the original finish/F0 and map, with one separate material instead of per-part texture copies.
 const uprightMetal=manufacturedSurface(B.ctx,`${B.name} lengthwise brushed uprights`,{family:'metal',color:M.metal.color.clone(),roughness:M.metal.roughness,
  profile:{axes:[0,1,0,-1,0,0,0,0,1]}});B.materials.add(uprightMetal);
 const panel=B.mesh(g,formedCover(2.06,2*outer,.024,{ports:[U.waterInlet,U.powerInlet,...U.powerPasses]}),M.paint,'Returned thin-sheet galley utility backplane');panel.position.z=-.37;g.userData.backplate=panel;
 for(const x of [-1.025,1.025]){const upright=B.mesh(g,formedCover(.05,2*outer,.44,{sheet:gauge,radius:.008}),uprightMetal,'Closed-gauge returned frame upright');upright.position.set(x,0,-.14);}
 for(const side of [-1,1]){
  B.box(g,[0,side*(outer-gauge/2),-.14],[2,gauge,.44],M.metal,'Open-channel cross-member load flange');
  for(const z of [-.36+gauge/2,.08-gauge/2])B.box(g,[0,side*(outer-(.04+gauge)/2),z],[2,.04-gauge,gauge],M.metal,'Returned cross-member web, clear of cassette cavity');
  for(const x of [-.96,.96]){
   const jawHeight=trackOuter-outer,jawY=side*(trackOuter+outer)/2;
   B.box(g,[x,jawY,railBack-.004],[.08,jawHeight,.008],M.metal,'Rail clamp rear jaw, touching rail rear face');
   B.box(g,[x,jawY,railFront+.004],[.08,jawHeight,.008],M.metal,'Rail clamp front jaw, touching rail front face');
   B.box(g,[x,side*(trackOuter+.004),MOUNTING_RAIL.standOff],[.08,.008,MOUNTING_RAIL.depth+.016],M.metal,'Rail clamp outer bridge, clear of rail solid');
   B.box(g,[x,side*(outer+pad/2),MOUNTING_RAIL.standOff],[.08,pad,MOUNTING_RAIL.depth],M.rubber,'Compressed rail isolator linking frame to rail');
   const screw=B.band(g,[x,side*(trackOuter+.004),railFront+.010],.0012,.0035,.004,M.steel,'Captive clamp preload head outside the rail envelope');screw.rotation.x=Math.PI/2;
  }
 }
 const shelfBottom=-.781,channelFloor=-outer+gauge;
 for(const bay of [-.525,.525])for(const offset of [-.30,.30])B.box(g,[bay+offset,(channelFloor+shelfBottom)/2,-.18],[.06,shelfBottom-channelFloor,.26],M.metal,'Cassette support spacer seated on channel and bottom shelf');
 g.userData.frameProfile={gauge,outerHalfHeight:outer,trackAcross:track,rail:MOUNTING_RAIL};
}
