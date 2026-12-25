import {el,setText} from './dom.js';import {MikoConversation} from '../companion/MikoConversation.js';import {MikoKnowledge} from '../companion/MikoKnowledge.js';import {MikoSessionChat} from '../companion/MikoSessionChat.js';import './miko-chat.css';
const MEMORY='aurora-miko-game-dialogue-v1';
const button=(text,cls)=>{const b=el('button',cls,text);b.type='button';return b;};
/** An opt-in HUD conversation surface, never a physics/time owner. The active
 * root session supplies replies; no model, microphone or action executor here. */
export class MikoChatView{
 constructor(root,ctx,hud){
  this.root=root;this.ctx=ctx;this.hud=hud;this.available=false;this.opened=false;this.channelReady=false;this.generation=0;this.disposed=false;
  this.launch=button('Мико','context-action miko-chat-launch');this.launch.setAttribute('aria-expanded','false');this.launch.setAttribute('aria-controls','miko-chat-dialog');this.launch.title='Разговор с Мико';hud.deck.actions.insertBefore(this.launch,hud.deck.menu);this.launch.onclick=()=>this.open();
  this.layer=el('div','miko-chat-layer');this.layer.hidden=true;this.layer.inert=true;this.panel=el('section','miko-chat-panel');this.panel.id='miko-chat-dialog';this.panel.setAttribute('role','dialog');this.panel.setAttribute('aria-modal','true');this.panel.setAttribute('aria-labelledby','miko-chat-title');
  const head=el('header','miko-chat-header'),titles=el('div');this.title=el('h2',null,'Мико');this.title.id='miko-chat-title';titles.append(this.title,el('p','miko-chat-subtitle','Разговор через активную сессию ChatGPT'));this.closeButton=button('Закрыть','miko-chat-close');this.closeButton.onclick=()=>this.close();head.append(titles,this.closeButton);
  this.warning=el('p','miko-chat-warning');this.warning.hidden=true;this.warning.setAttribute('role','status');this.warning.setAttribute('aria-live','polite');
  this.messages=el('div','miko-chat-messages');this.messages.setAttribute('role','log');this.messages.setAttribute('aria-label','Разговор с Мико');this.messages.setAttribute('aria-live','polite');
  this.status=el('p','miko-chat-status','Подготовка диалога…');this.status.setAttribute('role','status');this.status.setAttribute('aria-live','polite');
  this.settings=el('details','miko-chat-settings');this.settings.append(el('summary',null,'Настройки и память'));const friendly=el('label',null,'Дружелюбность');this.range=el('input');this.range.type='range';this.range.min='0';this.range.max='1';this.range.step='.05';this.range.value='.65';friendly.append(this.range);this.save=button('Сохранить разговор');this.forget=button('Забыть разговор');const memoryActions=el('div','miko-chat-actions');memoryActions.append(this.save,this.forget);this.memoryNote=el('p',null,'Разговор хранится в памяти страницы. Сохранение в браузере — по кнопке.');this.settings.append(friendly,memoryActions,this.memoryNote);
  this.form=el('form','miko-chat-form');const label=el('label',null,'Твоя реплика');this.textarea=el('textarea');this.textarea.rows=3;this.textarea.maxLength=2000;this.textarea.required=true;this.textarea.setAttribute('aria-label','Твоя реплика Мико');this.textarea.placeholder='О чём поговорим?';label.append(this.textarea);
  this.consent=el('input');this.consent.type='checkbox';const consent=el('label','miko-chat-consent');consent.append(this.consent,document.createTextNode('Передавать реплики и выбранную память разговора в эту сессию ChatGPT'));
  this.current=el('input');this.current.type='checkbox';const fresh=el('label','miko-chat-current');fresh.append(this.current,document.createTextNode('Нужны свежие источники'));
  this.send=el('button','miko-chat-send','Отправить');this.send.type='submit';this.cancel=button('Отменить ответ');const actions=el('div','miko-chat-actions');actions.append(this.send,this.cancel);this.form.append(label,consent,fresh,actions);
  this.panel.append(head,this.warning,this.messages,this.status,this.settings,this.form);this.layer.append(this.panel);root.append(this.layer);
  this.layer.onclick=e=>{if(e.target===this.layer)this.close();};this.form.onsubmit=e=>{e.preventDefault();void this.submit();};this.cancel.onclick=()=>this.chat?.cancel();this.consent.onchange=()=>{if(!this.consent.checked)this.chat?.cancel();this.sync();};
  this.range.oninput=()=>this.chat?.setFriendliness(Number(this.range.value));this.save.onclick=()=>this.saveMemory();this.forget.onclick=()=>this.forgetMemory();this.escape=()=>this.close();this.key=e=>{if(e.code==='Enter'&&(e.ctrlKey||e.metaKey)){void this.submit();return true;}return false;};
  this.ready=this.prepare();this.sync();
 }
 async prepare(){
  try{const r=await fetch('/miko-session/knowledge',{credentials:'omit',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('offline');const data=await r.json();if(this.disposed)return;const knowledge=new MikoKnowledge({records:data.records});
   this.chat=new MikoConversation({chat:new MikoSessionChat({consent:()=>this.consent.checked}),knowledge});this.channelReady=true;setText(this.status,'Отвечает активная сессия ChatGPT. Для отправки разреши передачу реплик.');
   try{const saved=JSON.parse(localStorage.getItem(MEMORY)||'null');if(saved){if(!Number.isFinite(saved.friendliness)||saved.friendliness<0||saved.friendliness>1)throw Error('bad settings');this.chat.restoreMemory(saved.memory);this.chat.setFriendliness(saved.friendliness);this.range.value=String(saved.friendliness);setText(this.memoryNote,'Загружен ранее сохранённый разговор. Передача в ChatGPT разрешается отдельно.');}}catch{setText(this.memoryNote,'Сохранённый разговор не загружен: несовместимый формат.');}
  }catch{if(!this.disposed)setText(this.status,'Диалог недоступен. Проверь подключение сессии.');}finally{if(!this.disposed)this.sync();}
 }
 setAvailable(on){this.available=!!on;this.launch.hidden=!on;if(!on)this.close({restoreFocus:false});}
 open(){
  if(this.disposed||!this.available||this.opened)return false;this.hud.deck.setExpanded(false);this.hud.menu.showHelp(false);this.ctx.app?.pilotContext?.gripInteraction?.setActive(false);this.hud.pilot.releaseManualHolds();
  this.layer.hidden=false;this.layer.inert=false;if(!this.ctx.input.claimTextFocus(this,this.panel,{onEscape:this.escape,onKey:this.key})){this.layer.hidden=true;this.layer.inert=true;return false;}
  this.opened=true;this.root.classList.add('miko-chat-open');this.launch.setAttribute('aria-expanded','true');this.renderHistory();this.syncWarning();this.sync();this.textarea.focus();return true;
 }
 close({restoreFocus=true}={}){
  if(!this.opened)return false;this.opened=false;this.generation++;this.chat?.cancel();this.ctx.input.releaseTextFocus(this);this.layer.hidden=true;this.layer.inert=true;this.root.classList.remove('miko-chat-open');this.launch.setAttribute('aria-expanded','false');this.hud.deck.syncFocus();if(restoreFocus&&this.available)this.launch.focus();return true;
 }
 row(role,text,sources=[]){const node=el('article','miko-chat-message'),who=el('strong',null,role==='user'?'Ты':'Мико'),body=el('p',null,text);node.dataset.role=role;node.append(who,body);for(const s of sources){const a=el('a',null,'['+s.id+'] '+s.title+' · '+(s.kind==='reference'?'справка, загружено '+s.retrievedAt.slice(0,10):s.publishedAt||'дата публикации неизвестна'));a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';node.append(a);}this.messages.append(node);this.messages.scrollTop=this.messages.scrollHeight;}
 renderHistory(){this.messages.setAttribute('aria-live','off');this.messages.replaceChildren();for(const m of this.chat?.exportMemory().history||[])this.row(m.role,m.content);this.messages.setAttribute('aria-live','polite');}
 sync(){this.send.disabled=!this.channelReady||!this.consent.checked||!!this.chat?.busy;this.cancel.disabled=!this.chat?.busy;this.save.disabled=!this.chat;this.forget.disabled=!this.chat;}
 syncWarning(){const list=this.hud.alerts?.model.active||[],a=list[0];if(this.warningCount===list.length&&this.warningText===a?.text&&this.warningLevel===a?.level)return;this.warningCount=list.length;this.warningText=a?.text;this.warningLevel=a?.level;this.warning.hidden=!list.length;if(a)setText(this.warning,`${a.level===2?'Тревога':'Внимание'} · ${list.length}: ${a.subject} · ${a.text}`);}
 async submit(){
  if(!this.opened||!this.chat||this.chat.busy||!this.consent.checked)return;const text=this.textarea.value.trim();if(!text)return;const generation=++this.generation;this.row('user',text);setText(this.status,'Жду ответ этой сессии ChatGPT.');
  const promise=this.chat.respond(text,this.current.checked?{current:true}:{});this.sync();
  try{const reply=await promise;if(generation!==this.generation||!this.opened||this.disposed)return;this.row('assistant',reply.text,reply.sources);this.textarea.value='';setText(this.status,reply.modelUsed?'Ответ получен.':reply.text);}
  catch(e){if(generation===this.generation&&!this.disposed)setText(this.status,e.name==='AbortError'?'Ответ отменён.':e.message);}
  finally{if(!this.disposed)this.sync();}
 }
 saveMemory(){if(!this.chat)return;try{localStorage.setItem(MEMORY,JSON.stringify({memory:this.chat.exportMemory(),friendliness:Number(this.range.value)}));setText(this.memoryNote,'Разговор сохранён в этом браузере. Новые реплики автоматически не сохраняются.');}catch{setText(this.memoryNote,'Не удалось сохранить разговор в браузере.');}}
 forgetMemory(){this.generation++;this.chat?.reset();try{localStorage.removeItem(MEMORY);}catch{}this.messages.replaceChildren();setText(this.memoryNote,'Сохранённая память этого окна удалена. Переданные ранее сообщения остаются в сессии ChatGPT.');setText(this.status,'Разговор забыт; ожидающий ответ отменён.');this.sync();}
 dispose(){if(this.disposed)return;this.close({restoreFocus:false});this.disposed=true;this.generation++;this.chat?.cancel();this.launch.remove();this.layer.remove();}
}
