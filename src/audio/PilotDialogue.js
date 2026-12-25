import {PILOT_VOICES} from './PilotVoiceManifest.js';
const line=(id,speaker,text,seconds)=>{
 const voice=PILOT_VOICES[id];if(voice&&voice.text!==text)throw Error('Voice text differs from dialogue: '+id);
 return Object.freeze({speaker,text,seconds:Math.max(seconds,(voice?.seconds||0)+.12)});
};
export const PILOT_DIALOGUE_LINES=Object.freeze({
 'opening':line('opening','Пилот','Аврора, начинаю расстыковку.',2.4),
 'opening-ack':line('opening-ack','Аврора · дежурный','Принято. Доложите об отделении.',2.8),
 'cancel':line('cancel','Пилот','Отменяю расстыковку. Закрываю замки.',3),
 'cancel-ack':line('cancel-ack','Аврора · дежурный','Принято. Жду подтверждения фиксации.',3),
 'released':line('released','Пилот','Корабль отделён.',1.8),
 'released-ack':line('released-ack','Аврора · дежурный','Принято. Следите за скоростью отхода.',3),
 'closed':line('closed','Пилот','Замки закрыты. Остаюсь у станции.',2.8),
 'closed-ack':line('closed-ack','Аврора · дежурный','Принято. Выход отменён.',2.4),
 'docked':line('docked','Пилот','Стыковка завершена. Замки закрыты.',2.8),
 'docked-ack':line('docked-ack','Аврора · дежурный','Принято. Вы у станции.',2.4),
});

/** Authored local radio exchange for the seated flight scenario, text first.
 * The station duty role is a narrative participant, not a second cabin body.
 * Turn durations are reading/response timing, not solved RF propagation or a
 * transceiver power budget. No live telemetry is read by the reply: it retains
 * only the pilot report; changed context cancels it instead of rewriting it.
 */
export class PilotDialogue{
 constructor(){
  this.owner=null;this.crew=null;this.lease=null;this.primed=false;this.phase=null;this.time=null;this.pending=null;this.due=0;this.replyTo=0;this.causeTime=0;this.pendingPhase=null;this.serial=0;this.activeSerial=0;this.visible=false;
  this.event={serial:0,lineId:null,speaker:null,text:null,time:null,until:null,replyTo:0,cause:null,causeTime:null};
 }
 _emit(id,time,replyTo,cause,causeTime){
  const l=PILOT_DIALOGUE_LINES[id],e=this.event;
  e.serial=++this.serial;this.activeSerial=e.serial;e.lineId=id;e.speaker=l.speaker;e.text=l.text;e.time=time;e.until=time+l.seconds;e.replyTo=replyTo;e.cause=cause;e.causeTime=causeTime;return e;
 }
 update(ctx,s,mechanism){
  const app=ctx.app,c=app?.pilotContext,scenario=app?.pilotScenario;
  this.visible=false;
  const owned=s.active&&s.valid&&scenario?.context===c&&scenario?.crew===c?.crew&&scenario?.lease===c?.portLease&&c?.portLease?.owned&&c?.crew?.safe;
  if(!owned||s.powerW<=0){this.primed=false;this.pending=null;this.activeSerial=0;return null;}
  if(!this.primed||this.owner!==c||this.crew!==c.crew||this.lease!==c.portLease||s.time<this.time){
   this.owner=c;this.crew=c.crew;this.lease=c.portLease;this.primed=true;this.phase=s.phase;this.time=s.time;this.pending=null;this.activeSerial=0;return null;
  }
  let id=null,result=null;
  if(!s.paused){
   if(this.phase==='docked'&&s.phase==='unlatching')id='opening';
   else if(this.phase==='unlatching'&&s.phase==='relatching')id='cancel';
   else if(mechanism?.kind==='dock-release')id='released';
   else if(mechanism?.kind==='dock-lock')id=this.phase==='capturing'?'docked':'closed';
   if(id){
    result=this._emit(id,s.time,0,s.phase,s.time);this.pending=id+'-ack';this.due=result.until+.45;this.replyTo=result.serial;this.causeTime=s.time;this.pendingPhase=s.phase;
   }else if(this.pending){
    if(s.phase!==this.pendingPhase)this.pending=null;
    else if(s.time>=this.due){result=this._emit(this.pending,s.time,this.replyTo,this.pendingPhase,this.causeTime);this.pending=null;}
   }
   this.phase=s.phase;this.time=s.time;
  }
  this.visible=this.activeSerial>0&&this.event.serial===this.activeSerial&&s.time>=this.event.time&&s.time<this.event.until&&s.listener==='cockpit';
  return result;
 }
}
