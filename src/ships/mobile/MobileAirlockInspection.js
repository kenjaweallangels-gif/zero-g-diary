import * as T from 'three';import {MOBILE_LAYOUT as L} from './MobileCraftLayout.js';
// A scalar inspection path, NOT time/forces/pressure or an articulated crew animation.
export const MOBILE_EGRESS_PHASES=Object.freeze([
 {end:.12,label:'Открытие внутреннего люка'},
 {end:.42,label:'Перемещение одного габарита в камеру'},
 {end:.52,label:'Закрытие внутреннего люка'},
 {end:.62,label:'Открытие наружного люка'},
 {end:.94,label:'Перемещение габарита наружу'},
 {end:1,label:'Закрытие наружного люка'}
]);
export class MobileAirlockInspection{
 constructor(model){
  this.model=model;this.group=new T.Group();this.group.name='Инспекционный маршрут · условный габарит';this.group.matrixAutoUpdate=false;
  const material=new T.MeshBasicMaterial({name:'Условный габарит в невесомости · не скафандр',color:0x57e9c3,transparent:true,opacity:.85,wireframe:true});
  this.proxy=new T.Mesh(new T.BoxGeometry(...L.floatingSuitProxyM),material);this.proxy.name='Один горизонтальный условный габарит';this.proxy.userData={noCollide:true,inspectionOnly:true,measuredSuit:false};this.group.add(this.proxy);
  this.state={progress:0,phase:0,label:'',inner:0,outer:0,z:0};this.setProgress(0);
 }
 setProgress(progress){
  if(!Number.isFinite(progress)||progress<0||progress>1)throw new RangeError('Inspection progress must be finite in [0,1]');
  let phase=MOBILE_EGRESS_PHASES.findIndex(p=>progress<=p.end);if(phase<0)phase=5;
  const start=phase===0?0:MOBILE_EGRESS_PHASES[phase-1].end,t=(progress-start)/(MOBILE_EGRESS_PHASES[phase].end-start);
  let inner=0,outer=0,z=0;
  if(phase===0)inner=t;
  else if(phase===1){inner=1;z=3.8*t;}
  else if(phase===2){inner=1-t;z=3.8;}
  else if(phase===3){outer=t;z=3.8;}
  else if(phase===4){outer=1;z=3.8+3.6*t;}
  else{outer=1-t;z=7.4;}
  this.model.setHatches(inner,outer);this.model.root.updateMatrixWorld(true);this.group.matrix.copy(this.model.root.matrixWorld);this.proxy.position.set(0,L.airlock.centreY,z);this.group.updateMatrixWorld(true);
  Object.assign(this.state,{progress,phase,label:MOBILE_EGRESS_PHASES[phase].label,inner,outer,z});return this.state;
 }
 dispose(){this.proxy.geometry.dispose();this.proxy.material.dispose();this.group.removeFromParent();}
}
