import {PILOT_VOICES} from './PilotVoiceManifest.js';

/** Small preloaded PCM bank; synthesis engines/models never enter the game.
 * Each utterance follows accepted simulation age, including pause/resume and
 * interruption. Only the current line can resume; no backlog of missed voices.
 */
export class PilotSpeech{
 constructor(){
  this.bank=null;this.source=null;this.gain=null;this.startedAt=0;this.offset=0;this.serial=0;this.rate=1;
  this.state={serial:0,lineId:null,offsetS:0,enabled:false,rate:1};
 }
 async load(assetUrl){
  const decoder=new OfflineAudioContext(1,1,48000),bank={};
  for(const[id,clip]of Object.entries(PILOT_VOICES)){
   const response=await fetch(assetUrl(clip.file));if(!response.ok)throw Error('Voice asset unavailable: '+id);
   const bytes=await response.arrayBuffer();if(bytes.byteLength!==clip.bytes)throw Error('Voice size mismatch: '+id);
   const digest=await crypto.subtle.digest('SHA-256',bytes),hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   if(hash!==clip.sha256)throw Error('Voice hash mismatch: '+id);
   const buffer=await decoder.decodeAudioData(bytes);if(buffer.numberOfChannels!==1||Math.abs(buffer.duration-clip.seconds)>1/22050)throw Error('Voice duration mismatch: '+id);bank[id]=buffer;
  }
  this.bank=Object.freeze(bank);
 }
 read(sample,dialogue,rate=1){
  const e=dialogue.event,out=this.state,clip=PILOT_VOICES[e.lineId];out.serial=e.serial;out.lineId=e.lineId;out.offsetS=e.serial&&Number.isFinite(sample.time)?Math.max(0,sample.time-e.time):0;out.rate=Number.isFinite(rate)&&rate>0&&rate<=1?rate:1;
  out.enabled=!!(clip&&dialogue.activeSerial===e.serial&&sample.active&&sample.valid&&!sample.paused&&sample.listener==='cockpit'&&sample.powerW>0&&sample.pressurePa>0&&out.offsetS<clip.seconds);return out;
 }
 stop(t){
  if(!this.source)return;
  const src=this.source,gain=this.gain;gain.gain.cancelScheduledValues(t);gain.gain.setTargetAtTime(0,t,.002);src.stop(t+.008);this.source=null;this.gain=null;
 }
 schedule(ac,destination,t,state=this.state){
  const buffer=this.bank?.[state.lineId];
  if(!state.enabled||!buffer||state.offsetS>=buffer.duration){this.stop(t);return;}
  const predicted=this.offset+(t-this.startedAt)*this.rate;
  if(this.source&&this.serial===state.serial&&this.rate===state.rate&&Math.abs(predicted-state.offsetS)<.08)return;
  this.stop(t);const src=ac.createBufferSource(),gain=ac.createGain();src.buffer=buffer;src.playbackRate.value=state.rate;gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(1,t+.006);src.connect(gain);gain.connect(destination);
  src.onended=()=>{src.disconnect();gain.disconnect();if(this.source===src){this.source=null;this.gain=null;}};
  this.source=src;this.gain=gain;this.serial=state.serial;this.rate=state.rate;this.offset=state.offsetS;this.startedAt=t;src.start(t,state.offsetS);
 }
}
