import * as T from 'three';
import {routeWebbingAroundSphere,createWebbingRibbon,PILOT_RETURN_SECTION as R} from './PilotRestraintWebbing.js';
import {PILOT_MAIN_STRIP_CUTS_M} from './PilotStockedRestraint.js';
import {PILOT_BUCKLE as B} from './PilotRestraintBuckle.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const authoredProfiles=new WeakSet();
export function isPilotSeatFeedProfile(profile){return authoredProfiles.has(profile);}

// Offline authoring only. The moving body-clearance route is resampled by its
// actual polygonal distance, retaining every fixed inlet/outlet station. Runtime
// may interpolate these working centre/frame profiles and derive a finite tail
// from the measured working length; no stock is deleted by a body/pose switch.
function resample(start,points,count){
 const source=[start,...points],lengths=[0];let length=0;for(let i=1;i<source.length;i++){length+=source[i].distanceTo(source[i-1]);lengths.push(length);}if(!(length>0))throw new RangeError('Feed profile needs a positive working route');
 const result=[];let j=1;for(let i=1;i<=count;i++){const target=length*i/count;while(j<source.length-1&&lengths[j]<target)j++;const span=lengths[j]-lengths[j-1];if(!(span>1e-10))throw new RangeError('Degenerate feed profile station');result.push(source[j-1].clone().lerp(source[j],(target-lengths[j-1])/span));}return result;
}

/** Authored finite2cm buckle-away service motion beside a FIXED sphere proxy.
 * This is a rest-shape table, not cloth dynamics, material strain, hand work,
 * crew capture or an App-installed adjustment mechanism. Heavy route/geometry
 * construction happens once. Runtime representation must retain the same cuts,
 * section and conservative bounds, and qualify all intermediate geometry. */
export function createPilotSeatFeedProfile(options={}){return authorProfile({...options,motionKind:'service',fixedAwayM:0});}
/** A second one-dimensional stage, at the stopped20mm service position. Avoid
 * an unqualified two-dimensional blend of buckle-away and tongue motion. */
export function createPilotSeatBuckleReleaseProfile(options={}){return authorProfile({...options,motionKind:'tongue',fixedAwayM:.020,travelM:B.tongueReleaseM});}
/** First parking section only: a released tongue moves40mm towards the front.
 * The rest of the bypass/fold path is not qualified by this finite cloth stage.
 * It retains the fixed20mm service offset and38mm radial release at its start. */
export function createPilotSeatTongueLiftProfile(options={}){return authorProfile({...options,motionKind:'lift',fixedAwayM:.020,fixedRadialM:B.tongueReleaseM,travelM:.040});}
function authorProfile({mounts,seat,suited=false,travelM=.020,keyframes=9,routeSegments=208,motionKind,fixedAwayM,fixedRadialM=0}={}){
 const anchors=mounts?.anchors?.filter(a=>a.seat===seat?.id).sort((a,b)=>a.index-b.index),finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite);
 if(!mounts?.closedSnapshotOnly||anchors?.length!==5||!finite(seat?.eye)||!finite(seat?.bodyBack)||seat.bodyBack.distanceTo(V(0,-1,0))>1e-9||!seat.look?.isQuaternion||seat.look.angleTo(new T.Quaternion())>1e-9||!Number.isFinite(seat.look.lengthSq())||Math.abs(seat.look.lengthSq()-1)>1e-9)throw new TypeError('Qualified fixed seat/body pose and actual cam anchors are required');
 if(typeof suited!=='boolean'||!Number.isFinite(travelM)||travelM<=0||travelM>(motionKind==='tongue'?B.tongueReleaseM:motionKind==='lift'?.040:.020)||!Number.isInteger(keyframes)||keyframes<3||keyframes>33||!Number.isInteger(routeSegments)||routeSegments<128||routeSegments>512)throw new RangeError('Unsupported finite service-feed table');
 const centre=seat.eye.clone().addScaledVector(seat.bodyBack,.62),radius=suited?.42:.30,basePosition=V(seat.eye.x,centre.y-.13,centre.z-radius-.018),rotation=new T.Quaternion().setFromAxisAngle(V(0,1,0),Math.PI),strips=[];
 basePosition.z-=fixedAwayM;
 for(const anchor of anchors){
  const angle=B.angle0+anchor.index*Math.PI*2/5,radial=V(Math.cos(angle),Math.sin(angle),0),endWidth=V(-Math.sin(angle),Math.cos(angle),0).applyQuaternion(rotation),rows=[];let index=null;
  for(let k=0;k<keyframes;k++){
   const offsetM=travelM*k/(keyframes-1),radialM=fixedRadialM+(motionKind==='tongue'?offsetM:0),awayM=motionKind==='tongue'?0:offsetM,matrix=new T.Matrix4().compose(basePosition.clone().add(V(0,0,-awayM)),rotation,V(1,1,1)),guide=radial.clone().multiplyScalar(.110+radialM).add(V(0,0,R.centreM)).applyMatrix4(matrix),end=radial.clone().multiplyScalar(.083+radialM).add(V(0,0,R.centreM)).applyMatrix4(matrix),points=anchor.prefix.map(p=>p.clone()),start=points.at(-1),curve=routeWebbingAroundSphere(start,guide,centre,radius+.0066,start.clone().sub(points.at(-2)).normalize(),end.clone().sub(guide).normalize());
   points.push(...resample(start,curve,routeSegments),end);let workingM=0;for(let i=1;i<points.length;i++)workingM+=points[i].distanceTo(points[i-1]);const cutM=PILOT_MAIN_STRIP_CUTS_M[anchor.index],extraTailM=cutM-workingM;if(extraTailM<.100)throw new RangeError('Feed cannot consume its minimum finite tail');points.unshift(points[0].clone().addScaledVector(anchor.tailDirection,extraTailM));
   const centres=new Float64Array(points.length*3);for(let i=0;i<points.length;i++){centres[i*3]=points[i].x;centres[i*3+1]=points[i].y;centres[i*3+2]=points[i].z;}
   const geometry=createWebbingRibbon(points,anchor.widthDirection,endWidth,anchor.prefix.length+1,centre,radius),p=geometry.attributes.position,widths=new Float64Array(points.length*3);for(let i=0;i<points.length;i++){widths[i*3]=p.getX(i*4+1)-p.getX(i*4);widths[i*3+1]=p.getY(i*4+1)-p.getY(i*4);widths[i*3+2]=p.getZ(i*4+1)-p.getZ(i*4);}if(index===null)index=geometry.index.array.slice();else if(index.length!==geometry.index.count||index.some((v,i)=>v!==geometry.index.array[i])){geometry.dispose();throw new Error('Feed profile topology changed');}geometry.dispose();rows.push({offsetM,workingM,extraTailM,widths,centres});
  }
  strips.push({anchor,index:anchor.index,cutM:PILOT_MAIN_STRIP_CUTS_M[anchor.index],sectionCount:rows[0].centres.length/3,indices:index,rows});
 }
 const profile={seat:seat.id,suited,centre,radius,headCentre:seat.eye.clone().add(V(0,0,suited?.16:.10)),headRadius:suited?.20:.13,basePosition,rotation,travelM,keyframes,routeSegments,strips,motionKind,fixedAwayM,fixedRadialM,mainStockM:PILOT_MAIN_STRIP_CUTS_M.reduce((a,b)=>a+b,0),prescribedServiceMotionOnly:motionKind!=='lift',firstTongueLiftOnly:motionKind==='lift',clothPhysicsAccepted:false};authoredProfiles.add(profile);return profile;
}

function validateProfile(profile){
 if(!isPilotSeatFeedProfile(profile)||profile.strips?.length!==5||!Number.isFinite(profile.travelM)||profile.travelM<=0)throw new TypeError('A finite authoring feed profile is required');
 for(let i=0;i<5;i++){const s=profile.strips[i];if(s.cutM!==PILOT_MAIN_STRIP_CUTS_M[i]||s.index!==i||!s.rows?.length||s.rows.length!==profile.keyframes||s.rows.some(r=>r.widths?.length!==s.sectionCount*3||!r.widths.every(Number.isFinite)||r.centres?.length!==s.sectionCount*3||!r.centres.every(Number.isFinite))||!Number.isInteger(s.sectionCount)||s.sectionCount<4)throw new RangeError('Invalid retained feed sections');}
}

/** Retained prescribed geometry, not a feed permission/controller. A caller must
 * own the cams and forbid changes behind captured jaws. Every section retains
 *40x1.2mm, while the finite free tail is derived from the ACTUAL interpolated
 * working neutral line. Interpolating a stock scalar alone would not conserve
 * the displayed strip. Material-distance UVs are rebuilt into retained arrays. */
export class PilotSeatFeedShape{
 constructor(profile,{alternate=null}={}){
  validateProfile(profile);if(alternate){validateProfile(alternate);if(alternate.seat!==profile.seat||alternate.suited!==profile.suited||alternate.radius!==profile.radius||alternate.centre.distanceTo(profile.centre)>1e-9||alternate.headCentre.distanceTo(profile.headCentre)>1e-9||alternate.rotation.angleTo(profile.rotation)>1e-9||alternate.keyframes!==profile.keyframes||alternate.routeSegments!==profile.routeSegments||alternate.strips.some((s,i)=>s.anchor!==profile.strips[i].anchor||s.sectionCount!==profile.strips[i].sectionCount||s.indices.length!==profile.strips[i].indices.length||s.indices.some((v,j)=>v!==profile.strips[i].indices[j])))throw new RangeError('Stage profiles need identical actual anchors, body and topology');}
  this.profiles=alternate?[profile,alternate]:[profile];
  this.profile=profile;this.strips=profile.strips.map(s=>{
   const positions=new Float32Array(s.sectionCount*12),normals=new Float32Array(positions.length),uv=new Float32Array(s.sectionCount*8),centres=new Float64Array(s.sectionCount*3),sections=new Float64Array(positions.length),lengths=new Float64Array(s.sectionCount),geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('normal',new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('uv',new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage));geometry.setIndex(new T.BufferAttribute(s.indices.slice(),1));
   // Unit-width frames can leave the convex hull of their endpoint vertices.
   // Enclose centre hulls plus the full section radius, and a conservative finite
   // tail bound. Bounds are authored once rather than scanned each update.
   const bounds=new T.Box3(),p=V();for(const stage of this.profiles)for(const row of stage.strips[s.index].rows)for(let i=0;i<s.sectionCount;i++)bounds.expandByPoint(p.fromArray(row.centres,i*3));bounds.expandByPoint(s.anchor.prefix[0].clone().addScaledVector(s.anchor.tailDirection,s.cutM));bounds.expandByScalar(.0206);geometry.boundingBox=bounds;geometry.boundingSphere=new T.Sphere();bounds.getBoundingSphere(geometry.boundingSphere);
   return{...s,geometry,positions,normals,uv,centres,sections,lengths,workingM:0,extraTailM:0,offsetM:NaN};
  });this._point=V();this._tangent=V();this._width=V();this._normal=V();this.offsetM=NaN;this.updates=0;this.disposed=false;this.update(0);
 }
 setProfile(profile){if(!this.profiles.includes(profile))throw new RangeError('The finite stage must be authored before allocating the retained shape');if(this.profile===profile)return false;this.profile=profile;for(let i=0;i<5;i++){this.strips[i].rows=profile.strips[i].rows;this.strips[i].offsetM=NaN;}this.offsetM=NaN;return true;}
 #coordinate(offsetM){if(!Number.isFinite(offsetM)||offsetM<0||offsetM>this.profile.travelM)throw new RangeError('Feed shape exceeds its finite authored travel');}
 update(offsetM){
  this.#coordinate(offsetM);if(this.disposed)return false;let changed=false;for(const s of this.strips)if(s.offsetM!==offsetM){this.#writeStrip(s,offsetM);changed=true;}this.offsetM=offsetM;if(changed)this.updates++;return changed;
 }
 /** Authoring coordinates may move one detached strip at a time. This grants
  * no actuator/crew permission. No unselected strip buffer is touched. */
 updateStrip(index,offsetM){
  if(!Number.isInteger(index)||index<0||index>4)throw new RangeError('A real strip index is required');this.#coordinate(offsetM);const s=this.strips[index];if(this.disposed||s.offsetM===offsetM)return false;this.#writeStrip(s,offsetM);this.offsetM=NaN;this.updates++;return true;
 }
 #writeStrip(s,offsetM){
  const d=this.profile,coordinate=offsetM/d.travelM*(d.keyframes-1),k=Math.min(d.keyframes-2,Math.floor(coordinate)),u=coordinate-k,v=1-u,w=this._width,t=this._tangent,n=this._normal,p=this._point,a=s.rows[k].widths,b=s.rows[k+1].widths,c=s.centres,section=s.sections,count=s.sectionCount;
   // Keep the shared tongue/return contact in double precision until upload.
   // Interpolating already world-quantized end sections cuts that seam by an ULP.
   for(let i=0;i<c.length;i++)c[i]=s.rows[k].centres[i]*v+s.rows[k+1].centres[i]*u;
   let working=0;s.lengths[1]=0;for(let i=2;i<count;i++){const j=i*3;working+=Math.hypot(c[j]-c[j-3],c[j+1]-c[j-2],c[j+2]-c[j-1]);s.lengths[i]=working;}s.workingM=working;s.extraTailM=s.cutM-working;if(s.extraTailM<.100)throw new RangeError('Interpolated feed exhausted its retained tail');
   c[0]=c[3]+s.anchor.tailDirection.x*s.extraTailM;c[1]=c[4]+s.anchor.tailDirection.y*s.extraTailM;c[2]=c[5]+s.anchor.tailDirection.z*s.extraTailM;s.lengths[0]=0;for(let i=1;i<count;i++)s.lengths[i]+=s.extraTailM;
   for(let i=0;i<count;i++){const ci=i*3,si=i*12,from=i===0?0:i>=count-2?count-2:i-1,to=i===0?1:i>=count-2?count-1:i+1;t.set(c[to*3]-c[from*3],c[to*3+1]-c[from*3+1],c[to*3+2]-c[from*3+2]).normalize();
    w.set(a[ci]*v+b[ci]*u,a[ci+1]*v+b[ci+1]*u,a[ci+2]*v+b[ci+2]*u);w.addScaledVector(t,-w.dot(t)).normalize();n.crossVectors(t,w).normalize();
    for(let j=0;j<4;j++){const sw=j===0||j===3?-1:1,sh=j<2?-1:1,index=si+j*3;p.set(c[ci],c[ci+1],c[ci+2]).addScaledVector(w,sw*.020).addScaledVector(n,sh*.0006);
     // Both final lands share the actual return's analytic contact plane. Do
     // not let independent world Float32 rounding create an ULP penetration.
     if(i>=count-2)p.z=(d.basePosition.z-(d.motionKind==='tongue'?0:offsetM))-R.outerHalfDepthM-(sh*n.z>0?0:R.tapeM);
     section[index]=p.x;section[index+1]=p.y;section[index+2]=p.z;s.positions[index]=p.x;s.positions[index+1]=p.y;s.positions[index+2]=p.z;s.uv[i*8+j*2]=(sw+1)/2;s.uv[i*8+j*2+1]=s.lengths[i]/.0768;}
   }
   s.normals.fill(0);const indices=s.indices,pos=s.positions,normals=s.normals;for(let i=0;i<indices.length;i+=3){const ai=indices[i]*3,bi=indices[i+1]*3,ci=indices[i+2]*3,abx=pos[bi]-pos[ai],aby=pos[bi+1]-pos[ai+1],abz=pos[bi+2]-pos[ai+2],acx=pos[ci]-pos[ai],acy=pos[ci+1]-pos[ai+1],acz=pos[ci+2]-pos[ai+2],nx=aby*acz-abz*acy,ny=abz*acx-abx*acz,nz=abx*acy-aby*acx;for(let j=0;j<3;j++){const index=indices[i+j]*3;normals[index]+=nx;normals[index+1]+=ny;normals[index+2]+=nz;}}
   for(let i=0;i<normals.length;i+=3){const length=Math.hypot(normals[i],normals[i+1],normals[i+2]);if(!(length>0))throw new RangeError('Degenerate interpolated feed normal');normals[i]/=length;normals[i+1]/=length;normals[i+2]/=length;}
   s.geometry.attributes.position.needsUpdate=s.geometry.attributes.normal.needsUpdate=s.geometry.attributes.uv.needsUpdate=true;
  s.offsetM=offsetM;
 }
 dispose(){if(this.disposed)return;this.disposed=true;for(const s of this.strips)s.geometry.dispose();}
}
