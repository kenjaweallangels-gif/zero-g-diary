import {el,setText} from './dom.js';
import {ContextAlarmModel} from './ContextAlarmModel.js';
import './context-alerts.css';

/** Persistent conditions live outside the expiring notification queue. Stable
 * nodes prevent repeated announcements; only a changed summary is a live region.
 */
export class ContextAlerts{
 constructor(root,ctx,hud){
  this.root=root;this.ctx=ctx;this.hud=hud;this.model=new ContextAlarmModel();this.enabled=false;
  this.el=el('section','context-alerts');this.el.hidden=true;this.el.setAttribute('aria-label','Активные предупреждения');
  this.button=el('button','context-alert-toggle');this.button.type='button';this.button.setAttribute('aria-expanded','false');
  this.count=el('span','context-alert-count');this.title=el('span','context-alert-title');this.title.setAttribute('role','status');this.title.setAttribute('aria-live','polite');this.title.setAttribute('aria-atomic','true');
  this.button.append(this.count,this.title);this.list=el('ul','context-alert-list');this.list.hidden=true;this.list.setAttribute('aria-label','Причины предупреждений');this.rows=new Map();
  for(const a of this.model.entries){const node=el('li'),title=el('strong'),detail=el('span');node.dataset.condition=a.id;node.hidden=true;node.append(title,detail);this.list.append(node);this.rows.set(a.id,{node,title,detail});}
  this.button.onclick=e=>{this.setExpanded(!this.expanded);if(e.detail)this.button.blur();};
  this._escape=e=>{if(e.code==='Escape'&&this.expanded&&!this.el.hidden){e.preventDefault();e.stopImmediatePropagation();this.setExpanded(false);this.button.focus();}};
  window.addEventListener('keydown',this._escape,true);this.el.append(this.button,this.list);root.append(this.el);
 }
 setExpanded(on){this.expanded=!!on;this.list.hidden=!this.expanded;this.button.setAttribute('aria-expanded',String(this.expanded));if(on)this.hud.pilot.releaseManualHolds();}
 setVisible(on){this.enabled=!!on;this.syncVisibility();}
 syncVisibility(){
  const visible=this.enabled&&this.model.active.length>0;this.el.hidden=!visible;this.el.inert=!visible;this.root.classList.toggle('has-context-alerts',visible);
  if(!visible)this.setExpanded(false);
  this.hud.deck?.syncFocus();
 }
 update(s){
  const active=this.model.sample(s),first=active[0];
  setText(this.count,`${first?.level===2?'Тревога':'Внимание'} ${active.length}`);setText(this.title,first?`${first.subject} · ${first.text}`:'');
  this.el.dataset.level=first?.level===2?'alert':'warn';this.button.setAttribute('aria-label',`Активные предупреждения: ${active.length}. ${first?`${first.subject}: ${first.text}`:''}`);
  for(const a of this.model.entries){const row=this.rows.get(a.id);row.node.hidden=!a.level;row.node.dataset.level=a.level===2?'alert':'warn';row.node.style.order=a.level?String((2-a.level)*100+a.order):'';setText(row.title,`${a.subject} · ${a.text}`);setText(row.detail,a.detail);}
  this.syncVisibility();
 }
 dispose(){window.removeEventListener('keydown',this._escape,true);this.root.classList.remove('has-context-alerts');this.el.remove();}
}
