export const PILOT_MECHANISM_MESSAGES=Object.freeze({
 'dock-release':'Корабль отделён. Ручное управление доступно.',
 'dock-lock':'Стыковочная фиксация восстановлена.',
});

/** Observe completed mechanical transitions, not accepted button requests.
 * One retained event per frame is sufficient for this phase machine. A fresh
 * owner, missing state or time reversal establishes a silent new baseline.
 * These are onboard indications, not a remote human or a simulated radio link.
 */
export class PilotAudioEvents{
 constructor(){this.owner=null;this.flight=null;this.primed=false;this.wasOpen=false;this.phase=null;this.time=null;this.serial=0;this.event={serial:0,kind:null,time:null,occurredAt:null};}
 read(ctx,s){
  const c=ctx.app?.pilotContext,f=c?.flight;
  if(!s.active||!s.valid){this.primed=false;return null;}
  if(this.owner!==c||this.flight!==f||!this.primed||s.time<this.time){this.owner=c;this.flight=f;this.phase=s.phase;this.time=s.time;this.wasOpen=s.latchPosition<1;this.primed=true;return null;}
  let kind=null,occurredAt=s.time;
  if(this.phase==='unlatching'&&s.phase==='free'&&s.latchPosition===0&&s.latchVelocity===0&&Number.isFinite(f.release.time)&&f.release.time>this.time-1e-8&&f.release.time<=s.time+1e-8){kind='dock-release';occurredAt=f.release.time;}
  else if(this.wasOpen&&(this.phase==='relatching'||this.phase==='capturing')&&s.phase==='docked'&&s.latchPosition===1&&s.latchVelocity===0)kind='dock-lock';
  if(s.latchPosition<1)this.wasOpen=true;else if(s.phase==='docked')this.wasOpen=false;
  this.phase=s.phase;this.time=s.time;
  if(!kind)return null;
  const e=this.event;e.serial=++this.serial;e.kind=kind;e.time=s.time;e.occurredAt=occurredAt;return e;
 }
}
