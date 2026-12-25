import {el,setText} from './dom.js';
const NS='http://www.w3.org/2000/svg';
const svg=(name,attrs)=>{const e=document.createElementNS(NS,name);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
const attr=(e,k,v)=>{v=String(v);if(e.getAttribute(k)!==v)e.setAttribute(k,v);};
const STEPS=[1,2,5,10];

/** Orthographic transverse port coordinates, not a camera image, trajectory
 * predictor or capture permission. The line is one second of constant drift. */
export class PilotApproachPlot{
 constructor(parent){
  this.el=el('figure','pilot-approach');this.title=el('figcaption','pilot-approach-title','Поперечное смещение · оси узла');this.chart=svg('svg',{viewBox:'0 0 240 180',class:'pilot-approach-chart',role:'img','aria-label':'Положение относительно узла недоступно'});
  this.chart.append(svg('rect',{x:50,y:20,width:140,height:140,class:'pilot-approach-bound'}),svg('path',{d:'M50 90H190M120 20V160',class:'pilot-approach-axis'}),svg('circle',{cx:120,cy:90,r:5,class:'pilot-approach-port'}));
  const right=svg('text',{x:197,y:94,class:'pilot-approach-axis-label'}),up=svg('text',{x:124,y:14,class:'pilot-approach-axis-label'});right.textContent='+X';up.textContent='+Y';this.chart.append(right,up);
  this.drift=svg('line',{class:'pilot-approach-drift',visibility:'hidden'});this.end=svg('circle',{r:2,class:'pilot-approach-drift-end',visibility:'hidden'});this.ship=svg('path',{d:'M0 -5L5 0L0 5L-5 0Z',class:'pilot-approach-ship',visibility:'hidden'});this.chart.append(this.drift,this.end,this.ship);
  this.scale=el('div','pilot-approach-scale','Нет достоверного положения');this.note=el('p','pilot-main-note','○ Узел · ◇ Корабль. X — вправо, Y — вверх. Линия — дрейф за 1 с при неизменной скорости, не расчёт траектории.');this.el.append(this.title,this.scale,this.chart,this.note);parent.append(this.el);
 }
 update(s,aligned=true){
  const valid=aligned&&s.valid&&Number.isFinite(s.rightM)&&Number.isFinite(s.upM),drift=valid&&Number.isFinite(s.rightMps)&&Number.isFinite(s.upMps);
  attr(this.ship,'visibility',valid?'visible':'hidden');attr(this.drift,'visibility',drift?'visible':'hidden');attr(this.end,'visibility',drift?'visible':'hidden');
  if(!valid){setText(this.scale,'Нет достоверного положения');attr(this.chart,'aria-label','Положение относительно узла недоступно');return;}
  const endX=s.rightM+(drift?s.rightMps:0),endY=s.upM+(drift?s.upMps:0),need=Math.max(.1,1.25*Math.max(Math.abs(s.rightM),Math.abs(s.upM),Math.abs(endX),Math.abs(endY))),base=10**Math.floor(Math.log10(need));let scale=10*base;
  for(const step of STEPS)if(step*base>=need){scale=step*base;break;}
  const x=120+70*s.rightM/scale,y=90-70*s.upM/scale;
  attr(this.ship,'transform',`translate(${x} ${y})`);
  if(drift){attr(this.drift,'x1',x);attr(this.drift,'y1',y);attr(this.drift,'x2',120+70*endX/scale);attr(this.drift,'y2',90-70*endY/scale);attr(this.end,'cx',120+70*endX/scale);attr(this.end,'cy',90-70*endY/scale);}
  setText(this.scale,`Шкала ±${Number(scale.toPrecision(5))} м · ${drift?'дрейф за 1 с':'дрейф неизвестен'}`);attr(this.chart,'aria-label',`Оси узла: вправо ${s.rightM.toFixed(3)} м, вверх ${s.upM.toFixed(3)} м; шкала ±${scale} м${drift?`, дрейф вправо ${s.rightMps.toFixed(3)}, вверх ${s.upMps.toFixed(3)} м/с`:'. Дрейф неизвестен'}`);
 }
}
