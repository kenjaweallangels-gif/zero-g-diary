import {Matrix4,Quaternion,Vector3} from 'three';
import {sectorAccess,bodyBlocksRay} from './TargetAccess.js';
import {GONDOLA_LAYOUT as L} from '../station/ObservatoryGondolaLayout.js';
import {EARTH_RADIUS_KM} from '../core/constants.js';

/** Geometric planning only. Each candidate is held for the entire forecast orbit;
 * do not combine these masks as if several attitudes existed simultaneously.
 * Solar protection, station structure, slew time/torque and docking remain gates. */
export function surveyAttitudeCoverage(orbit,{start=orbit.simTime||0,horizon=orbit.periodSec,samples=180,points=4096,rolls=[0,90,-90,180],jointMarginDeg=0,includeWindows=false}={}){
 if(!(Number.isInteger(samples)&&samples>=8&&Number.isInteger(points)&&points>=32&&Number.isFinite(horizon)&&horizon>0))throw new RangeError('Invalid attitude coverage sample');
 if(!Number.isFinite(start)||!Array.isArray(rolls)||!rolls.length||!rolls.every(Number.isFinite))throw new RangeError('Invalid attitude/time candidates');
 const margin=jointMarginDeg*Math.PI/180,limits={...L,minAz:L.minAz+margin,maxAz:L.maxAz-margin,minEl:L.minEl+margin,maxEl:L.maxEl-margin};
 if(!(Number.isFinite(jointMarginDeg)&&margin>=0&&limits.minAz<limits.maxAz&&limits.minEl<limits.maxEl))throw new RangeError('Invalid joint margin');
 const directions=[],rows=rolls.map(roll=>({rollDeg:roll,inverse:new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-roll*Math.PI/180),seen:new Uint8Array(points+6),first:new Float64Array(points+6).fill(Infinity)}));
 for(let i=0;i<points;i++){const z=1-2*(i+.5)/points,r=Math.sqrt(1-z*z),angle=i*Math.PI*(3-Math.sqrt(5));directions.push(new Vector3(r*Math.cos(angle),r*Math.sin(angle),z));}
 const state={r:new Vector3(),v:new Vector3(),s:new Vector3(),dateRotation:new Matrix4()},basis=new Matrix4(),x=new Vector3(),y=new Vector3(),z=new Vector3(),d=new Vector3(),earth=new Vector3(),scratch={},baseInverse=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-L.baseRoll);
 orbit.computeState(start,state);y.copy(state.r).normalize();x.copy(state.v).addScaledVector(y,-state.v.dot(y)).normalize();z.crossVectors(x,y);
 // Exact orbit-frame pole/prograde/radial directions supplement the area sample.
 for(const v of [x,y,z])directions.push(v.clone(),v.clone().negate());
 for(let step=0;step<=samples;step++){
  const seconds=horizon*step/samples;orbit.computeState(start+seconds,state);
  y.copy(state.r).normalize();x.copy(state.v).addScaledVector(y,-state.v.dot(y)).normalize();z.crossVectors(x,y);basis.makeBasis(x,y,z).transpose();
  for(let i=0;i<directions.length;i++){
   if(bodyBlocksRay(state.r,directions[i],Infinity,earth,EARTH_RADIUS_KM))continue;
   for(const row of rows){
    if(row.seen[i])continue;
    d.copy(directions[i]).applyMatrix4(basis).applyQuaternion(row.inverse).applyQuaternion(baseInverse);
    if(sectorAccess(d,limits,scratch).reachable){row.seen[i]=1;row.first[i]=seconds;}
   }
  }
 }
 const summaries=rows.map(row=>({rollDeg:row.rollDeg,visibleDirections:row.seen.reduce((a,b)=>a+b,0),totalDirections:directions.length,
  coverageFraction:row.seen.reduce((a,b)=>a+b,0)/directions.length,latestFirstWindowSeconds:Math.max(...row.first.filter(Number.isFinite)),
  missing:directions.flatMap((d,i)=>row.seen[i]?[]:[i])}));
 const complete=summaries.filter(r=>r.visibleDirections===directions.length).sort((a,b)=>Math.abs(a.rollDeg)-Math.abs(b.rollDeg)||a.latestFirstWindowSeconds-b.latestFirstWindowSeconds),best=complete[0]||null;
 return{schema:'aurora-attitude-coverage-v1',scope:'Finite geometric star-direction sample for a held body roll over one forecast interval. Earth occultation and joint stops only; not an executable maneuver or all-pose guarantee.',
  start,horizonSeconds:horizon,samples,jointMarginDeg,uniformDirections:points,exactFrameDirections:6,poses:summaries,
  minimumSingleHeldAttitudeFound:!!best,suggestedRollDeg:best?.rollDeg??null,
  requiresAdditionalSlewFromDefault:!!best&&Math.abs(best.rollDeg)>1e-9,
  outstanding:['Actual station obstruction and telescope offset','Sun/Moon and detector-specific protection','Center of mass/inertia, torque/energy/momentum and docking interlocks','Finite maneuver time before this held-attitude interval','Player/EVA/free-camera and interior frame dynamics'],
  directions:directions.map(d=>d.toArray()),...(includeWindows?{firstWindows:rows.map(r=>Array.from(r.first,t=>Number.isFinite(t)?t:null))}:{})};
}
