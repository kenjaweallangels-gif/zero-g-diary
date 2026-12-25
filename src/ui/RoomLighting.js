import {el,show,setText} from './dom.js';
export class RoomLighting{
 constructor(root,ctx,hud){this.ctx=ctx;this.hud=hud;this.el=el('button','btn room-light-control hidden');this.el.type='button';this.el.dataset.action='room-light';this.el.onclick=()=>ctx.station.interior.roomLights.command();root.append(this.el);}
 update(){const system=this.ctx.station?.interior?.roomLights,r=system?.current(),hud=this.hud;const visible=!!r&&!hud.menu.visible&&!hud.loading.visible&&!hud.cleanView&&!this.ctx.observatory?.opened&&!this.ctx.observatory?.viewing&&!hud.guide.visible;show(this.el,visible);if(!visible)return;const blocked=this.ctx.time.paused||this.ctx.time.rate>10||!!this.ctx.player.state.sequence;this.el.disabled=blocked;setText(this.el,`Свет: ${['выкл','ночной','рабочий'][system.mode(r)]} · ${r.zone.name}`);this.el.title=blocked?'Снимите паузу и установите время не выше ×10':'Переключить свет в текущем отсеке';}
}
