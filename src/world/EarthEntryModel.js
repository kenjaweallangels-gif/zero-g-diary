// SI heating; standard-atmosphere density supplied by the world adapter.
// Preliminary Sutton-Graves cold-wall form, bounded by an authored0.8 kinetic
// accommodation limit. No CFD, ablation, material certification or debris model.
export const ENTRY_POLICY=Object.freeze({topKm:140,unprotectedLimitKm:35,landingModulesImplemented:false});
export const ENTRY_PROFILES=Object.freeze({craft:Object.freeze({capacityJm2K:4860,emissivity:.8,failureK:900}),suit:Object.freeze({capacityJm2K:900,emissivity:.8,failureK:500}),station:Object.freeze({capacityJm2K:6000,emissivity:.8,failureK:900})});
const SIGMA=5.670374419e-8,BACKGROUND_K=250;
export function entryHeatFlux(densityKgM3,speedMps,noseRadiusM){
 if(!Number.isFinite(densityKgM3)||densityKgM3<0||densityKgM3>10||!Number.isFinite(speedMps)||speedMps<0||speedMps>20000||!Number.isFinite(noseRadiusM)||noseRadiusM<=0)throw new RangeError('Invalid entry-flow sample');
 const continuum=1.7415e-4*Math.sqrt(densityKgM3/noseRadiusM)*speedMps**3,kinetic=.4*densityKgM3*speedMps**3;
 return continuum>0&&kinetic>0?continuum*kinetic/(continuum+kinetic):0;
}
/** Only accepted body endpoints may advance this independent thermal inventory.
 *35km is an explicit NO-LANDING GAME RULE for unprotected current actors, not
 * a universal physical burnup altitude. Hot trajectory/time gaps refuse instead
 * of silently clipping elapsed time. There is no boolean heat-shield bypass. */
export class EarthEntryModel{
 constructor(options={}){
  for(const k of Object.keys(options))if(!['kind','time','noseRadiusM'].includes(k))throw new TypeError('Unimplemented entry capability');
  const {kind='craft',time=0,noseRadiusM=1.5}=options;if(!ENTRY_PROFILES[kind]||!Number.isFinite(time)||!Number.isFinite(noseRadiusM)||noseRadiusM<=0||noseRadiusM>100)throw new RangeError('Invalid unprotected entry actor');
  this.profile=ENTRY_PROFILES[kind];this.kind=kind;this.noseRadiusM=noseRadiusM;this.time=time;this.temperatureK=293.15;this.heatLoadJm2=0;this.radiatedJm2=0;this.lastFluxWm2=0;this.fluxWm2=0;this.peakFluxWm2=0;this.heightKm=Infinity;this.airSpeedMps=0;this.destroyed=false;this.reason='';this.failureTimeS=NaN;this._sampled=false;
 }
 rebaseColdClock(time){if(this.destroyed||this.heatLoadJm2!==0||!Number.isFinite(time))throw new Error('Hot entry cannot rewind');this.time=time;this._sampled=false;return this;}
 advanceTo(time,heightKm,airSpeedMps,densityKgM3){
  if(this.destroyed)return this;
  if(!Number.isFinite(time)||time<this.time||!Number.isFinite(heightKm))throw new RangeError('Entry clock/state is invalid');
  const dt=time-this.time;if(dt>2&&heightKm>ENTRY_POLICY.unprotectedLimitKm&&!(heightKm>ENTRY_POLICY.topKm&&this.heatLoadJm2===0))throw new RangeError('Entry requires resolved accepted time steps');this.heightKm=heightKm;this.airSpeedMps=airSpeedMps;
  if(heightKm<=ENTRY_POLICY.unprotectedLimitKm){this.destroyed=true;this.reason='unprotected-entry-limit';this.failureTimeS=time;this.time=time;return this;}
  const flux=heightKm>ENTRY_POLICY.topKm?0:entryHeatFlux(densityKgM3,airSpeedMps,this.noseRadiusM);this.fluxWm2=flux;this.peakFluxWm2=Math.max(this.peakFluxWm2,flux);
  if(heightKm>ENTRY_POLICY.topKm&&this.heatLoadJm2===0){this.lastFluxWm2=0;this.time=time;this._sampled=true;return this;}
  if(dt>2)throw new RangeError('Entry trajectory requires resolved accepted time steps');
  const priorFlux=this._sampled?this.lastFluxWm2:flux,p=this.profile,C=p.capacityJm2K,E=p.emissivity*SIGMA;let elapsed=0;
  while(elapsed<dt){const h=Math.min(.05,dt-elapsed),q=priorFlux+(flux-priorFlux)*(elapsed+h*.5)/dt,T=this.temperatureK;let lo=BACKGROUND_K,hi=T+(q+E*BACKGROUND_K**4)*h/C;
   for(let k=0;k<36;k++){const next=(lo+hi)*.5,f=C*(next-T)/h+E*(next**4-BACKGROUND_K**4)-q;if(f>0)hi=next;else lo=next;}
   const next=(lo+hi)*.5,incoming=q*h,radiated=E*(next**4-BACKGROUND_K**4)*h;this.temperatureK=next;this.heatLoadJm2+=incoming;this.radiatedJm2+=radiated;elapsed+=h;
   if(next>=p.failureK){this.destroyed=true;this.reason='thermal-failure';this.failureTimeS=this.time+elapsed;break;}
  }
  this.time=time;this.lastFluxWm2=flux;this._sampled=true;return this;
 }
 writeState(out){out.kind=this.kind;out.time=this.time;out.heightKm=this.heightKm;out.airSpeedMps=this.airSpeedMps;out.temperatureK=this.temperatureK;out.heatFluxWm2=this.fluxWm2;out.peakHeatFluxWm2=this.peakFluxWm2;out.heatLoadJm2=this.heatLoadJm2;out.radiatedJm2=this.radiatedJm2;out.destroyed=this.destroyed;out.reason=this.reason;out.failureTimeS=this.failureTimeS;out.thermalProtection='none';out.landingSupported=false;return out;}
}
