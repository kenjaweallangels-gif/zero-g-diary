// Authored microgravity cargo cassettes; dimensions/loads are not certified ISS hardware.
export const COMMON_STOWAGE=Object.freeze({width:1.00,height:1.58,depth:.36,sheet:.0015,
 travel:.28,frictionN:14,latchTravel:.012,trackAcross:.82,wallZ:1.12,wallY:-8,
 drawerWidth:.94,drawerHeight:1.50,drawerDepth:.31,drawerCenterZ:-.152,
 movingCenterZ:-.1385,movingHalfX:.473,movingHalfY:.755,movingHalfZ:.190});

const LOADS=[
 ['maintenance','РЕМОНТ',[['Крепёж: ремонтный комплект',6.5],['Ручной инструмент',8.0],['Кабельные перемычки',3.2],['Изоляционные накладки',1.5],['Запасные уплотнения',1.2],['Переходники',3.4]]],
 ['housekeeping','УБОРКА',[['Сухие салфетки',2.0],['Чистящие салфетки',3.0],['Мягкие щётки',.8],['Сбор мусора',3.0],['Сменные мешки',1.2],['Протирочная ткань',1.5]]],
 ['linen','БЕЛЬЁ',[['Полотенца',2.4],['Чистые вкладыши',1.8],['Сменная одежда',3.2],['Полотенца',2.4],['Чистые вкладыши',1.8],['Сменная одежда',3.2]]],
 ['restraints','КРЕПЛЕНИЯ',[['Удерживающие ленты',2.4],['Карабины',3.5],['Эластичные стяжки',1.2],['Фиксаторы пакетов',1.6],['Петли для ног',1.5],['Защитные накладки',1.2]]],
];
export const COMMON_STOWAGE_BAYS=Object.freeze(LOADS.map(([code,title,load],index)=>Object.freeze({
 code,title,index,x:4.275+index*1.05,wall:'stbd',slot:index,
 items:Object.freeze(load.map(([name,massKg],i)=>Object.freeze({
  id:`MS${index+1}-${String(i+1).padStart(2,'0')}`,name,massKg,
  x:i%2? .225:-.225,baseY:[-.65,-.16,.33][Math.floor(i/2)],
  width:.40,height:.39,depth:.27,shapeProfile:'cargo',shapePhase:((i+2*index)%4)*Math.PI/2,restrained:true,location:`meridian/${code}/cassette`,
 }))),
})));
