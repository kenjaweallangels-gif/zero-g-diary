import { el } from './dom.js';
const PRIORITY={radio:0,info:1,warn:2,alert:3};

/** Stack of short messages (ship radio traffic, suit notices). Items fade after `ttl` seconds; at most `max` visible. */
export class Notifications {
  constructor(root, { max = 4, ttl = 10, mode = null } = {}) {
    this.el = el('div', 'nt');
    root.append(this.el);
    this.items = [];
    this.max = max;
    this.ttl = ttl;
    this.now = 0;
    this.mode = mode;
  }

  /** Station traffic stays in Ships.getLog; do not queue it behind pilot speech. */
  setMode(mode) {
    this.mode=mode;
    if(mode!=='pilot')return;
    for(let i=this.items.length-1;i>=0;i--){const item=this.items[i];if(item.scope==='station-traffic'&&item.priority<2){item.node.remove();this.items.splice(i,1);}}
  }

  /** notify(text, {kind: 'radio'|'info'|'warn'|'alert', ttl, scope}) */
  push(text, { kind = 'info', ttl = this.ttl, scope = 'general' } = {}) {
    if (!text) return false;
    const priority=PRIORITY[kind]??1;
    if(scope==='station-traffic'&&this.mode==='pilot'&&priority<2)return false;
    // A burst of routine traffic cannot evict a live warning. Expiring items
    // make room first; among live items keep urgency, then recency.
    if(this.items.length>=this.max){
      let remove=-1;
      for(let i=this.items.length-1;i>=0;i--)if(this.items[i].dead){remove=i;break;}
      if(remove<0)for(let i=this.items.length-1;i>=0;i--)if(this.items[i].priority<=priority){remove=i;break;}
      if(remove<0)return false;
      this.items[remove].node.remove();this.items.splice(remove,1);
    }
    const node = el('div', `nt-item ${kind}`);
    node.dataset.scope=scope;node.setAttribute('role',priority>=2?'alert':'status');
    const tag = el('span', 'nt-tag', kind === 'radio' ? 'РАДИО' : kind === 'warn' ? 'ВНИМАНИЕ' : kind === 'alert' ? 'ТРЕВОГА' : 'СИСТЕМА');
    node.append(tag, document.createTextNode(String(text)));
    const item = { node, until: this.now + ttl, dead: false, scope, priority };
    let index=0;while(index<this.items.length&&this.items[index].priority>priority)index++;
    // column-reverse: the first child is nearest the controls. Urgent messages
    // remain there even when a lower-priority message arrives later.
    this.el.insertBefore(node,this.items[index]?.node??null);this.items.splice(index,0,item);
    return true;
  }

  /** Presented seconds: bounded wall time normally, fixed frame steps in shot mode. */
  update(dt) {
    this.now += dt;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (!it.dead && this.now >= it.until) { it.dead = true; it.node.classList.add('hide'); it.until = this.now + 0.8; }
      else if (it.dead && this.now >= it.until) { it.node.remove(); this.items.splice(i, 1); }
    }
  }

  clear() { for (const it of this.items) it.node.remove(); this.items.length = 0; }
}
