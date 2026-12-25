import {ServicePlanarContact} from './ServicePlanarContact.js';

/** Cold pair-only translation certificate. Whole-body supporting halfspaces
 * separate monotonically; the short initial tolerance band stays explicit.
 * This is neither a sliding contact law nor permission to move gameplay bodies. */
export class ServicePlanarDeparture{
 #contact;#snapshot=null;#revision=0;#contactRevision=0;#options;
 constructor(contact,{maxStartWindow=1e-3,maxStartTravelM=2e-7}={}){
  if(!(contact instanceof ServicePlanarContact))throw new TypeError('Named source contact required');
  if(!Number.isFinite(maxStartWindow)||maxStartWindow<=0||maxStartWindow>1e-3||!Number.isFinite(maxStartTravelM)||maxStartTravelM<=0||maxStartTravelM>2e-7)throw new RangeError('Bounded initial uncertainty required');
  this.#contact=contact;this.#options=Object.freeze({maxStartWindow,maxStartTravelM});this.disposed=false;this.result={status:'invalid',reason:'not-assessed'};
 }
 get revision(){return this.#revision;}
 isCurrent(revision=this.#revision){return !this.disposed&&!!this.#snapshot&&revision===this.#revision&&this.#contact.isCurrent(this.#contactRevision);}
 writeSnapshot(){return this.isCurrent()?structuredClone(this.#snapshot):null;}
 assess(deltaAWorld,deltaBWorld){
  this.#snapshot=null;this.#revision++;const r=this.result;for(const key of Object.keys(r))delete r[key];Object.assign(r,{status:'invalid',reason:'missing-current-contact',revision:this.#revision,physicalQualified:false,wholeSceneQualified:false,mayExecute:false});
  if(this.disposed)return r;const s=this.#contact.writeSnapshot();if(!s)return r;this.#contactRevision=s.revision;
  for(const d of[deltaAWorld,deltaBWorld])if(!d||!Number.isFinite(d.x)||!Number.isFinite(d.y)||!Number.isFinite(d.z)){r.reason='invalid-translation';return r;}
  const dx=deltaBWorld.x-deltaAWorld.x,dy=deltaBWorld.y-deltaAWorld.y,dz=deltaBWorld.z-deltaAWorld.z,n=s.normalWorld,opening=dx*n[0]+dy*n[1]+dz*n[2],relativeTravel=Math.hypot(dx,dy,dz),initialGap=s.supportingHalfspaces.minBFromPlaneM-s.supportingHalfspaces.maxAFromPlaneM;
  if(!Number.isFinite(relativeTravel)||!Number.isFinite(opening)){r.reason='invalid-relative-translation';return r;}
  const scale=Math.max(Math.abs(deltaAWorld.x),Math.abs(deltaAWorld.y),Math.abs(deltaAWorld.z),Math.abs(deltaBWorld.x),Math.abs(deltaBWorld.y),Math.abs(deltaBWorld.z),...s.centroidWorld.map(Math.abs));if(scale*Number.EPSILON*128>s.epsilonM){r.reason='world-conditioning';return r;}
  Object.assign(r,{model:'nominal-planar-departure',id:s.id,contactRevision:s.revision,contactAreaM2:s.areaM2,epsilonM:s.epsilonM,maxStartWindow:this.#options.maxStartWindow,maxStartTravelM:this.#options.maxStartTravelM,openingM:opening,relativeTravelM:relativeTravel,initialGapM:initialGap,finalSupportingGapM:initialGap+opening});
  if(!(opening>s.epsilonM)){r.status='refused';r.reason='nonseparating-or-unresolved-opening';return r;}
  const startWindow=Math.max(0,(s.epsilonM-initialGap)/opening),startTravel=startWindow*relativeTravel;Object.assign(r,{startWindowEnd:startWindow,startTravelM:startTravel});
  if(startWindow>this.#options.maxStartWindow||startTravel>this.#options.maxStartTravelM){r.status='refused';r.reason='initial-plane-band-too-wide';return r;}
  if(!this.#contact.isCurrent(this.#contactRevision)){r.reason='stale-contact';return r;}
  Object.assign(r,{status:'nominal-separating-translation',reason:'monotone-whole-body-supporting-halfspaces',normalWorld:[...n],deltaAWorld:[deltaAWorld.x,deltaAWorld.y,deltaAWorld.z],deltaBWorld:[deltaBWorld.x,deltaBWorld.y,deltaBWorld.z]});
  this.#snapshot=structuredClone(r);return r;
 }
 dispose(){this.disposed=true;this.#snapshot=null;}
}
