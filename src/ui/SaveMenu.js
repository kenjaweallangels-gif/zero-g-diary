import {el,show,setText} from './dom.js';
const SLOTS=['manual','auto','previous'],LABELS={manual:'Ручное',auto:'Автосохранение',previous:'Предыдущее'};
const dateLabel=value=>{const n=Date.parse(value);return Number.isFinite(n)?new Date(n).toLocaleString('ru-RU'):'дата неизвестна';};
export class SaveMenu{
 constructor(menu,ctx){
  this.ctx=ctx;this.slots={};this.refreshId=0;this.refreshing=false;this.running=false;this.seenRevision=-1;this.el=el('section','menu-field');this.el.setAttribute('aria-label','Сохранение игры');this.el.append(el('label','','СОХРАНЕНИЕ ИГРЫ'));this.status=el('p','menu-note','');this.status.setAttribute('role','status');this.status.dataset.action='save-status';const actions=el('div','menu-actions');
  const button=(label,action,fn)=>{const b=el('button','btn',label);b.type='button';b.dataset.action=action;b.onclick=()=>this.run(fn);actions.append(b);return b;};
  this.save=button('СОХРАНИТЬ','save-game',()=>ctx.app.saves.save().then(data=>`Сохранено: ${new Date(data.savedAt).toLocaleString('ru-RU')}`));
  this.load=button('ЗАГРУЗИТЬ','load-game',()=>this.confirm('manual'));
  this.auto=button('АВТОСОХРАНЕНИЕ','load-auto',()=>this.confirm('auto'));
  this.previous=button('ПРЕДЫДУЩЕЕ','load-previous',()=>this.confirm('previous'));
  this.recover=button('ВОССТАНОВИТЬ ИЗ РЕЗЕРВА','recover-save',()=>this.confirm(this.recoverySlot));show(this.recover,false);
  this.slotInfo=el('p','menu-note','Проверка сохранений…');this.slotInfo.dataset.action='save-slots';
  this.exportBtn=button('СКАЧАТЬ ФАЙЛ','export-save',async()=>{const data=await ctx.app.saves.store.read('manual');const text=await ctx.app.saves.store.encode(data),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const link=el('a');link.href=url;link.download='aurora-save.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return 'Файл сохранения скачан';});
  this.file=el('input');this.file.type='file';this.file.accept='.json,application/json';this.file.hidden=true;this.file.onchange=()=>this.run(async()=>{const f=this.file.files[0];try{if(!f)return '';if(f.size>2002000)throw Error('Слишком большой файл');await ctx.app.saves.import(await f.text());return 'Файл проверен и добавлен. Нажмите «Загрузить».';}finally{this.file.value='';}});
  this.importBtn=button('ОТКРЫТЬ ФАЙЛ','import-save',()=>{this.file.click();return '';});
  this.confirmation=el('div','hidden');const yes=el('button','btn','ЗАГРУЗИТЬ И ЗАМЕНИТЬ ТЕКУЩИЙ СЕАНС');yes.type='button';yes.dataset.action='confirm-load';this.confirmButton=yes;yes.onclick=()=>this.run(()=>ctx.app.saves.load(this.slot));const no=el('button','btn','ОТМЕНА');no.type='button';no.onclick=()=>{show(this.confirmation,false);this.focusConfirmation=false;};this.selectedInfo=el('p','menu-note','');this.selectedInfo.dataset.action='load-selection';this.confirmation.append(this.selectedInfo,el('p','menu-note','Несохранённый прогресс текущего сеанса будет потерян.'),yes,no);
  this.el.append(actions,this.slotInfo,this.file,this.confirmation,this.status,el('p','menu-note','Автосохранение станции каждые 2 минуты. Сохраняются персонаж, время, ресурсы и системы станции. Полёт корабля, кресло, захват поручня/лестницы и незавершённое шлюзование пока не поддерживаются.'));menu.startBtn.parentElement.after(this.el);
  window.addEventListener('storage',event=>{const saves=ctx.app.saves;if(menu.visible&&saves&&(event.key===null||SLOTS.some(slot=>saves.store.key(slot)===event.key)))this.refresh();});
 }
 confirm(slot){if(this.slots[slot]?.state!=='valid')throw Error('Нет проверенного сохранения в выбранном слоте');this.slot=slot;this.focusConfirmation=true;this.updateSelection();show(this.confirmation,true);return '';}
 updateSelection(){const item=this.slots[this.slot];setText(this.selectedInfo,item?.state==='valid'?`${LABELS[this.slot]}: ${dateLabel(item.savedAt)}`:'Выбранное сохранение недоступно');this.confirmButton.disabled=this.running||this.refreshing||item?.state!=='valid';}
 async refresh(){
  const saves=this.ctx.app.saves,id=++this.refreshId;this.refreshing=true;this.seenRevision=saves?.store.revision??-1;this.sync();
  try{const rows=saves?await Promise.all(SLOTS.map(async slot=>[slot,await saves.inspect(slot)])):SLOTS.map(slot=>[slot,{state:'empty'}]);if(id!==this.refreshId||this.ctx.app.saves!==saves)return;this.slots=Object.fromEntries(rows);
   const states={empty:'нет сохранения',corrupt:'повреждено',incompatible:'несовместимо',unavailable:'хранилище недоступно'};setText(this.slotInfo,rows.map(([slot,item])=>`${LABELS[slot]}: ${item.state==='valid'?dateLabel(item.savedAt):states[item.state]}`).join(' · '));
   const backups=['auto','previous'].filter(slot=>this.slots[slot].state==='valid').sort((a,b)=>(Date.parse(this.slots[b].savedAt)||0)-(Date.parse(this.slots[a].savedAt)||0));this.recoverySlot=this.slots.manual.state!=='valid'?backups[0]:null;
  }catch(error){if(id===this.refreshId){this.slots={};this.recoverySlot=null;setText(this.slotInfo,`Не удалось проверить сохранения: ${error.message}`);}}
  finally{if(id===this.refreshId){this.refreshing=false;this.sync();if(this.focusConfirmation){if(!this.confirmation.classList.contains('hidden')&&!this.confirmButton.disabled)this.confirmButton.focus();this.focusConfirmation=false;}}}
 }
 async run(fn){if(this.running)return;this.running=true;this.sync();try{const message=await fn();if(message)setText(this.status,message);}catch(error){setText(this.status,`Не выполнено: ${error.message}`);}finally{this.running=false;await this.refresh();}}
 sync(){
  const saves=this.ctx.app.saves;if(!this.refreshing&&saves&&this.seenRevision!==saves.store.revision){this.refresh();return;}
  const busy=this.running||saves?.busy,valid=slot=>!busy&&!this.refreshing&&this.slots[slot]?.state==='valid';this.save.disabled=!saves||busy||!!saves.reason();this.save.title=saves?.reason()||'';this.load.disabled=!valid('manual');this.auto.disabled=!valid('auto');this.previous.disabled=!valid('previous');this.exportBtn.disabled=this.load.disabled;this.importBtn.disabled=!saves||!!busy;this.file.disabled=!!busy;show(this.recover,!!this.recoverySlot);this.recover.disabled=!valid(this.recoverySlot);this.recover.title=this.recoverySlot?`${LABELS[this.recoverySlot]}: ${dateLabel(this.slots[this.recoverySlot].savedAt)}`:'';this.updateSelection();
 }
}
