import {el,setText} from './dom.js';
import {PilotOrbitTelemetry} from '../shuttle/PilotOrbitTelemetry.js';
import {PilotOrbitDiagram} from './PilotOrbitDiagram.js';
import {Vector3} from 'three';
const number=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
const duration=v=>!Number.isFinite(v)?'нет замкнутого периода':v<10800?number(v/60,1)+' мин':number(v/3600,2)+' ч';
const distance=v=>!Number.isFinite(v)?'—':Math.abs(v)<1000?number(v,1)+' м':number(v/1000,2)+' км';
const KIND={elliptic:'Замкнутая орбита',parabolic:'Параболическая траектория',hyperbolic:'Уход от Земли',radial:'Радиальная траектория',unavailable:'Орбитальные данные недоступны'};

/** Read-only instruments on the existing pilot HUD cadence. Diagram data is
 * built at most twice per real second, only while its details are open. */
export class PilotOrbitReadout{
  constructor(parent,ctx){
    this.ctx=ctx;this.owner=null;this.model=null;this.sample={};this.lastPlotAt=-Infinity;this.el=el('div','pilot-orbit-instruments');parent.append(this.el);
    this.state=el('div','pilot-orbit-state','Орбита относительно Земли');this.el.append(this.state);
    const hero=el('div','pilot-metric-grid');this.el.append(hero);
    const tile=label=>{const r=el('div','pilot-metric'),v=el('div','pilot-metric-value','—');r.append(el('div','pilot-metric-label',label),v);hero.append(r);return v;};
    const row=(label,target=this.el)=>{const r=el('div','hp-row'),v=el('span','v','—');r.append(el('span','k',label),v);target.append(r);return v;};
    this.height=tile('ВЫСОТА · ЗЕМЛЯ');this.speed=tile('ОРБИТАЛЬНАЯ СКОРОСТЬ');this.apsides=row('Перигей / апогей');this.inclination=row('Наклонение / e');this.period=row('Период');
    this.details=el('details','pilot-orbit-details');this.details.append(el('summary','','Орбитальная схема и станция'));this.el.append(this.details);this.diagram=new PilotOrbitDiagram(this.details);
    this.stationRange=row('До центра станции',this.details);this.relativeSpeed=row('Скорость относительно станции',this.details);this.rangeRate=row('Удаление (+) / сближение (−)',this.details);this.radialOffset=row('Выше (+) / ниже (−) станции',this.details);this.alongOffset=row('Впереди (+) / позади (−)',this.details);this.normalOffset=row('Поперёк плоскости станции',this.details);this.planeAngle=row('Угол между плоскостями',this.details);
    this.radialSpeed=row('Удаление от Земли (+)',this.details);this.escapeSpeed=row('Местная скорость ухода',this.details);this.idealDeltaV=row('Идеальный запас Δv',this.details);this.c3=row('C3 относительно Земли',this.details);this.vInfinity=row('Избыток скорости v∞',this.details);
    this.airSpeed=row('Скорость относительно воздуха',this.details);this.airPressure=row('Скоростной напор',this.details);this.airLoad=row('Перегрузка от сопротивления',this.details);this.airSample={forceEciN:new Vector3(),dissipatedPowerW:0};this.entryTemperature=row('Температура обшивки',this.details);this.entryHeat=row('Поток тепла',this.details);
    this.details.append(el('p','obs-hint','Сопротивление рассчитано для стандартной атмосферы и приближённой формы корабля. Нагрев и разрушение без теплозащиты оцениваются приближённо. Посадка нынешних аппаратов не предусмотрена: для неё позже появятся специальные модули. Подъёмная сила, абляция и полёт обломков пока не рассчитаны.'));
    this.details.append(el('p','obs-hint','Высоты указаны над средним радиусом Земли. Положение станции сравнивается по центрам объектов; данные стыковочного узла приведены отдельно. Запас Δv не учитывает потери и резерв топлива.'));
    this.details.addEventListener('toggle',()=>{this.lastPlotAt=-Infinity;});
  }
  update(context){
    if(context!==this.owner){this.owner=context;this.model=context?new PilotOrbitTelemetry(context.flight,{readStationState:(t,r,v)=>this.ctx.app.universe.stationStateEci(t,r,v)}):null;this.lastPlotAt=-Infinity;}
    if(!this.model)return;
    const s=this.model.sample(this.sample);setText(this.state,s.earthIntersection?'Перигей ниже поверхности Земли':KIND[s.orbitKind]);this.state.classList.toggle('alert',s.earthIntersection);
    setText(this.height,number(s.heightKm,3)+' км');setText(this.speed,number(s.speedKmS,5)+' км/с');setText(this.apsides,Number.isFinite(s.perigeeKm)?Number.isFinite(s.apogeeKm)?number(s.perigeeKm,3)+' / '+number(s.apogeeKm,3)+' км':number(s.perigeeKm,3)+' км / нет апогея':'—');setText(this.inclination,number(s.inclinationDeg,2)+'° / '+number(s.eccentricity,4));setText(this.period,s.orbitValid?duration(s.periodS):'—');
    setText(this.stationRange,distance(s.stationRangeM));setText(this.relativeSpeed,number(s.relativeSpeedMps,3)+' м/с');setText(this.rangeRate,number(s.rangeRateMps,3)+' м/с');setText(this.radialOffset,distance(s.radialOffsetM));setText(this.alongOffset,distance(s.alongOffsetM));setText(this.normalOffset,distance(s.normalOffsetM));setText(this.planeAngle,number(s.planeAngleDeg,3)+'°');
    setText(this.radialSpeed,number(s.radialMps,2)+' м/с');setText(this.escapeSpeed,number(s.escapeSpeedKmS,4)+' км/с');setText(this.idealDeltaV,number(s.idealMainDeltaVMps,1)+' м/с');setText(this.c3,number(s.c3Km2S2,3)+' км²/с²');setText(this.vInfinity,Number.isFinite(s.vInfinityKmS)&&s.orbitKind==='hyperbolic'?number(s.vInfinityKmS,4)+' км/с':'—');
    const v=context.flight.vehicle,entry=context.entry;setText(this.entryTemperature,entry?number(entry.temperatureK-273.15,1)+' °C':'—');setText(this.entryHeat,entry?number(entry.fluxWm2/1000,2)+' кВт/м²':'—');
    try{
      const air=context.aerodynamics?.evaluate(v.r,v.v,v.attitude,v.time,this.airSample);
      setText(this.airSpeed,air?number(air.airSpeedMps,1)+' м/с':'—');
      setText(this.airPressure,air?(air.dynamicPressurePa<.001?air.dynamicPressurePa.toExponential(2):number(air.dynamicPressurePa,3))+' Па':'—');
      setText(this.airLoad,air?number(air.forceEciN.length()/(v.massKg*9.80665),5)+' g':'—');
    }catch{setText(this.airSpeed,'вне пределов расчёта');setText(this.airPressure,'—');setText(this.airLoad,'—');}
    const now=performance.now();if(this.diagramActive!==false&&this.details.open&&now-this.lastPlotAt>=500){this.diagram.update(this.model,s);this.lastPlotAt=now;}
  }
}
