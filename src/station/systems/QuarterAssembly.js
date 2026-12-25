import * as T from 'three';
import {ServiceParts} from './ServiceParts.js';
import {portedPlate} from './PortedPlate.js';
import {QUARTER as Q,quarterDoorX} from '../MeridianQuartersLayout.js';
import {batchStatic,atlasDecals} from '../../core/StaticBatcher.js';
import {quarterVentFan,quarterVentBand} from './QuarterVentFan.js';
import {quarterRestSupport} from './QuarterRestSupport.js';

const LABELS={door:'Сдвинуть дверь',light:'Свет: выкл. / ночной / чтение',vent:'Вентиляция: тихо / усиленно'};
/** Mechanical privacy shutters, retained push/pull fans, visible air paths and real controls. */
export class QuarterAssembly{
 constructor(ctx,model,index,{batch=true}={}){
  this.ctx=ctx;this.model=model;this.index=index;this.parts=new ServiceParts(ctx,{name:`MERIDIAN CQ ${index+1}`});this.group=this.parts.root;
  const B=this.parts,M=B.mats;this.targets=new Map();this.readouts=[];this.leaves=[];this.rotors=[];this._labelAt=-Infinity;
  const root=B.assembly(`CQ${index+1}`,'Личное место','Общая шина ВЕКТОРА; воздух жилого модуля',null,{mounting:'MERIDIAN rack-edge rails; acoustic enclosure',serviceAccess:'Cabin entrance and retained duct covers',role:'Privacy, sleep restraint, adjustable light and ventilation'});
  for(const sy of [-1,1]){
   B.box(root,[0,sy*.735,Q.doorZ-.010],[2.04,.030,.025],M.metal,'Privacy shutter rolling track');
   for(const x of [-.97,.97])B.box(root,[x,sy*.735,-.0185],[.07,.04,.012],M.metal,'Track spacer against rear face of front panel');
  }
  for(const side of [-1,1]){
   const leaf=new T.Group();leaf.userData.animated=true;root.add(leaf);this.leaves.push({side,group:leaf});
   B.mesh(leaf,portedPlate(Q.openingWidth/2,Q.openingHeight,Q.doorThickness,[{x:-side*.12,y:0,r:.018}],{radius:.005,curveSegments:6}),M.paint,'Closed acoustic shutter with real recessed finger hole');
   for(const sy of [-1,1])for(const x of [-.145,.145]){
    B.box(leaf,[x,sy*.699,-.010],[.025,.026,.018],M.metal,'Captive roller bracket bolted to shutter');
    B.cylinder(leaf,[x,sy*.708,-.012],.012,.008,M.dark,'Captured privacy-door rolling element','z');
   }
   for(const sy of [-1,1])B.box(leaf,[side*.235,sy*.62,0],[.008,.10,.019],M.rubber,'Compliant leaf end stop');
  }
  for(const [fanIndex,x,y]of [[0,-Q.airX,Q.airY],[1,Q.airX,-Q.airY]]){
   const tube=quarterVentBand(B,root,[x,y,-.47],Q.ductInner,Q.ductOuter,.94,M.paint,'Open-bore cabin air duct');tube.rotation.x=Math.PI/2;
   const seal=quarterVentBand(B,root,[x,y,0],Q.ductOuter-.0005,Q.ductOuter+.006,.036,M.rubber,'Compliant seal in actual front air port');seal.rotation.x=Math.PI/2;
   // Staggered acoustic baffles pass air around the bends and block a direct optical hole.
   for(let k=0;k<2;k++){
    const radius=Q.ductInner+.0005,shape=new T.Shape();shape.moveTo(-.001,-radius);shape.lineTo(0,-radius);shape.absarc(0,0,radius,-Math.PI/2,Math.PI/2,false);shape.lineTo(-.001,radius);shape.closePath();
    const baffle=B.mesh(root,new T.ExtrudeGeometry(shape,{depth:.0015,bevelEnabled:false,curveSegments:8}),M.dark,'Staggered opaque air-path acoustic baffle');baffle.position.set(x,y,-.33-k*.07);baffle.rotation.z=k*Math.PI;
   }
   const direction=Math.sign(y),ceiling=(Q.height-Q.skin*2)/2;
   for(const z of [-.35,-.80]){
    const clamp=quarterVentBand(B,root,[x,y,z],Q.ductOuter,Q.ductOuter+.004,.025,M.metal,'Air duct support collar');clamp.rotation.x=Math.PI/2;
    B.box(root,[x,direction*(ceiling-.003),z],[.07,.006,.065],M.metal,'Retained duct hanger wall foot');
   }
   for(const z of [-.018,-.94]){
    const guard=quarterVentBand(B,root,[x,y,z],Q.ductInner,Q.ductOuter+.004,.008,M.metal,'Returned ventilation grille rim');guard.rotation.x=Math.PI/2;
    for(const d of [-.016,0,.016]){
     const width=2*Math.sqrt(Q.ductInner**2-d*d);B.box(root,[x,y+d,z],[width,.003,.003],M.metal,'Finger-safe ventilation grille bar');
    }
   }
   this.rotors.push(quarterVentFan(B,root,x,y,tube));
  }
  for(const face of [-1,1]){
   const controls=new T.Group();controls.position.set(.77,0,face===1?.0125:-.0825);controls.rotation.y=face===1?0:Math.PI;root.add(controls);
   for(const [action,y]of (face===1?[['door',0]]:[['door',.20],['light',.06],['vent',-.08]])){
    const button=B.cylinder(controls,[-.12,y,.011],.027,.022,M.yellow,`Functional ${action} command`,'z');button.userData.noBatch=true;this.targets.set(button,{index,action,label:LABELS[action],face});
    B.label(controls,[.055,y,.0002],[.205,.048],action==='door'?'ДВЕРЬ':action==='light'?'СВЕТ':'ВОЗДУХ');
   }
   if(face===-1){B.box(controls,[0,.43,.007],[.40,.24,.014],M.dark,'Retained live ventilation readout bezel');
    const readout=B.label(controls,[0,.43,.0142],[.38,.22],'',{live:true});if(readout)this.readouts.push(readout);
   }else B.label(controls,[0,.43,.0002],[.38,.09],`ЛИЧНОЕ МЕСТО ${index+1}`);
  }
  this.restSupport=quarterRestSupport(B,root);this.targets.set(this.restSupport.grip,{index,action:'rest',label:'Короткий отдых у опоры · сначала G — взяться'});
  this.update(true);
  if(batch){atlasDecals(this.group,{cellWidth:512,atlasWidth:2048,native:true,pad:4});batchStatic(this.group,()=>{}, {cell:0,mergeMaterials:false});}B.adopt(this.group);
 }
 update(force=false){
  const r=this.model.rooms[this.index];
  for(let i=0;i<this.leaves.length;i++){const l=this.leaves[i];l.group.position.set(quarterDoorX(l.side,r.door.position),0,Q.doorZ);}
  for(let i=0;i<this.rotors.length;i++)this.rotors[i].rotation.z=(i===0?1:-1)*r.angle[i];
  const now=performance.now();if(!force&&now-this._labelAt<500)return;this._labelAt=now;
  const lines=[`МЕСТО ${this.index+1} · ${r.door.position>.99?'ОТКРЫТО':r.door.position<.01?'ЗАКРЫТО':'ДВЕРЬ В ХОДЕ'}`,
   `${Math.round(r.rpm[0])} / ${Math.round(r.rpm[1])} об/мин`,`${(r.flowM3s*1000).toFixed(1)} л/с · расч. поток`];
  for(let i=0;i<this.readouts.length;i++)this.readouts[i].draw(this.model.supplyPower?lines:[],this.model.supplyPower);
 }
 dispose(){this.parts.dispose();}
}
