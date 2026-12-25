import './system-guide.css';
import {el} from './dom.js';
import {SYSTEM_GUIDE,systemGuideReadouts} from './SystemGuideData.js';

const normalize=text=>text.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё','е');

/** Operating manual only: no simulated control commands are issued from this dialog. */
export class SystemGuide {
  constructor(ctx,onClose) {
    this.ctx=ctx;this.onClose=onClose;this.visible=false;this.activeId='basics';
    this.entries=SYSTEM_GUIDE.map(section=>({section,search:normalize([section.title,section.where,section.purpose,section.search,...(section.steps||[]),...(section.notes||[]),...(section.controls||[]).flat(),...(section.indicators||[]).flat()].join(' '))}));
    this.el=el('section','system-guide');this.el.hidden=true;this.el.setAttribute('role','dialog');this.el.setAttribute('aria-modal','true');this.el.setAttribute('aria-labelledby','system-guide-title');
    const card=el('div','system-guide-card'),header=el('header','system-guide-header');
    const heading=el('h1','','Бортовой справочник');heading.id='system-guide-title';
    this.closeButton=el('button','system-guide-close','Закрыть · F1 / Esc');this.closeButton.type='button';this.closeButton.onclick=onClose;
    header.append(heading,this.closeButton);
    const tools=el('div','system-guide-tools');this.search=document.createElement('input');this.search.type='search';this.search.placeholder='Найти систему, кнопку или действие';this.search.setAttribute('aria-label','Поиск по справочнику');
    this.count=el('span','system-guide-count');tools.append(this.search,this.count);
    const body=el('div','system-guide-body');this.navigation=el('nav','system-guide-nav');this.navigation.setAttribute('aria-label','Разделы справочника');
    this.content=el('article','system-guide-content');this.content.tabIndex=0;body.append(this.navigation,this.content);
    const footer=el('footer','system-guide-footer','Чтение на паузе. Команды игры заблокированы до закрытия справочника.');
    card.append(header,tools,body,footer);this.el.append(card);(ctx.uiRoot||document.body).append(this.el);
    this.search.oninput=()=>this.filter(this.search.value);
  }
  show() {
    this.lastFocus=document.activeElement;this.visible=true;this.el.hidden=false;this.search.value='';this.filter('');this.search.focus();
  }
  hide() {
    this.visible=false;this.el.hidden=true;
    if(this.lastFocus?.isConnected)this.lastFocus.focus?.({preventScroll:true});
  }
  filter(query) {
    const terms=normalize(query.trim()).split(/\s+/).filter(Boolean);
    const list=this.entries.filter(entry=>terms.every(term=>entry.search.includes(term)));
    this.navigation.replaceChildren();this.buttons=new Map();this.count.textContent=`Разделов: ${list.length} / ${this.entries.length}`;
    for(const {section}of list){
      const button=el('button','',section.title);button.type='button';button.dataset.section=section.id;button.onclick=()=>this.select(section.id);this.buttons.set(section.id,button);this.navigation.append(button);
    }
    if(!list.length){this.content.replaceChildren(el('h2','','Ничего не найдено'),el('p','','Попробуйте название устройства, например «фильтр», «кресло» или «питание».'));return;}
    this.select(list.some(x=>x.section.id===this.activeId)?this.activeId:list[0].section.id);
  }
  select(id) {
    const section=SYSTEM_GUIDE.find(x=>x.id===id);if(!section)return;
    this.activeId=id;for(const [key,button]of this.buttons){button.classList.toggle('selected',key===id);if(key===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}
    const c=this.content;c.replaceChildren(el('h2','',section.title),el('p','system-guide-location',section.where),el('p','',section.purpose));
    if(section.steps){c.append(el('h3','','Порядок действий'));const list=el('ol');for(const text of section.steps)list.append(el('li','',text));c.append(list);}
    if(section.controls){c.append(el('h3','','Кнопки и органы управления'));c.append(this.table(['Орган / клавиша','Что делает','Условия'],section.controls));}
    if(section.indicators){c.append(el('h3','','Как читать показания'));c.append(this.table(['Показание','Что означает'],section.indicators));}
    const readings=systemGuideReadouts(this.ctx,id);if(readings.length){c.append(el('h3','','Состояние при открытии раздела'),this.table(['Параметр','Значение'],readings));}
    if(section.notes){c.append(el('h3','','Если действие недоступно'));const list=el('ul');for(const text of section.notes)list.append(el('li','',text));c.append(list);}
    c.scrollTop=0;
  }
  table(headings,rows) {
    const wrap=el('div','system-guide-table'),table=el('table'),head=el('thead'),tr=el('tr');for(const text of headings)tr.append(el('th','',text));head.append(tr);table.append(head);const body=el('tbody');
    for(const row of rows){const tr=el('tr');for(const text of row)tr.append(el('td','',String(text)));body.append(tr);}table.append(body);wrap.append(table);return wrap;
  }
  trapFocus(event) {
    if(event.code!=='Tab')return;
    const controls=[...this.el.querySelectorAll('button,input,[tabindex="0"]')].filter(x=>!x.disabled&&!x.hidden);
    const first=controls[0],last=controls.at(-1),active=document.activeElement;
    if(event.shiftKey&&(active===first||!this.el.contains(active))){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&(active===last||!this.el.contains(active))){event.preventDefault();first?.focus();}
  }
  dispose(){this.el.remove();}
}
