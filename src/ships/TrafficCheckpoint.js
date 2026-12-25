import * as T from 'three';
import {Path,Mover,Attitude} from './Flight.js';
import {trafficProfile} from './TrafficProfile.js';
const FIELDS=['state','roll','strobePhase','dockedSince','engineGlow','burning','dockLightsOn','dockLightLevel','petalOpen','petalExtend','panelDeploy','doorOpen','dishMode'];
const FLIGHT=['phase','t','roll','sFlip','sbEnd','kind'];
const MOVER=['s','speed','aMax','done','lastAccel'];
const pick=(v,keys)=>Object.fromEntries(keys.filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));
const validArray=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const phases=['unlatch','pushoff','turn','depart','arrive','hold','approach','dock','settle','loiter'];
export function captureTraffic(mod){
 return {rng:mod.rng.getState(),t:mod.traffic.t,nextUndock:mod.traffic.nextUndock,nextArrival:mod.traffic.nextArrival,targetDocked:mod.traffic.targetDocked,log:mod.getLog(),flying:mod.traffic.flying.map(s=>s.id),ports:mod.traffic.ports.map(p=>({id:p.id,occupant:p.occupant?.id??null,reserved:p.reserved===true})),
  ships:mod.ships.map(s=>{const f=s.flight;return {...pick(s,FIELDS),id:s.id,type:s.type,position:s.group.position.toArray(),quaternion:s.group.quaternion.toArray(),visible:s.group.visible,velocity:s.velocity.toArray(),port:s.port?.id??null,puffAcc:s.puffAcc?{...s.puffAcc}:null,tracking:Object.fromEntries((s.info?.track||[]).flatMap(t=>[t.yaw,t.pitch].filter(Boolean)).map(name=>[name,s.rig.pivots[name].rotation.toArray()])),anim:pick(s.anim,Object.keys(s.anim).filter(k=>k!=='applied')),
   att:s.att?{target:s.att.target.toArray(),omega:s.att.omega.toArray(),alpha:s.att.alpha.toArray(),omegaMax:s.att.omegaMax,alphaMax:s.att.alphaMax,error:s.att.error}:null,
   flight:f?{...pick(f,FLIGHT),port:f.port?.id??null,far:f.far?.toArray()??null,dock:f.dock?.toArray()??null,path:f.path?{n:f.path.n,pts:Array.from(f.path.pts),cum:Array.from(f.path.cum),length:f.path.length}:null,mover:f.mover?pick(f.mover,MOVER):null}:null};})};
}
/** Validate and construct detached dynamic records before touching live objects. */
export function planTrafficRestore(mod,data){
 if(!data||!Number.isInteger(data.rng)||data.rng<0||data.rng>0xffffffff||!['t','nextUndock','nextArrival','targetDocked'].every(k=>Number.isFinite(data[k])&&data[k]>=0)||data.ships?.length!==mod.ships.length||data.ports?.length!==mod.traffic.ports.length||!Array.isArray(data.log)||data.log.length>20||data.log.some(x=>typeof x!=='string'))throw Error('Несовместимый трафик станции');
 const ports=new Map(mod.traffic.ports.map(p=>[p.id,p])),ships=new Map(mod.ships.map(s=>[s.id,s])),seen=new Set(),prepared=[];
 for(const row of data.ships){
  const s=ships.get(row.id);if(!s||seen.has(row.id)||s.type!==row.type||!['idle','docked','undock','depart','arrive','approach','dock','loiter'].includes(row.state)||!validArray(row.position,3)||!validArray(row.velocity,3)||!validArray(row.quaternion,4)||Math.abs(Math.hypot(...row.quaternion)-1)>1e-5||row.port!==null&&!ports.has(row.port)||typeof row.visible!=='boolean')throw Error('Неверный корабль в сохранении');seen.add(row.id);
  for(const key of FIELDS)if(row[key]!==undefined&&typeof row[key]!==typeof s[key]&&!(key==='dishMode'&&typeof row[key]==='string'))throw Error('Неверное состояние корабля');
  let att=null,flight=null;
  if(row.att){const a=row.att;if(!validArray(a.target,4)||!validArray(a.omega,3)||!validArray(a.alpha,3)||!['omegaMax','alphaMax','error'].every(k=>Number.isFinite(a[k])&&a[k]>=0))throw Error('Неверная ориентация корабля');att=new Attitude(a.omegaMax,a.alphaMax);att.target.fromArray(a.target);att.omega.fromArray(a.omega);att.alpha.fromArray(a.alpha);att.error=a.error;}
  if(row.flight){const f=row.flight;if(!phases.includes(f.phase)||!Number.isFinite(f.t)||f.t<0||!att||f.port!==null&&!ports.has(f.port))throw Error('Неверная фаза трафика');flight={...pick(f,FLIGHT)};if(f.port!==null){flight.port=ports.get(f.port);flight.corr=mod.traffic.corridor(flight.port);}for(const key of ['far','dock'])if(f[key]!==null){if(!validArray(f[key],3))throw Error('Неверный маршрут');flight[key]=new T.Vector3().fromArray(f[key]);}else flight[key]=null;
   if(f.path){const p=f.path;if(!Number.isInteger(p.n)||p.n<2||p.n>2000||!validArray(p.pts,p.n*3)||!validArray(p.cum,p.n)||!(p.length>0)||p.cum[0]!==0||p.cum.some((v,i)=>v<0||i&&v<p.cum[i-1])||p.cum.at(-1)!==p.length)throw Error('Неверная траектория');const path=new Path(p.n);path.pts.set(p.pts);path.cum.set(p.cum);path.length=p.length;flight.path=path;}
   if(f.mover){if(!flight.path||!flight.corr||MOVER.some(k=>typeof f.mover[k]!==typeof new Mover()[k]))throw Error('Неверный интегратор трафика');const kind=['unlatch','pushoff'].includes(f.phase)?'undock':['turn','depart'].includes(f.phase)?'depart':['arrive','hold'].includes(f.phase)?'arrive':'approach';const m=new Mover().start(flight.path,trafficProfile(kind,flight.path,s,flight.corr),f.mover.aMax);Object.assign(m,pick(f.mover,MOVER));flight.mover=m;}
  }
  if(row.puffAcc!==null&&(!row.puffAcc||['t','r','m'].some(k=>!Number.isFinite(row.puffAcc[k])||row.puffAcc[k]<0)))throw Error('Неверные накопители выхлопа');
  if(!row.tracking||Object.entries(row.tracking).some(([name,value])=>!s.rig?.pivots[name]||!Array.isArray(value)||value.length!==4||!value.slice(0,3).every(Number.isFinite)||!['XYZ','YXZ','ZXY','ZYX','YZX','XZY'].includes(value[3])))throw Error('Неверные приводы антенн');
  if(!row.anim||Object.keys(row.anim).some(k=>k==='applied'||!Object.hasOwn(s.anim,k)))throw Error('Неверная анимация корабля');prepared.push({s,row,att,flight});
 }
 if(!Array.isArray(data.flying)||new Set(data.flying).size!==data.flying.length||data.flying.some(id=>!ships.has(id)||!prepared.find(x=>x.s.id===id).flight))throw Error('Неверный список трафика');
 const seenPorts=new Set();for(const p of data.ports){if(!ports.has(p.id)||seenPorts.has(p.id)||p.occupant!==null&&!ships.has(p.occupant)||typeof p.reserved!=='boolean')throw Error('Неверный порт');seenPorts.add(p.id);if(p.occupant!==null){const row=data.ships.find(s=>s.id===p.occupant);if(row.port!==p.id||row.state!=='docked')throw Error('Несогласованная занятость порта');}}
 return ()=>{
  mod.rng.setState(data.rng);for(const k of ['t','nextUndock','nextArrival','targetDocked'])mod.traffic[k]=data[k];mod._log=[...data.log];
  for(const {s,row,att,flight}of prepared){Object.assign(s,pick(row,FIELDS));s.group.position.fromArray(row.position);s.group.quaternion.fromArray(row.quaternion);s.group.visible=row.visible;s.velocity.fromArray(row.velocity);s.port=ports.get(row.port)||null;s.att=att;s.flight=flight;Object.assign(s.anim,row.anim);s.anim.applied={};if(row.puffAcc)s.puffAcc={...row.puffAcc};else delete s.puffAcc;for(const [name,rotation]of Object.entries(row.tracking))s.rig.pivots[name].rotation.fromArray(rotation);mod.updateColliders(s);}
  for(const p of data.ports){const target=ports.get(p.id);target.occupant=ships.get(p.occupant)||null;target.reserved=p.reserved;}mod.traffic.flying=data.flying.map(id=>ships.get(id));
 };
}
