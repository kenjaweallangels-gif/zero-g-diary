import {Vector3,Matrix4} from 'three';

const finite3=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const fraction=v=>Number.isFinite(v)&&v>=0&&v<=1?v:NaN;

/** Read-only actual player/world facts, sampled after all current pose owners.
 * Camera position is never an actor sensor. There is no companion body/resource
 * fallback, visibility oracle, route clearance or action authorization here.
 */
export class MikoWorldObservation {
  constructor(){
    this.inverseStationBasis=new Matrix4();
    this.state={valid:false,reason:'not-sampled',frame:-1,timeS:NaN,renderTimeS:NaN,stationTimeS:NaN,renderFrame:'',
      actor:{known:false,reason:'not-sampled',id:'player',owner:'unknown',mode:'unknown',host:'unknown',busy:false,onRails:false,
        positionStationM:new Vector3(),positionEciKm:new Vector3(),anchor:'controller-origin',
        suitOxygenFraction:NaN,suitPowerFraction:NaN,suitPropellantFraction:NaN},
      visibility:'unknown',routesKnown:false,companionResourcesKnown:false,actionAuthorized:false};
  }

  sample(ctx,frame){
    const out=this.state,a=ctx?.app,p=ctx?.player,st=p?.state,u=ctx?.universe,o=ctx?.orbit,time=ctx?.time?.sim,actor=out.actor;
    out.valid=false;out.reason='stale-world-frame';out.frame=frame;out.timeS=time;out.renderTimeS=u?.frame?.timeS;out.stationTimeS=o?.simTime;out.renderFrame=u?.frame?.name||'';
    out.visibility='unknown';out.routesKnown=false;out.companionResourcesKnown=false;out.actionAuthorized=false;
    actor.known=false;actor.reason='world-unavailable';actor.owner=actor.mode=actor.host='unknown';actor.busy=false;actor.onRails=false;
    actor.positionStationM.set(NaN,NaN,NaN);actor.positionEciKm.set(NaN,NaN,NaN);
    actor.suitOxygenFraction=actor.suitPowerFraction=actor.suitPropellantFraction=NaN;actor.anchor='controller-origin';
    if(!a?.ready||!p||!st||!u||!Number.isSafeInteger(frame)||frame<0||!Number.isFinite(time)||u.frame?.timeS!==time||o?.simTime!==time||
      !finite3(o.positionEci)||!o.lvlhToEci?.elements?.every(Number.isFinite))return out;
    out.valid=true;out.reason='world-current';
    const c=a.pilotContext,crew=c?.crew;
    const seated=!!(c?.active&&crew&&crew.app===a&&crew.context===c&&crew.app.player===p&&c.flight?.vehicle?.time===time&&typeof c.bodyEyeEci==='function');
    actor.mode=(st.mode==='observer'?p._modeBeforeObserver:st.mode)||'unknown';
    if(c?.active&&crew&&!seated||actor.mode==='pilot'&&!seated){actor.reason='unverified-seated-owner';return out;}
    actor.busy=!!(st.sequence||seated||ctx.observatory?.seated?.active||ctx.observatory?.viewing||ctx.station?.interior?.pilotTransfer?.seat?.active);
    actor.onRails=!!st.onRails;
    if(seated){
      c.bodyEyeEci(actor.positionEciKm);
      if(!finite3(actor.positionEciKm)){actor.reason='nonfinite-seated-eye';return out;}
      // The independently owned physical eye is authoritative, including while
      // external cockpit camera controls or Universe origins change.
      actor.positionStationM.copy(actor.positionEciKm).sub(o.positionEci).applyMatrix4(this.inverseStationBasis.copy(o.lvlhToEci).transpose()).multiplyScalar(1000);
      actor.owner='seated-ship';actor.mode='pilot';actor.host='ship';actor.anchor='seated-eye';
    }else{
      if((actor.mode!=='iva'&&actor.mode!=='airlock'&&actor.mode!=='eva')||!finite3(p.position)){actor.reason='unknown-controller-pose';return out;}
      // Iva's ring write path borrows a world matrix. Its non-station-frame
      // meaning needs a separate audit; do not silently reinterpret it here.
      if(actor.mode!=='eva'&&p.iva?.frame==='ring'&&!u.isStationFrame){actor.reason='unqualified-ring-render-frame';return out;}
      actor.positionStationM.copy(p.position);
      actor.positionEciKm.copy(p.position).multiplyScalar(0.001).applyMatrix4(o.lvlhToEci).add(o.positionEci);
      actor.owner='station-player';actor.host=st.inside?'station':actor.mode==='eva'?'space':'unknown';
    }
    actor.known=true;actor.reason='current-controller-anchor';
    if(st.suited){actor.suitOxygenFraction=fraction(st.o2);actor.suitPowerFraction=fraction(st.power);actor.suitPropellantFraction=fraction(st.propellant);}
    return out;
  }
}
