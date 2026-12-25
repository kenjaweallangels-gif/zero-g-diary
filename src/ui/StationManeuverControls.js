import { el } from './dom.js';

const duration=s=>!Number.isFinite(s)?'нет оценки':s>=86400?`${(s/86400).toFixed(1)} сут`:s>=3600?`${(s/3600).toFixed(1)} ч`:`${Math.ceil(s/60)} мин`;
const number=(n,d=1)=>Number.isFinite(n)?n.toFixed(d):'—';

/** Explicit low-thrust requests only. The normal orbit is never replaced by a sightseeing preset. */
export class StationManeuverControls {
  constructor(ctx,parent) {
    this.ctx=ctx;this.el=el('details','tc-orbit-maneuver');parent.append(this.el);
    this.el.append(el('summary','','Манёвр орбиты — по запросу'));
    this.el.append(el('p','tc-note','Постепенное изменение наклонения тягой двигателей. Автоматической смены орбит нет.'));
    const label=el('label','','Изменить наклонение, ° ');this.delta=el('input');this.delta.type='number';
    this.delta.min='-5';this.delta.max='5';this.delta.step='.25';this.delta.value='.25';this.delta.style.width='5em';
    this.delta.setAttribute('aria-label','Изменение наклонения орбиты в градусах');label.append(this.delta);this.el.append(label);
    const buttons=el('div','tc-row');this.el.append(buttons);
    const button=(text,fn)=>{const b=el('button','',text);b.type='button';b.onclick=()=>{fn();b.blur();};buttons.append(b);return b;};
    button('Рассчитать',()=>this.estimate());
    this.start=button('Начать манёвр',()=>this.request());
    this.cancel=button('Прекратить тягу',()=>{this.ctx.orbit.maneuver?.cancel(this.ctx.time.sim);this.update();});
    this.preview=el('p','tc-note');this.state=el('p','tc-note');this.progress=el('progress');this.progress.max=1;this.progress.value=0;
    this.progress.setAttribute('aria-label','Выполнение изменения наклонения');this.el.append(this.preview,this.progress,this.state);
    this.el.append(el('p','tc-note','Масса станции и параметры электрореактивной установки — проектные допущения. Большой манёвр может занимать месяцы; ускорение времени не добавляет тяги.'));
    this.delta.oninput=()=>this.estimate();this.el.ontoggle=()=>{if(this.el.open)this.estimate();};this.update();
  }
  estimate() {
    const model=this.ctx.orbit.maneuver;
    if(!model){this.preview.textContent='Расчёт двигателя недоступен';this.start.disabled=true;return null;}
    const result=model.estimate({deltaInclinationDeg:Number(this.delta.value)},this.ctx.time.sim);this._estimate=result;
    this.preview.textContent=result.ok?`Цель ${number(result.targetInclinationDeg,2)}° · Δv около ${number(result.deltaVMps)} м/с · топливо около ${number(result.estimatedPropellantKg)} кг · длительность около ${duration(result.estimatedSeconds)}`:
      result.message||'Манёвр недоступен: проверьте диапазон и запас топлива';
    this.start.disabled=!result.ok;return result;
  }
  request() {
    if(!this.estimate()?.ok)return;
    const result=this.ctx.orbit.maneuver.request({deltaInclinationDeg:Number(this.delta.value)},this.ctx.time.sim);
    this.preview.textContent=result.ok?'Манёвр начат. Направление тяги меняется вдоль витка; плоскость изменяется постепенно.':result.message||'Манёвр отклонён';
    if(result.ok)this.ctx.hud?.notify?.('Начат постепенный орбитальный манёвр');this.update();
  }
  update() {
    const model=this.ctx.orbit.maneuver;
    if(!model){this.start.disabled=true;this.cancel.disabled=true;return;}
    const info=model.info(this.ctx.time.sim),names={off:'Обычная орбита',burning:'Работают двигатели',coasting:'Движение без тяги',completed:'Манёвр завершён',cancelled:'Тяга прекращена','power-limited':'Ограничение мощности','propellant-exhausted':'Топливо исчерпано'};
    this.state.textContent=`${names[info.status]||info.status} · наклонение ${number(info.currentInclinationDeg,3)}°\nТяга ${number(info.thrustN,2)} Н · мощность ${number(info.powerW/1000)} кВт · осталось ${number(info.remainingPropellantKg)} кг${info.active?`\nОсталось примерно ${duration(info.estimatedRemainingSeconds)}`:''}`;
    this.progress.value=Math.max(0,Math.min(1,info.progress||0));this.cancel.disabled=!info.active;
    this.start.disabled=!!info.active||!this._estimate?.ok;
  }
}
