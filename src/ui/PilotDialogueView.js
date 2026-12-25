import {el} from './dom.js';

/** One noninteractive subtitle. Its lifetime belongs to accepted sim time. */
export class PilotDialogueView{
 constructor(root){
  this.el=el('div','pilot-dialogue');this.el.hidden=true;this.el.setAttribute('role','status');this.el.setAttribute('aria-live','polite');this.el.setAttribute('aria-atomic','true');
  this.speaker=el('span','pilot-dialogue-speaker');this.text=el('span','pilot-dialogue-text');this.el.append(this.speaker,this.text);root.append(this.el);this.serial=0;
 }
 present(dialogue,allowed){
  const e=dialogue.event;
  if(e.serial!==this.serial){this.serial=e.serial;this.speaker.textContent=e.speaker||'';this.text.textContent=e.text||'';}
  this.el.hidden=!(allowed&&dialogue.visible);
 }
}
