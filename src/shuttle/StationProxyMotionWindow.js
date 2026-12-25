import {MAX_SLEW} from '../station/parts/Arrays.js';
import {AIRLOCK_PROXY_RATES} from '../station/parts/Airlock.js';
import {ColliderMotionWindow} from './ColliderMotionWindow.js';
import {ReusableColliderMotionWindow} from './ReusableColliderMotionWindow.js';
import {GONDOLA_LAYOUT as G} from '../station/ObservatoryGondolaLayout.js';
import {immutableMotionModels} from './ImmutableMotionModels.js';

// Station fields are queried many times between refits. A one-primitive leaf
// trades a larger cold tree for fewer exact leaf tests; generic fields and
// explicitly supplied field options/workspaces retain their own layout.
export const STATION_PROXY_FIELD_LEAF_SIZE=1;

/** Adapter for current Station.colliders owners. Declared fixed antenna/dish
 * proxy envelopes stay fixed even when their render meshes turn. This is proxy
 * coverage only. Unknown dynamic roots are refused, never frozen by default.
 * Geometry/state consistency at the anchor is the owners' normal update contract. */
export function stationProxyMotionModels({station,observatory}={}){
  if(!Array.isArray(station?.colliders)||!station.arrays?.ends||!station.radiators?.panels||!station.ringPart?.colliders)throw new RangeError('Actual station motion owners required');
  const registry=new Map(),guard=(object,...keys)=>keys.map(key=>({object,key})),live=(object,key,min=-1e9,max=1e9)=>({object,key,refreshRange:[min,max]}),add=(root,label,pivot,angular,guards=[],angularJumpAllowanceRad=0)=>{
    if(!root||registry.has(root)||!Number.isFinite(angular)||angular<0)throw new RangeError('Invalid/duplicate station proxy owner');registry.set(root,{type:'bounded-rigid',label,pivot,maxAngularSpeedRadS:angular,maxLinearSpeedMps:0,guards,angularJumpAllowanceRad});
  };
  for(const e of station.arrays.ends){if(!Number.isFinite(e.angle))throw new RangeError('Invalid array angle');for(const w of e.wings)add(w.col,'solar-array',e.group.position,MAX_SLEW,[...guard(station.arrays,'update','_syncColliders'),...guard(e,'X0','group','wings'),live(e,'angle'),...guard(w,'center','col'),...guard(w.center,'x','y','z')]);}
  for(const p of station.radiators.panels){if(!Number.isFinite(p.angle))throw new RangeError('Invalid radiator angle');add(p.col,'radiator',p.group.position,MAX_SLEW,[...guard(station.radiators,'update'),...guard(p,'group','col'),live(p,'angle')]);}
  const ring=station.ringPart;if(!Number.isFinite(ring.angularSpeed))throw new RangeError('Invalid ring speed');
  if(!Number.isFinite(ring.angle)||!Array.isArray(ring.dynamic))throw new RangeError('Invalid ring pose');
  for(const d of ring.dynamic){const guards=[...guard(ring,'update','angularSpeed','pivot','dynamic'),live(ring,'angle'),...guard(d,'col','la','lb'),...guard(d.la,'x','y','z')];if(d.lb)guards.push(...guard(d.lb,'x','y','z'));add(d.col,'habitat-ring',ring.pivot,Math.abs(ring.angularSpeed),guards);}
  for(const airlock of[station.airlockPart,station.aftAirlockPart]){
    if(!airlock?.hatchCollider||!airlock.pivot||!(airlock.progress>=0&&airlock.progress<=1))throw new RangeError('Airlock owner required');add(airlock.hatchCollider,'outer-airlock-hatch',airlock.pivot.position,AIRLOCK_PROXY_RATES.outer,[...guard(airlock,'update','_applyHatch','pivot','anchor'),live(airlock,'progress',0,1),live(airlock,'target',0,1),...guard(airlock.anchor.position,'x','y','z'),...guard(airlock.anchor.quaternion,'x','y','z','w')]);
    if(station.colliders.includes(airlock.innerCollider))add(airlock.innerCollider,'inner-airlock-hatch',airlock.innerPivot.position,AIRLOCK_PROXY_RATES.inner,[...guard(airlock,'update','_applyInner','innerPivot'),live(airlock,'innerProgress',0,1),live(airlock,'innerTarget',0,1)]);
  }
  const external=observatory?.external,drive=observatory?.drive,gondola=observatory?.gondola;
  if(external?.collider){
    if(!drive||!gondola||!Number.isFinite(drive.maxSpeed)||drive.maxSpeed<=0||!Number.isFinite(drive.azVelocity)||!Number.isFinite(drive.elVelocity))throw new RangeError('Actual gondola drive limits required');
    for(const key of['_azDemand','_elDemand','_manualAz','_manualEl','actualAz','actualEl'])if(!Number.isFinite(drive[key]))throw new RangeError('Invalid gondola drive state');
    if(!(drive.maxAcceleration>0)||drive.actualAz<drive.minAz||drive.actualAz>drive.maxAz||drive.actualEl<drive.minEl||drive.actualEl>drive.maxEl)throw new RangeError('Invalid gondola drive range');
    // A filtered demand may still retain an earlier, higher speed limit.
    const azCap=Math.max(drive.maxSpeed,Math.abs(drive.azVelocity),Math.abs(drive._azDemand),Math.abs(drive._manualAz)),elCap=Math.max(drive.maxSpeed,Math.abs(drive.elVelocity),Math.abs(drive._elDemand),Math.abs(drive._manualEl));
    const cap=azCap+elCap,guards=[...guard(external,'update','_collisionParts','collider'),...guard(gondola,'_syncTransform','baseQuaternion','pivot'),...guard(gondola.pivot,'x','y','z'),...guard(gondola.baseQuaternion,'x','y','z','w'),...guard(drive,'update','_axis','maxSpeed','maxAcceleration','minAz','maxAz','minEl','maxEl'),live(drive,'azVelocity',-azCap-1e-10,azCap+1e-10),live(drive,'elVelocity',-elCap-1e-10,elCap+1e-10),live(drive,'_azDemand',-azCap-1e-10,azCap+1e-10),live(drive,'_elDemand',-elCap-1e-10,elCap+1e-10),live(drive,'_manualAz',-azCap-1e-10,azCap+1e-10),live(drive,'_manualEl',-elCap-1e-10,elCap+1e-10),live(drive,'actualAz',drive.minAz,drive.maxAz),live(drive,'actualEl',drive.minEl,drive.maxEl)];
    // One controller update has at most thirty servo steps. Include terminal
    // position snaps (1e-10 per axis), even for a very short world interval.
    const servoSteps=Math.ceil(G.maxFrameStep/G.integrationStep)+1,driveJumps=servoSteps*2e-10;
    for(const c of[external.collider,...external.extraColliders])if(c.dynamic===true)add(c,'telescope-gondola',c.pivot,cap,guards,driveJumps);
    const dock=observatory.dock;if(!dock?.exteriorColliders||!dock.hatchCollider)throw new RangeError('Actual gondola dock required');
    for(const c of dock.exteriorColliders)if(c.dynamic===true)add(c,'gondola-cradle',gondola.pivot,azCap,[...guards,...guard(dock,'update','controller','_exteriorParts')],driveJumps);
    const hatch=gondola.hatches.station;if(!Number.isFinite(hatch.maxSpeed)||hatch.maxSpeed<=0||!Number.isFinite(hatch.velocity)||!(hatch.position>=0&&hatch.position<=1))throw new RangeError('Invalid gondola hatch actuator');
    const hinge=dock.hatchPivot.position.clone().applyQuaternion(gondola.baseQuaternion).add(gondola.pivot);
    add(dock.hatchCollider,'gondola-station-hatch',hinge,Math.max(hatch.maxSpeed,Math.abs(hatch.velocity))*Math.PI/2,[...guards,...guard(dock,'update','hatchPivot'),...guard(dock.hatchPivot.position,'x','y','z'),...guard(hatch,'step','maxSpeed','maxAcceleration'),live(hatch,'position',0,1),live(hatch,'velocity',-Math.max(hatch.maxSpeed,Math.abs(hatch.velocity))-1e-10,Math.max(hatch.maxSpeed,Math.abs(hatch.velocity))+1e-10)],servoSteps*1e-6*Math.PI/2);
  }
  const motions=station.colliders.map((c,i)=>{
    if(registry.has(c))return registry.get(c);
    if(c.dynamic===true||c.velocity?.lengthSq()>0||c.omega?.lengthSq()>0)throw new RangeError('Unbounded station proxy root'+i+': '+(c.name||c.type));
    return{type:'static',label:'declared-fixed-proxy'};
  });
  const owners=guard(station,'colliders','arrays','radiators','ringPart','airlockPart','aftAirlockPart');if(observatory)owners.push(...guard(observatory,'external','drive','gondola','dock'));motions[0].guards=[...(motions[0].guards||[]),...owners];return immutableMotionModels(motions);
}

export function createStationProxyMotionWindow({station,observatory,startTimeS,endTimeS,fieldOptions={},fieldWorkspace=null,nominalWorkspace=null}={}){
  const motions=stationProxyMotionModels({station,observatory});if(fieldOptions.rootPaddingM!=null)throw new RangeError('Station motion owns field padding');return new ColliderMotionWindow({colliders:station.colliders,motions,startTimeS,endTimeS,fieldOptions:fieldWorkspace||nominalWorkspace?fieldOptions:{leafSize:STATION_PROXY_FIELD_LEAF_SIZE,...fieldOptions},fieldWorkspace,nominalWorkspace});
}

export function createReusableStationProxyMotionWindow({station,observatory,startTimeS,endTimeS,frameId=0,timePaddingS=1e-8,fieldOptions={}}={}){
  const motions=stationProxyMotionModels({station,observatory});if(fieldOptions.rootPaddingM!=null)throw new RangeError('Station motion owns field padding');return new ReusableColliderMotionWindow({colliders:station.colliders,motions,startTimeS,endTimeS,frameId,timePaddingS,fieldOptions:{leafSize:STATION_PROXY_FIELD_LEAF_SIZE,...fieldOptions}});
}
