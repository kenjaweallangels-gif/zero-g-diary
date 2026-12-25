import * as T from 'three';
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js';
import {MOBILE_LAYOUT as L,mobileSeatReservations,validateInspectionHatches} from './MobileCraftLayout.js';

// Material families are authored appearance proposals, not measured flight hardware.
const finish=(name,color,roughness,metalness=0)=>{const m=new T.MeshStandardMaterial({color,roughness,metalness});m.name=name;return m;};
function outline(points){const s=new T.Shape(points.map(p=>new T.Vector2(...p)));s.closePath();return s;}
function rectangle(cx,cy,w,h){const p=new T.Path();p.moveTo(cx-w/2,cy-h/2);p.lineTo(cx-w/2,cy+h/2);p.lineTo(cx+w/2,cy+h/2);p.lineTo(cx+w/2,cy-h/2);p.closePath();return p;}
function offsetPolygon(points,d){
 const edges=points.map((a,i)=>{const b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);return {a:[a[0]+dy/len*d,a[1]-dx/len*d],v:[dx,dy]};});
 return edges.map((b,i)=>{const a=edges[(i+edges.length-1)%edges.length],cross=(u,v)=>u[0]*v[1]-u[1]*v[0],t=cross([b.a[0]-a.a[0],b.a[1]-a.a[1]],b.v)/cross(a.v,b.v);return [a.a[0]+a.v[0]*t,a.a[1]+a.v[1]*t];});
}
function extrude(shape,depth){return new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1,curveSegments:64});}

export function createMobileCraft(){
 const root=new T.Group();root.name='Мобильный корабль · проектная компоновка';
 root.userData={layout:L,ordinaryInstalled:false,inspectionOnly:true};
 const materials={paint:finish('Окрашенная оболочка · проект',0xcbd5dc,.39,.25),deck:finish('Рифлёный настил · проект',0x303b47,.8,.1),frame:finish('Металлическая рама · проект',0x6e7b83,.3,.8),trim:finish('Полимерная панель · проект',0xc4c7be,.68),cloth:finish('Ткань кресла · проект',0x284f67,.92),belt:finish('Лента привязи · только уложенная геометрия',0x1c2429,.95),gasket:finish('Контур уплотнения · без расчёта обжатия',0x172126,.9),glass:new T.MeshPhysicalMaterial({name:'Остекление · условный оптический материал',color:0xa8d3de,roughness:.08,metalness:0,transparent:true,opacity:.27,depthWrite:false,side:T.FrontSide}),lamp:finish('Рассеиватель · без фотометрической приёмки',0xe8edec,.5)};
 materials.lamp.emissive.set(0xd1e5ff);materials.lamp.emissiveIntensity=.55;
 const objects=new Map(),solids=[],inspection=[],doorPivots={};
 function part(parent,id,label,geometry,material,position=[0,0,0],description='Проектная геометрия. Размеры и свойства требуют дальнейшей проверки.'){
  const m=new T.Mesh(geometry,material);m.name=label;m.position.fromArray(position);m.castShadow=!material.transparent;m.receiveShadow=true;
  m.userData={id,label,description,materialFamily:material.name,inspectionOnly:true};parent.add(m);objects.set(id,m);inspection.push(m);if(!material.transparent)solids.push(m);return m;
 }
 const box=(parent,id,label,size,pos,mat,desc)=>part(parent,id,label,new T.BoxGeometry(...size),mat,pos,desc);
 const shell=new T.Group();shell.name='Оболочка и окна';root.add(shell);
 const inner=L.crossSection,outer=offsetPolygon(inner,L.shellBuildUpM),z0=L.shellZ[0],z1=L.shellZ[1];
 // Each cross-section strip is a closed material prism; roof glazing replaces real holes.
 for(let i=0;i<inner.length;i++){
  if(i===4)continue;const j=(i+1)%inner.length;
  part(shell,`shell-${i}`,i===0?'Несущий настил':'Сектор оболочки',extrude(outline([inner[i],outer[i],outer[j],inner[j]]),z1-z0),i===0?materials.deck:materials.paint,[0,0,z0],'Замкнутый проектный пакет оболочки толщиной 50 мм. Это габарит конструкции, не сплошная сертифицированная металлическая стенка.');
 }
 const roofRanges=[[-4.05,-3.62],[-1.78,-1.27],[1.27,4.95]],windowRanges=[[-3.62,-1.78],[-1.27,1.27]];
 for(const[a,b]of roofRanges)part(shell,`roof-${a}`,'Сплошная перемычка крыши',extrude(outline([inner[4],outer[4],outer[5],inner[5]]),b-a),materials.paint,[0,0,a]);
 for(const[a,b]of windowRanges){
  const ox=outer[4][0];
  for(const side of[-1,1])part(shell,`roof-edge-${a}-${side}`,'Боковая полоса крыши',extrude(outline([[side*1.22,1.15],[side*1.22,1.2],[side*ox,1.2],[side*inner[4][0],1.15]]),b-a),materials.paint,[0,0,a]);
  const gasket=outline([[-1.22,a],[1.22,a],[1.22,b],[-1.22,b]]);gasket.holes.push(rectangle(0,(a+b)/2,2.4,b-a-.04));
  const frame=part(shell,`roof-gasket-${a}`,'Контур верхнего окна',extrude(gasket,.012),materials.gasket,[0,1.181,0]);frame.rotation.x=Math.PI/2;
  box(shell,`roof-glass-${a}`,'Верхнее остекление',[2.4,.012,b-a-.04],[0,1.175,(a+b)/2],materials.glass,'Настоящий проём в крыше, стекло толщиной 12 мм. Оптика и прочность пока условные.');
 }
 const front=outline(outer);front.holes.push(rectangle(0,.4,2.84,1.14));part(shell,'front-bulkhead','Передняя переборка с настоящим окном',extrude(front,.05),materials.paint,[0,0,-4.1]);
 const frontFrame=outline([[-1.42,-.17],[1.42,-.17],[1.42,.97],[-1.42,.97]]);frontFrame.holes.push(rectangle(0,.4,2.8,1.1));part(shell,'front-gasket','Рамка переднего окна',extrude(frontFrame,.012),materials.gasket,[0,0,-4.081]);
 box(shell,'front-glass','Переднее остекление',[2.8,1.1,.012],[0,.4,-4.075],materials.glass);
 const hull=(id,label,points,mat)=>part(shell,id,label,new ConvexGeometry(points.map(p=>new T.Vector3(...p))),mat);
 hull('nose','Низкая носовая секция',[-1,1].flatMap(s=>[[s*.7,-.76,-5.4],[s*.7,-.50,-5.4],[s*1.4,-.9,-4.1],[s*1.4,-.23,-4.1]]),materials.paint);
 for(const s of[-1,1]){
  hull(`wing-${s}`,'Проектная неподвижная консоль крыла',[[s*1.75,-.69,-.6],[s*1.75,-.55,-.6],[s*1.75,-.69,3.6],[s*1.75,-.55,3.6],[s*4.5,-.64,1],[s*4.5,-.60,1],[s*4.5,-.64,3],[s*4.5,-.60,3]],materials.paint);
  box(shell,`engine-${s}`,'Резерв двигательного модуля',[.6,.65,1.4],[s*2.05,-.45,4.7],materials.frame,'Габаритный резерв. Тяга, баки, массы и струи не рассчитаны.');
 }
 const cabin=new T.Group();cabin.name='Кресла и салон';root.add(cabin);
 for(const r of mobileSeatReservations()){
  const [,row,col]=r.id.split('-'),x=L.seatX[+col],z=L.seatZ[+row],g=new T.Group();g.name=r.role==='pilot'?'Место пилота':'Место пассажира';g.userData={id:r.id,reservation:r};cabin.add(g);
  box(g,r.id+'-pedestal','Стойка кресла',[.24,.46,.32],[x,-.67,z],materials.frame);
  box(g,r.id+'-pan','Подушка кресла',[.9,.08,.72],[x,-.4,z],materials.cloth);
  box(g,r.id+'-back','Спинка кресла',[.9,1.04,.08],[x,.16,z+.36],materials.cloth);
  for(const s of[-1,1]){
   box(g,r.id+`-arm-post-${s}`,'Опора подлокотника',[.04,.285,.04],[x+s*.35,-.2175,z-.05],materials.frame);
   box(g,r.id+`-arm-${s}`,'Подлокотник',[.38,.05,.48],[x+s*.34,-.05,z-.05],materials.trim);
   box(g,r.id+`-belt-${s}`,'Уложенная плечевая лента',[.045,.90,.003],[x+s*.18,.16,z+.3185],materials.belt,'Уложенная лента на спинке. Анимация надевания, обжатие и передача усилий не реализованы.');
  }
  box(g,r.id+'-lap','Уложенная поясная лента',[.76,.003,.045],[x,-.3585,z],materials.belt);
 }
 for(const s of[-1,1]){
  box(cabin,`light-${s}`,'Потолочный рассеиватель',[.10,.016,5.5],[s*1.34,1.142,-.9],materials.lamp);
  const pod=box(cabin,`pilot-panel-${s}`,'Боковой пульт пилота',[.14,.22,.65],[s*1.53,.24,-2.95],materials.trim);pod.userData.description='Только неподвижный макет пульта. Управление полётом пока не подключено.';
 }
 const airlock=new T.Group();airlock.name='Мини-шлюз';root.add(airlock);
 const A=L.airlock;
 for(const[id,z]of[['inner',2.65],['outer',4.9]]){
  const shape=outline(inner),hole=new T.Path();hole.absarc(0,A.centreY,A.radius,0,Math.PI*2,true);shape.holes.push(hole);
  part(airlock,`${id}-bulkhead`,'Переборка шлюза с круглым проходом',extrude(shape,.05),materials.trim,[0,0,z]);
  const pivot=new T.Group();pivot.position.set(A.hingeX,A.centreY,id==='inner'?2.63:4.97);airlock.add(pivot);doorPivots[id]=pivot;
  const leaf=outline(Array.from({length:128},(_,i)=>{const t=i/128*Math.PI*2;return [Math.cos(t)*A.leafRadius,Math.sin(t)*A.leafRadius];}));
  part(pivot,`${id}-hatch`,'Створка шлюза · инспекционный ход',extrude(leaf,A.leafThickness),materials.paint,[-A.hingeX,0,-A.leafThickness/2],'Поза осмотра. Замки, приводы, петли, давление и физическая блокировка ещё не реализованы.');
 }
 for(const s of[-1,1])box(airlock,`airlock-wall-${s}`,'Боковая стенка мини-шлюза',[.04,2.05,2.2],[s*.72,.125,3.8],materials.trim);
 const reserves=new T.Group();reserves.name='Резерв двух скафандров · не готовые модели';root.add(reserves);
 const reserveMaterial=new T.MeshBasicMaterial({name:'Условный габарит · не материал скафандра',color:0x45cfc2,wireframe:true,transparent:true,opacity:.65});
 for(const x of L.suitStorageX){const m=box(reserves,`suit-reserve-${x}`,'Резерв хранения одного скафандра',L.suitStorageM,[x,.075,2],reserveMaterial,'Условный прямоугольный габарит, а не обмер реального скафандра. Надевание и фиксация не реализованы.');m.userData.noCollide=true;}
 function setHatches(inner=0,outer=0){validateInspectionHatches(inner,outer);doorPivots.inner.rotation.y=-inner*Math.PI/2;doorPivots.outer.rotation.y=outer*Math.PI/2;root.updateMatrixWorld(true);}
 function dispose(){for(const m of objects.values())m.geometry.dispose();for(const m of Object.values(materials))m.dispose();reserveMaterial.dispose();}
 setHatches();return {root,shell,cabin,airlock,reserves,objects,solids,inspection,doorPivots,materials,setHatches,dispose};
}
