import * as THREE from 'three';

export const SERVICE_PLACARD_METRICS = Object.freeze({
  width: 1024, height: 1024, tileWidth: 500, tileHeight: 96,
  physicalWidth: .4, physicalHeight: .0768, texelsPerMeter: 1250,
  rgba8MipBytes: 1024*1024*4*4/3,
});

// Functional labels for the fictional station, not certified instructions for real flight hardware.
const CONTENT = [
  ['locker','ХРАНЕНИЕ ОСНАЩЕНИЯ','ПРИВЯЗАТЬ ГРУЗ · ЗАКРЫТЬ ЗАМКИ','#596672'],
  ['locker2','ИНДИВИДУАЛЬНЫЕ ЗАПАСЫ','ЛИЧНОЕ И ГИГИЕНИЧЕСКОЕ ОСНАЩЕНИЕ','#596672'],
  ['drawers','ИНСТРУМЕНТЫ И ЗИП','ПРОВЕРИТЬ КРЕПЛЕНИЯ ПЕРЕД ЗАКРЫТИЕМ','#596672'],
  ['expA','ЛАБОРАТОРНЫЙ КОМПЛЕКС','ПОДГОТОВКА И КОНТРОЛЬ ОБРАЗЦОВ','#315c7e'],
  ['expB','ОПТИЧЕСКИЕ ИЗМЕРЕНИЯ','СВЕТ · ДАТЧИКИ · РЕГИСТРАЦИЯ','#315c7e'],
  ['expC','ИЗОЛИРОВАННЫЕ ОПЫТЫ','РАБОЧИЙ ОБЪЁМ · КОНТРОЛЬ СРЕДЫ','#315c7e'],
  ['freezer','ХОЛОДИЛЬНОЕ ХРАНЕНИЕ','ОБРАЗЦЫ · ТЕМПЕРАТУРНЫЙ КОНТРОЛЬ','#315c7e'],
  ['eclss','ПОДГОТОВКА ВОЗДУХА','ВЕНТИЛЯЦИЯ · ФИЛЬТРЫ · РЕГЕНЕРАЦИЯ','#496e4c'],
  ['co2','УДАЛЕНИЕ УГЛЕКИСЛОГО ГАЗА','СОРБЕНТ · ЦИРКУЛЯЦИЯ · ДАВЛЕНИЕ','#496e4c'],
  ['water','ВОДОПОДГОТОВКА','ОЧИСТКА · РЕЦИРКУЛЯЦИЯ · ОТБОР ПРОБ','#315c7e'],
  ['power','ЭЛЕКТРОПИТАНИЕ','РАСПРЕДЕЛЕНИЕ · ЗАЩИТА · КОНТРОЛЬ ЛИНИЙ','#936b31'],
  ['med','МЕДИЦИНСКОЕ ОСНАЩЕНИЕ','ДИАГНОСТИКА · ПЕРВАЯ ПОМОЩЬ','#496e4c'],
  ['galley','КАМБУЗ','ПРИГОТОВЛЕНИЕ ПИЩИ · ГОРЯЧАЯ ВОДА','#7c674a'],
  ['ru','БОРТОВОЕ УПРАВЛЕНИЕ','СОСТОЯНИЕ СИСТЕМ · СВЯЗЬ · ТЕЛЕМЕТРИЯ','#315c7e'],
  ['ruB','РЕЗЕРВНЫЕ СИСТЕМЫ','ДИАГНОСТИКА · АВАРИЙНОЕ ПИТАНИЕ','#936b31'],
  ['blank','СЛУЖЕБНАЯ ПАНЕЛЬ','ДОСТУП К КОММУНИКАЦИЯМ ПО РЕГЛАМЕНТУ','#596672'],
  ['cq','ЖИЛАЯ КАЮТА','СОН · ЛИЧНОЕ ПРОСТРАНСТВО · ВЕНТИЛЯЦИЯ','#596672'],
  ['prop','ГАЗОВАЯ МАГИСТРАЛЬ','ДАВЛЕНИЕ · ЗАПОРНАЯ АРМАТУРА','#936b31'],
];
const FONT='"DejaVu Sans", "Segoe UI", Arial, sans-serif';

/** Small independent, genuinely redrawn text atlas; no duplicated emissive texture or per-frame updates. */
export class ServicePlacards {
  constructor() {
    const S=SERVICE_PLACARD_METRICS;
    this.canvas=document.createElement('canvas');this.canvas.width=S.width;this.canvas.height=S.height;
    this.rects=new Map();this.entries=[];this.map=null;
    const g=this.canvas.getContext('2d');
    g.fillStyle='#dce0d9';g.fillRect(0,0,S.width,S.height);
    for(let i=0;i<CONTENT.length;i++){
      const [type,title,purpose,stripe]=CONTENT[i],x=4+(i%2)*512,y=4+Math.floor(i/2)*112,w=S.tileWidth,h=S.tileHeight;
      g.fillStyle='#dce0d9';g.fillRect(x-4,y-4,w+8,h+8);
      g.fillStyle=stripe;g.fillRect(x,y,7,h);
      g.strokeStyle='#707a7f';g.lineWidth=1;g.strokeRect(x+.5,y+.5,w-1,h-1);
      g.textAlign='left';g.textBaseline='middle';g.fillStyle='#414b51';
      g.font=`12px ${FONT}`;g.fillText('БОРТОВОЕ ОСНАЩЕНИЕ · НАЗНАЧЕНИЕ',x+19,y+15);
      g.strokeStyle='#a0a9ab';g.beginPath();g.moveTo(x+18,y+28.5);g.lineTo(x+w-15,y+28.5);g.stroke();
      const fit=(text,size,min)=>{
        while(size>min){g.font=`bold ${size}px ${FONT}`;if(g.measureText(text).width<=w-38)break;size--;}
        g.font=`bold ${size}px ${FONT}`;
        return size;
      };
      const titlePixels=fit(title,29,20);
      g.fillStyle='#152027';g.fillText(title,x+19,y+49);
      const purposePixels=fit(purpose,15,12);
      g.fillStyle='#35434a';g.fillText(purpose,x+19,y+77);
      const r={u0:(x+.5)/S.width,v0:1-(y+h-.5)/S.height,u1:(x+w-.5)/S.width,v1:1-(y+.5)/S.height,px:[x,y,w,h]};
      this.rects.set(type,r);
      this.entries.push({type,title,purpose,px:r.px.slice(),physical:[S.physicalWidth,S.physicalHeight],texelsPerMeter:S.texelsPerMeter,titlePixels,purposePixels});
    }
  }

  rect(type) {return this.rects.get(({stow:'locker',open:'locker',glovebox:'expC'})[type]||type)||this.rects.get('blank');}

  textures(anisotropy=4) {
    if(this.map)return this.map;
    const map=this.map=new THREE.CanvasTexture(this.canvas);
    map.name='interior-functional-placards';map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=anisotropy;map.generateMipmaps=true;
    map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
    map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping;
    map.userData={source:'runtime-vector-canvas',...SERVICE_PLACARD_METRICS};
    return map;
  }

  manifest() {
    return {schema:'service-placards-v1',source:'runtime-vector-canvas',...SERVICE_PLACARD_METRICS,
      emissive:false,entries:this.entries.map(e=>({...e,px:e.px.slice(),physical:e.physical.slice()}))};
  }
}
