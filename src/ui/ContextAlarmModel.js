// Presentation of existing conditions only. Suit limits match Helmet; instrument
// reserve comes from its finite power model. No new medical/pressure thresholds.
const DEFINITIONS=[
 ['ship-fault','Корабль','Полёт приостановлен','Проверьте состояние полёта в приборах.'],
 ['suit-oxygen','Скафандр','Мало O₂','Проверьте запас кислорода скафандра.'],
 ['suit-power','Скафандр','Низкий заряд','Проверьте заряд скафандра.'],
 ['suit-propellant','Скафандр','Мало топлива','Проверьте запас топлива ранца.'],
 ['tether','Персонаж','Трос отцеплен','Проверьте крепление страховочного троса.'],
 ['ship-power','Корабль','Малый остаток питания приборов','Отдельный аккумулятор экранов и света; управление полётом сохраняется.'],
 ['ship-data','Корабль','Нет актуальных данных полёта','Показания не подтверждены на текущий момент симуляции.'],
 ['station-data','Станция','Нет данных сервисного отсека','Питание измерений или показания недоступны. Это не подтверждение нормальной атмосферы.'],
 ['eva-speed','Персонаж','Высокая скорость','Скорость относительно станции превышает 2,5 м/с.'],
 ['time-rails','Персонаж','Фиксация при ускорении времени','Физика и ресурсы скафандра на паузе.']
];
export class ContextAlarmModel{
 constructor(){this.entries=DEFINITIONS.map(([id,subject,label,detail],order)=>({id,subject,label,detail,order,level:0,text:''}));this.active=[];}
 sample(s){
  for(const a of this.entries){a.level=0;a.text=a.label;}
  const [fault,oxygen,power,propellant,tether,shipPower,shipData,stationData,speed,rails]=this.entries;
  fault.level=s.shipPresent&&s.shipFault?2:0;
  if(s.actorSuited){
   this.resource(oxygen,s.actorOxygenPercent,20,8);this.resource(power,s.actorPowerPercent,20,8);this.resource(propellant,s.actorPropellantPercent,25,10);
  }
  if(s.actorHost==='space'){
   if(s.actorTetherDetached){tether.level=2;}
   else if(s.actorTetherTaut){tether.level=1;tether.text='Трос натянут';}
   speed.level=Number.isFinite(s.actorSpeedMps)&&s.actorSpeedMps>2.5?1:0;
  }
  if(s.shipPresent){
   shipData.level=s.shipValid?0:1;
   if(!s.shipPowerKnown){shipPower.level=1;shipPower.text='Нет данных питания приборов';}
   else if(s.shipPowerStatus==='depleted'){shipPower.level=2;shipPower.text='Батарея приборов разряжена';}
   else if(s.shipPowerStatus==='reserve'){shipPower.level=1;shipPower.text=`Малый остаток питания приборов · ${s.shipPowerPercent.toFixed(0)}%`;}
  }
  stationData.level=s.stationEnvironmentExpected&&!s.environmentKnown?1:0;
  rails.level=s.actorOnRails?1:0;
  this.active.length=0;for(const a of this.entries)if(a.level)this.active.push(a);
  this.active.sort((a,b)=>b.level-a.level||a.order-b.order);return this.active;
 }
 resource(a,value,warn,critical){
  if(!Number.isFinite(value)){a.level=1;a.text=`${a.id==='suit-oxygen'?'O₂':a.id==='suit-power'?'Заряд':'Топливо ранца'} · нет данных`;return;}
  if(value<=warn){a.level=value<=critical?2:1;a.text=`${a.label} · ${value.toFixed(0)}%`;}
 }
}
