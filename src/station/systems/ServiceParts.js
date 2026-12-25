import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';
import {ServiceWaterRack} from './ServiceWaterRack.js';
import {fittedBayBackplateOutline} from './FittedBayBackplate.js';
import {closedVesselEnvelope} from './ClosedVesselEnvelope.js';
import {fanMountingBoreRadius,buildFanBackplatePortSupports} from './FanBackplatePorts.js';

export const SERVICE_COLLAR=Object.freeze({centreZ:-.368,lengthM:.036,innerAllowanceM:.003,outerAllowanceM:.012});

/** Metre-authored service hardware. Geometry is ledgered before static batching. */
export class ServiceParts {
 constructor(ctx,{name='VECTOR'}={}){
  this.ctx=ctx;this.name=name;this.root=new T.Group();this.root.name=`${name} engineered interior`;this.geometries=new Set();this.materials=new Set();this.textures=new Set();this.inventory=[];
  const mat=(finish,color,metalness,roughness,family='paint')=>{const m=manufacturedSurface(ctx,`${name} ${finish}`,{color,metalness,roughness,family});this.materials.add(m);return m;};
  this.mats={paint:mat('ivory coating',0xbcc4be,.02,.71),metal:mat('satin load frame',0x8b9699,.8,.38,'metal'),steel:mat('fluid fittings',0x9aa9ad,.92,.3,'metal'),
   dark:mat('anodized hardware',0x25343a,1,.51,'anodised'),rubber:mat('isolators and hose',0x182025,0,.87,'rubber'),cloth:mat('restrained equipment padding',0x999b8b,0,.91,'cloth'),
   blue:mat('cold liquid line identification',0x3e677a,.05,.68),warm:mat('return liquid line identification',0x916441,.05,.68),yellow:mat('manual controls',0xc2a351,.05,.66)};
 }
 assembly(id,title,system,matrix,{mounting='Bay structural rails',serviceAccess='Central aisle; local isolation before service',role='Mounted equipment'}={}){
  const g=new T.Group();g.name=title;matrix?.decompose(g.position,g.quaternion,g.scale);this.root.add(g);
  g.userData.assembly={id,function:title,connectedSystem:system,mounting,serviceAccess,interactionOrPassiveRole:role};return g;
 }
 mesh(parent,geometry,material,name){
  const m=new T.Mesh(geometry,material);m.name=name;parent.add(m);m.castShadow=false;m.receiveShadow=false;this.geometries.add(geometry);
  let group=parent;while(group&&!group.userData.assembly)group=group.parent;
  const owner=group?.userData.assembly;
  if(owner){const rec={...owner,id:`${owner.id}.${String(this.inventory.length+1).padStart(4,'0')}`,function:name,location:owner.id,
    powerAndData:/readout|telemetry|sensor|controller|motor|impeller|monitor/i.test(name)?'120 V allocated service bus; actual system state':/pipe|tube|hose|manifold|valve|vessel|separator|condenser/i.test(name)?`Passive fluid/air hardware in ${owner.connectedSystem} circuit`:'Passive; no electrical/data connection',materialAndScale:{material:material.name,units:'metres',finish:material.userData.manufacturedFinish||null},
    verificationEvidence:[]};this.inventory.push(rec);m.userData.detailId=rec.id;}
  return m;
 }
 box(parent,p,size,mat,name,r=0){const m=this.mesh(parent,r?new RoundedBoxGeometry(...size,2,r):new T.BoxGeometry(...size),mat,name);m.position.set(...p);return m;}
 cylinder(parent,p,r,length,mat,name,axis='y'){const m=this.mesh(parent,new T.CylinderGeometry(r,r,length,32),mat,name);m.position.set(...p);if(axis==='z')m.rotation.x=Math.PI/2;else if(axis==='x')m.rotation.z=Math.PI/2;return m;}
 band(parent,p,inner,outer,length,mat,name){const m=ServiceWaterRack.prototype.band.call(this,parent,p,inner,outer,length,mat,name);m.geometry.normalizeNormals();return m;}
 pipe(parent,points,r,mat,name,options){return ServiceWaterRack.prototype.pipe.call(this,parent,points,r,mat,name,options);}
 vessel(parent,p,r,length,mat,name){
  const m=this.mesh(parent,closedVesselEnvelope(r,length),mat,name);m.position.set(...p);return m;
 }
 label(parent,p,size,text,{live=false,display=false}={}){
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=Math.max(256,Math.min(1536,Math.ceil(size[0]*1600/32)*32));c.height=Math.max(64,Math.round(c.width*size[1]/size[0]));const ctx=c.getContext('2d');
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;this.textures.add(tex);
  // Authored dim monochrome LCD response, not a calibrated luminance or an extra room light.
  // Live printed package labels must remain reflective and independent of the appliance bus.
  const mat=new T.MeshStandardMaterial({name:`${this.name} ${display?'powered readout':live?'live printed label':'functional marking'}`,map:tex,roughness:display?.55:.85,metalness:0,transparent:!live,
   emissiveMap:display?tex:null,emissive:display?0xffffff:0,emissiveIntensity:0});this.materials.add(mat);
  const m=this.mesh(parent,new T.PlaneGeometry(...size),mat,text||(display?'Live service readout':'Live printed label'));m.position.set(...p);m.userData.noCollide=true;m.userData.noBatch=live;m.userData.staticMarking=!live;
  let lastKey='';
  const draw=(lines,powered=true)=>{
   // Do not upload invisible changing telemetry while a non-retentive display has no power.
   const key=display&&!powered?'off':String(powered)+lines.join('|');if(lastKey===key)return;lastKey=key;
   // Lite can replace the source material; update the actual live mesh as well.
   if(display)m.material.emissiveIntensity=mat.emissiveIntensity=powered?.18:0;
   ctx.fillStyle=display?(powered?'#101715':'#060908'):(powered?'#ccd2c6':'#172125');ctx.fillRect(0,0,c.width,c.height);
   if(!display||powered){
    ctx.fillStyle=display?'#b7cfad':'#173039';ctx.textAlign='left';const step=c.height/(lines.length+.4),font=Math.min(step*.65,(c.width-64)/Math.max(1,...lines.map(l=>l.length*.58)));ctx.font=`${font}px sans-serif`;
    for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],32,step*(i+.8),c.width-64);
   }
   tex.needsUpdate=true;
  };
  draw((text||'').split('\n'));return {canvas:c,texture:tex,mesh:m,draw};
 }
 /** Atlas/batch helpers create replacement resources; keep actual render resources owned and lit. */
 adopt(root){root.traverse(mesh=>{if(!mesh.isMesh)return;this.geometries.add(mesh.geometry);for(const mat of [].concat(mesh.material)){this.materials.add(mat);if(mat.map?.isCanvasTexture)this.textures.add(mat.map);}});}
 railFrame(g,width=1,{fitMountingPanel=false}={}){
  const M=this.mats;
  if(fitMountingPanel)g.userData.fitMountingPanel=true;
  g.userData.backplate=this.box(g,[0,0,-.37],[width-.04,1.62,.024],M.paint,'Returned mounting backplate with sealed utility penetrations');g.userData.feedthroughs=[];
  for(const x of [-width/2+.025,width/2-.025])this.box(g,[x,0,-.14],[.05,1.62,.44],M.metal,'Returned load frame upright');
  for(const y of [-.79,.79])this.box(g,[0,y,-.14],[width-.1,.04,.44],M.metal,'Closed cross-frame section');
  for(const x of [-width/2+.05,width/2-.05])for(const y of [-.76,.76]){
   this.box(g,[x,y,-.405],[.08,.07,.05],M.dark,'Frame attachment shoe');this.cylinder(g,[x,y,-.371],.009,.014,M.steel,'Captive rail fastener','z');
  }
 }
 sealBackplatePorts(g){
  const plate=g.userData.backplate,ports=g.userData.feedthroughs;if(!plate||!ports?.length&&!g.userData.fitMountingPanel)return;
  const fitted=g.userData.fitMountingPanel,s=fitted?new T.Shape(fittedBayBackplateOutline(g,ports.map(p=>({...p,r:fanMountingBoreRadius(p)}))).map(p=>new T.Vector2(...p))):new T.Shape();if(!fitted){s.moveTo(-.48,-.81);s.lineTo(.48,-.81);s.lineTo(.48,.81);s.lineTo(-.48,.81);}s.closePath();
  for(const p of ports){const {x,y,r,noDefaultCollar}=p,hole=new T.Path();hole.absarc(x,y,fitted?fanMountingBoreRadius(p):r,0,Math.PI*2,true);s.holes.push(hole);
   if(noDefaultCollar!==true){if(fitted){const prefix=g.userData.bay?.id==='coolant-accumulator'?'Coolant accumulator':g.userData.bay?.id==='hydrogen-storage'?'Hydrogen storage':g.userData.bay?.id==='oxygen-storage'?'Oxygen storage':g.userData.bay?.id==='condenser'?'Condenser':g.userData.bay?.id==='gas-distribution'?'Gas regulator':null;buildFanBackplatePortSupports(this,g,p,prefix?{prefix,seatName:prefix==='Coolant accumulator'?'Coolant union seating shim':`${prefix} union seating shim`}:undefined);}else{const ring=this.band(g,[x,y,SERVICE_COLLAR.centreZ],r-SERVICE_COLLAR.innerAllowanceM,r+SERVICE_COLLAR.outerAllowanceM,SERVICE_COLLAR.lengthM,this.mats.dark,'Sealed collar around actual backplane penetration');ring.rotation.x=Math.PI/2;}}
  }
  const geo=new T.ExtrudeGeometry(s,{depth:.024,bevelEnabled:false,curveSegments:16});geo.translate(0,0,-.012);this.geometries.add(geo);plate.geometry=geo;
 }
 dispose(){for(const g of this.geometries)g.dispose();for(const m of this.materials)m.dispose();for(const t of this.textures)t.dispose();this.root.removeFromParent();}
}
