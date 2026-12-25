import {Vector3} from 'three';
import {PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
import {createPilotGripTrappedBore} from './PilotHatchGrips.js';

/** Cold oriented material volume of the declared closed source solids. Weld
 * duplicate vertices only within1e-7m. Reject open/reversed/nonmanifold geometry;
 * this is not a general mesh union or an arbitrary overlapping-parts solver. */
export function closedHardwareVolume(geometry){
  const p=geometry?.attributes?.position,ix=geometry?.index,count=ix?.count??p?.count;if(!p||!Number.isInteger(count)||count<12||count%3)throw new RangeError('A closed triangle solid is required');
  const keys=[],edges=new Map(),a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3(),delta=new Vector3();let value=0;
  for(let i=0;i<p.count;i++){a.fromBufferAttribute(p,i);if(![a.x,a.y,a.z].every(Number.isFinite))throw new RangeError('Nonfinite volume vertex');keys.push([a.x,a.y,a.z].map(v=>Math.round(v*1e7)).join(','));}
  for(let i=0;i<count;i+=3){const ids=[0,1,2].map(k=>ix?ix.getX(i+k):i+k);a.fromBufferAttribute(p,ids[0]);b.fromBufferAttribute(p,ids[1]);c.fromBufferAttribute(p,ids[2]);if(normal.subVectors(b,a).cross(delta.subVectors(c,a)).lengthSq()<1e-24)throw new RangeError('Degenerate volume triangle');value+=a.dot(normal.crossVectors(b,c))/6;
    for(let j=0;j<3;j++){const u=keys[ids[j]],v=keys[ids[(j+1)%3]];if(u===v)throw new RangeError('Unresolved volume edge');const key=u<v?u+'|'+v:v+'|'+u;let e=edges.get(key);if(!e){e={count:0,orientation:0};edges.set(key,e);}e.count++;e.orientation+=u<v?1:-1;}
  }
  if(!(value>0&&Number.isFinite(value))||[...edges.values()].some(e=>e.count!==2||e.orientation!==0))throw new RangeError('Open, reversed or nonmanifold volume');return value;
}

/** Declared closed-design component ledger, never a live pressure authority.
 * Source QA checks the additive nonoverlapping interfaces and that other H1
 * fittings are outside the primary envelope. New components require that audit
 * again. Only the passage-side rail has a trapped cavity in this inventory;
 * cabin-side fittings/doublers are already inside excluded ship envelopes. */
export function measurePilotVestibuleHardware({design,shipHatch,hinge,grips}={}){
  if(design?.kind!=='closed-design-primary-envelope'||!Number.isFinite(design.primaryVoidUpperM3)||shipHatch?.departureSafe!==true||!hinge?.fixed||!hinge?.moving||!grips?.group)throw new Error('Real closed source hardware and primary volume are required');
  if(!hinge.moving.position.equals(shipHatch.pivot)||!grips.group.position.equals(shipHatch.pivot)||!hinge.moving.quaternion.equals(shipHatch.rotation)||!grips.group.quaternion.equals(shipHatch.rotation))throw new Error('Hardware does not match its closed mechanism');
  const expected=new Set(['faceted-neck-reinforcing-collar']);for(const cy of[-.25,.25]){expected.add(`bored-moving-ear:${cy}`);expected.add(`captured-pin:${cy}`);for(const side of[-1,1])for(const part of['bored-fixed-cheek','thrust-washer','pin-spacer','pin-head'])expected.add(`${part}:${cy}:${side}`);}
  const rows=[],meshes=[...hinge.fixed.children,...hinge.moving.children];let hingeMetalM3=0,externalGripMetalM3=0;
  for(const mesh of meshes){if(!mesh.isMesh||!expected.delete(mesh.name)||!mesh.scale.equals(new Vector3(1,1,1)))throw new Error('Unknown/duplicate/scaled hinge component');if(mesh.name.startsWith('thrust-washer:')&&mesh.geometry.userData.pilotVent?.lastAngleRad!==2*Math.PI/64)throw new Error('Pin clearances require the actual vented washers');const volumeM3=closedHardwareVolume(mesh.geometry);rows.push(Object.freeze({part:mesh.name,region:'passage',kind:'metal',volumeM3}));hingeMetalM3+=volumeM3;}
  if(expected.size||meshes.length!==21)throw new Error('Incomplete hinge inventory');
  const gripNames=new Set();for(const side of[-1,1]){gripNames.add(`hollow-grab-rail:${side}`);for(const x of[-.15,.15])for(const part of['weld-pad','internal-doubler'])gripNames.add(`${part}:${side}:${x}`);}
  for(const mesh of grips.group.children){if(!mesh.isMesh||!gripNames.delete(mesh.name)||!mesh.scale.equals(new Vector3(1,1,1)))throw new Error('Unknown/duplicate/scaled grip component');const passage=mesh.name==='hollow-grab-rail:-1'||mesh.name.startsWith('weld-pad:-1:'),volumeM3=closedHardwareVolume(mesh.geometry);rows.push(Object.freeze({part:mesh.name,region:passage?'passage':'already-excluded-ship-interior',kind:'metal',volumeM3}));if(passage)externalGripMetalM3+=volumeM3;}
  if(gripNames.size)throw new Error('Incomplete grip inventory');
  // Retain the actual leaf attachment convention; these welded pad endpoints
  // close the bore on the passage side without piercing the pressure skin.
  if(grips.contacts?.length!==4||grips.contacts.some(c=>c.padPlaneZ!==c.side*H.thicknessM/2))throw new Error('Unknown welded rail closure');
  const bore=createPilotGripTrappedBore(-1);let trappedRailM3;try{trappedRailM3=closedHardwareVolume(bore);}finally{bore.dispose();}
  const displacementM3=hingeMetalM3+externalGripMetalM3+trappedRailM3,netGeometryM3=design.primaryVoidUpperM3-displacementM3;if(!(netGeometryM3>0))throw new Error('Displacement exceeds the primary void');
  rows.push(Object.freeze({part:'passage-rail-welded-bore',region:'passage',kind:'isolated-air',volumeM3:trappedRailM3}));
  return Object.freeze({kind:'closed-design-hardware-ledger',rows:Object.freeze(rows),primaryVoidUpperM3:design.primaryVoidUpperM3,hingeMetalM3,externalGripMetalM3,trappedRailM3,displacementM3,netGeometryM3,ventedPinBores:2,inventoryKnown:false,pressureQualified:false,scope:'Declared source geometry at the initial closed pose; no leak, temperature, initial gas, live seal, arbitrary added fitting or structural qualification.'});
}
