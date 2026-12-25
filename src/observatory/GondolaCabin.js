import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batchStatic } from '../core/StaticBatcher.js';
import { cloneMaterial } from '../core/Materials.js';
import { INTERIOR_LAYER } from '../station/interior/Materials.js';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';
import { sphericalPanels } from './SphericalPressureShell.js';
import { buildObserverChair } from './ObserverChair.js';
import { manufacturedSurface } from '../core/ManufacturedSurfaces.js';
import { cabinLinerPanels } from './CabinLiner.js';
import { GondolaLighting } from './GondolaLighting.js';
const Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
export const GONDOLA_CABIN=Object.freeze({outerRadius:L.sphereRadius,innerRadius:L.sphereRadius-L.shellThickness,
  wallThickness:L.shellThickness,eye:L.seatEye,ocular:L.ocular,rearBore:.92,estimatedDryMassKg:4200});

/** Fictional pressurised sphere carried by the visible magnetic cradle. Real bores, supported
 * instruments and closed equipment proxies share this local frame; glazing remains a solid boundary. */
export class GondolaCabin {
  constructor(ctx,parent,{feedTexture=null,panelTexture=null}={}) {
    this.ctx=ctx;this.group=new THREE.Group();this.group.name='Terminal spherical observatory';parent.add(this.group);this.group.userData.animated=true;
    this.materials=new Set();this.textures=new Set();this.geometries=new Set();this.solids=[];this.pickMeshes=[];this.pickActions=new Map();
    this.lampRows=[];
    this._bolts=new Map();this.chairPivot=new THREE.Vector3(0,-1.04,6.90);this.chairQuaternion=new THREE.Quaternion();this.chairMatrix=new THREE.Matrix4();
    this._chairPosition=new THREE.Vector3();this._one=new THREE.Vector3(1,1,1);this._chairSolids=[];
    this.seatEye=new THREE.Vector3(...L.seatEye);this.boardingPoint=new THREE.Vector3(-1.18,-1.05,-1.3);this.egressEye=this.boardingPoint.clone();
    this.rearEntry=new THREE.Vector3(...L.rearEntry);this.transferBodyBack=new THREE.Vector3(0,-1,0);
    this.entryRoute=[this.boardingPoint.clone(),new THREE.Vector3(-1.18,-.55,-1.3),new THREE.Vector3(0,-.55,-1.6),this.seatEye.clone()];
    this.exitRoute=this.entryRoute.map(p=>p.clone()).reverse();this.seatedBodyProbes=[{name:'head',center:this.seatEye.clone(),radius:.13}];
    this.hatchFraction=1;this.hatchGate={};Object.defineProperty(this.hatchGate,'isOpen',{get:()=>this.hatchFraction>.999});
    const mat=(name,color,metalness,roughness,family,finish={})=>{const m=manufacturedSurface(ctx,'observatory:'+name,{color,metalness,roughness,family,...finish});
      m.userData.interior=true;this.materials.add(m);return m;};
    this.mats={shell:mat('pressure panels',0xb1bfc4,0,.54,'paint'),liner:mat('liner',0xc4ccc8,0,.66,'paint'),
      metal:mat('machined aluminium',0xa8b6bb,1,.34,'metal'),dark:mat('anodised chassis',0x25343b,1,.43,'anodised'),
      polymer:mat('moulded instrument polymer',0x22343e,0,.48,'plastic'),
      cloth:mat('seat textile',0x536b7a,0,.90,'cloth'),edge:mat('stitched binding',0x243b47,0,.96,'cloth'),
      rubber:mat('seals and grip',0x152025,0,.87,'rubber'),foil:mat('thermal blanket',0x7b8585,.92,.53,'foil'),
      harness:mat('restraints',0xb9a96b,0,.88,'webbing'),yellow:mat('handrails',0xe3b953,0,.5,'paint'),red:mat('stop',0xb33b2e,0,.5,'paint')};
    this.mats.exteriorMetal=mat('external aluminium',0xa8b6bb,.95,.34,'metal');
    this.mats.exteriorSeal=mat('external seam seals',0x333c3e,0,.89,'rubber');
    this.mats.closeout=mat('removable closeout coating',0xaeb8b5,0,.69,'paint');this.mats.closeout.vertexColors=true;
    // Low-radiance photoluminescent safety tape; it is mounted trim, not a room light source.
    this.mats.guidance=new THREE.MeshBasicMaterial({name:'observatory:photoluminescent route tape',color:new THREE.Color(.12,.34,.24),toneMapped:false});
    this.materials.add(this.mats.guidance);
    for(const [key,m] of Object.entries(this.mats))
      m.userData.cabinReflection=!['shell','exteriorMetal','exteriorSeal','guidance'].includes(key);
    // Opaque closeouts/equipment reflect the cabin, while the outside pressure skin and frame
    // retain Earth/space reflections. The PMREM is available after Station.load finishes.
    ctx.events?.on?.('ready',()=>{const env=ctx.station.interior?.mats?.env;if(!env)return;
      // Walk the final meshes: batching and instancing can clone the original finish.
      const seen=new Set();this.group.traverse(o=>{for(const m of [].concat(o.material||[])){
        if(!m.userData.cabinReflection||seen.has(m))continue;seen.add(m);m.envMap=env;m.envMapIntensity=.12;m.needsUpdate=true;
      }});if(!ctx.quality?.lite)this.lighting=new GondolaLighting(ctx,this,ctx.station.interior.mats);});
    this._buildShell();this._buildChair();this._buildConsole(feedTexture,panelTexture);this._buildServices();this._buildHatches();this._finishFasteners();
    this.volumes=[{type:'sphere',center:new THREE.Vector3(),r:4.59,minY:L.floorY+.01,minZ:L.tubeJoinZ+.13,quat:new THREE.Quaternion(),qi:new THREE.Quaternion()},
      {type:'cyl',a:new THREE.Vector3(0,-5.3,0),b:new THREE.Vector3(0,-1.6,0),r:.89,gate:this.hatchGate,passage:true}];
    this.assumptions={...GONDOLA_CABIN,embedFraction:L.embedFraction,insideVolumeM3:4*Math.PI*4.64**3/3,
      limits:'Authored spherical pressure vessel and active magnetic bearing; structural, magnetic-field and full thermal qualification remain open.'};
    this.group.userData.assumptions=this.assumptions;
    this.group.traverse(o=>{o.layers.enable(INTERIOR_LAYER);if(o.isMesh){o.geometry.normalizeNormals();this.geometries.add(o.geometry);}});
    this.batching=ctx.observatoryBatching===false?null:batchStatic(this.group,()=>{});this.group.traverse(o=>{if(o.isMesh)this.geometries.add(o.geometry);});
    this.group.userData.functionalDetail={panels:this.panelCount,closeoutPanels:this.linerPanelCount,windowPanels:this.windowCount,fasteners:this.fastenerCount,
      pressureLeaves:2,deckLeaf:1,console:1,largeScreen:1,ocular:1,seat:1,serviceRacks:4};
    this.setHatches(1);this.setChair(0);
  }
  _mesh(parent,geometry,material,name,solid=true) {
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.castShadow=solid;mesh.receiveShadow=solid;mesh.layers.enable(INTERIOR_LAYER);
    mesh.userData.noCollide=!solid||material===this.mats.guidance;parent.add(mesh);this.geometries.add(geometry);return mesh;
  }
  _box(parent,p,size,mat,name='Mounted equipment',{round=0,roundSegments=2,solid=false}={}) {
    const g=round?new RoundedBoxGeometry(...size,roundSegments,round):new THREE.BoxGeometry(...size);
    const mesh=this._mesh(parent,g,mat,name);mesh.position.set(...p);
    if(solid||(parent===this.group&&size[0]>=.08&&size[1]>=.08&&size[2]>=.025))this.solids.push({type:'box',center:new THREE.Vector3(...p),halfSize:new THREE.Vector3(...size).multiplyScalar(.5),quaternion:new THREE.Quaternion(),name});
    return mesh;
  }
  _cylinder(parent,p,r,length,mat,name='Closed cylindrical part',axis='z',radialSegments=32) {
    const m=this._mesh(parent,new THREE.CylinderGeometry(r,r,length,radialSegments,1,false),mat,name);m.position.set(...p);
    if(axis==='z')m.rotation.x=Math.PI/2;else if(axis==='x')m.rotation.z=Math.PI/2;return m;
  }
  _ring(parent,p,r,t,mat,name='Retaining ring') {
    const m=this._mesh(parent,new THREE.TorusGeometry(r,t,8,64),mat,name);m.position.set(...p);return m;
  }
  _rod(parent,a,b,r,mat,name='Structural rod') {
    const start=new THREE.Vector3(...a),delta=new THREE.Vector3(...b).sub(start);
    const m=this._cylinder(parent,start.addScaledVector(delta,.5).toArray(),r,delta.length(),mat,name,'y',r<.025?12:32);
    m.quaternion.setFromUnitVectors(Y,delta.normalize());
    // Thin shell trim is already enclosed by the pressure-vessel boundary, not a cabin obstacle.
    if(parent===this.group&&r>=.024&&!['Window retaining coaming','Spherical pressure frame','External returned panel seam'].includes(name))this.solids.push({type:'cyl',a:new THREE.Vector3(...a),b:new THREE.Vector3(...b),r,name});return m;
  }
  _strap(parent,a,b,width,thickness,mat,name) {
    const start=new THREE.Vector3(...a),delta=new THREE.Vector3(...b).sub(start);
    const m=this._box(parent,start.addScaledVector(delta,.5).toArray(),[width,delta.length(),thickness],mat,name);
    m.quaternion.setFromUnitVectors(Y,delta.normalize());
    return m;
  }
  _bolt(parent,p,normal=Z,scale=1) {
    if(!this._bolts.has(parent))this._bolts.set(parent,[]);
    const q=new THREE.Quaternion().setFromUnitVectors(Y,normal),matrix=new THREE.Matrix4();
    matrix.compose(new THREE.Vector3(...p),q,new THREE.Vector3(scale,scale,scale));this._bolts.get(parent).push(matrix);
  }
  _screen(position,width,height,texture,name,action,yaw=0) {
    const frame=new THREE.Group();frame.name=name;frame.position.set(...position);frame.rotation.y=yaw;this.group.add(frame);
    this._box(frame,[0,0,0],[width+.055,height+.055,.075],this.mats.polymer,`${name} closed backing`,{round:.022});
    // Separate retained bezel and compressed gasket, contained within the original display body.
    for(const side of [-1,1]){
      this._box(frame,[side*(width/2+.012),0,.029],[.023,height+.025,.023],this.mats.metal,'Machined display side bezel',{round:.006});
      this._box(frame,[0,side*(height/2+.012),.029],[width-.002,.023,.023],this.mats.metal,'Machined display end bezel',{round:.006});
      this._box(frame,[side*(width/2+.001),0,.039],[.003,height,.003],this.mats.rubber,'Display edge compression gasket');
      this._box(frame,[0,side*(height/2+.001),.039],[width,.003,.003],this.mats.rubber,'Display edge compression gasket');
    }
    const material=new THREE.MeshBasicMaterial({name:`gondola:${name} pixels`,color:texture?0xffffff:0x183442,map:texture,toneMapped:false});
    material.userData.interior=true;this.materials.add(material);
    const mesh=this._mesh(frame,new THREE.PlaneGeometry(width,height),material,name,false);mesh.position.z=.041;mesh.userData.noBatch=true;
    for(const x of [-width/2-.009,width/2+.009])for(const y of [-height/2-.009,height/2+.009])this._bolt(frame,[x,y,.040]);
    this.pickMeshes.push(mesh);this.pickActions.set(mesh,action);return {mesh,frame};
  }

  _buildShell() {
    const M=this.mats,p=sphericalPanels();this.panelCount=p.panels;this.windowCount=p.windows;
    this.pressureShell=this._mesh(this.group,p.opaque,M.shell,'Returned spherical pressure and MMOD panels');
    const liner=cabinLinerPanels({floorY:L.floorY,frontZ:L.tubeJoinZ});this.linerPanelCount=liner.panels;
    this._mesh(this.group,liner.geometry,M.closeout,'Removable returned cabin closeouts');
    for(const mount of liner.mounts){
      this._rod(this.group,mount.front.toArray(),mount.back.toArray(),.008,M.metal,'Closeout pressure-frame stand-off');
      this._bolt(this.group,mount.front.clone().addScaledVector(mount.normal,-.005).toArray(),mount.normal.clone().negate(),.72);
    }
    const glass=new THREE.MeshPhysicalMaterial({name:'observatory pressure glazing',color:0x93b5c0,metalness:.03,roughness:.08,transparent:true,opacity:.16,depthWrite:false});
    glass.userData.glass=true;glass.userData.interior=true;this.materials.add(glass);
    this._mesh(this.group,p.glass,glass,'Closed laminated observation window panels');
    for(const s of p.seams){
      // Curved pressure-frame ribs sit behind the removable closeouts. Straight chords,
      // especially along the clipped telescope bore, would cut through their inner faces.
      if(s.window)this._rod(this.group,s.a.toArray(),s.b.toArray(),.022,M.metal,'Window retaining coaming');
      else {
        const steps=Math.max(1,Math.ceil(s.a.angleTo(s.b)/.035));
        let previous=s.a.clone().setLength(4.65);
        for(let i=1;i<=steps;i++){
          const next=s.a.clone().lerp(s.b,i/steps).setLength(4.65);
          this._rod(this.group,previous.toArray(),next.toArray(),.0125,M.metal,'Spherical pressure frame');previous=next;
        }
      }
      const steps=Math.max(1,Math.ceil(s.a.angleTo(s.b)/.035));let previous=s.a.clone().setLength(4.80);
      for(let i=1;i<=steps;i++){
        const next=s.a.clone().lerp(s.b,i/steps).setLength(4.80);
        this._rod(this.group,previous.toArray(),next.toArray(),s.window?.024:.015,s.window?M.exteriorMetal:M.exteriorSeal,'External returned panel seam');previous=next;
      }
      if(s.window)this._bolt(this.group,s.a.toArray(),s.a.clone().normalize(),1.2);}
    // A circular deck is supported on radial joists and has a genuine central floor hatch.
    const floorR=Math.sqrt(4.64**2-L.floorY**2)-.04,shape=new THREE.Shape();shape.absarc(0,0,floorR,0,2*Math.PI,false);
    const hole=new THREE.Path();hole.absarc(0,0,.98,0,2*Math.PI,true);shape.holes.push(hole);
    const geo=new THREE.ExtrudeGeometry(shape,{depth:.075,bevelEnabled:false,curveSegments:72});geo.rotateX(Math.PI/2);geo.translate(0,L.floorY,0);
    this._mesh(this.group,geo,M.dark,'Closed load-bearing floor with open transfer hatch');
    // Sector OBBs follow the annular floor; they never fill the access bore.
    for(let i=0;i<64;i++){const a=i*Math.PI/32,r=(floorR+.98)/2,rad=(floorR-.98)/2;
      this.solids.push({type:'box',center:new THREE.Vector3(r*Math.cos(a),L.floorY-.0375,r*Math.sin(a)),halfSize:new THREE.Vector3(rad,.0375,.047*r),quaternion:new THREE.Quaternion().setFromAxisAngle(Y,-a),name:'annular floor panel'});
      if(i%4===0){const end=[(floorR+.025)*Math.cos(a),L.floorY-.10,(floorR+.025)*Math.sin(a)];
        this._rod(this.group,[Math.cos(a),L.floorY-.10,Math.sin(a)],end,.045,M.metal,'Radial floor support');this._bolt(this.group,[end[0],L.floorY+.008,end[2]],Y,1.8);}}
    const collar=this._ring(this.group,[0,L.floorY,0],.99,.047,M.metal,'Floor hatch coaming');collar.rotation.x=Math.PI/2;
    // Complete optical penetration: large tube ends against a sealed bulkhead; only the receiver bore is open.
    const join=this._ring(this.group,[0,0,L.tubeJoinZ],3.60,.075,M.metal,'Telescope pressure penetration flange');
    for(let i=0;i<72;i++){const a=i*Math.PI/36;this._bolt(this.group,[3.60*Math.cos(a),3.60*Math.sin(a),L.tubeJoinZ+.065],Z,2.2);}
    // Window boundaries are part of the sphere containment; the receiver cell is an actual obstacle.
    this.solids.push({type:'cyl',a:new THREE.Vector3(0,0,-4.8),b:new THREE.Vector3(0,0,L.tubeJoinZ+.12),r:3.62,name:'sealed primary mirror receiver cell'});
  }
  _buildChair() {
    const before=new Set(this.group.children),first=this.solids.length;this._shellBoltCount=this._bolts.get(this.group)?.length||0;buildObserverChair.call(this);
    const offset=new THREE.Vector3(0,-1.35,-8.2),assembly=new THREE.Group();assembly.name='Chair deck attachment assembly';assembly.position.copy(offset);
    for(const child of [...this.group.children])if(!before.has(child))assembly.add(child);this.group.add(assembly);
    // Fasteners queued on the old root belong to this translated seat subassembly too.
    if(this._bolts.has(this.group)){const all=this._bolts.get(this.group),n=this._shellBoltCount||0;
      this._bolts.set(assembly,all.splice(n));}
    this.chairPivot.add(offset);
    for(const s of this.solids.slice(first)){s.center?.add(offset);s.a?.add(offset);s.b?.add(offset);}
    for(const item of this._chairSolids)item.center.add(offset);
  }
  _buildConsole(feed,panel) {
    const M=this.mats;
    // Mast and VESA arms live behind the display planes, outside the optical receiver.
    const mast=[1.95,0,-2.50];
    this._rod(this.group,[mast[0],L.floorY,mast[2]],[mast[0],-.40,mast[2]],.055,M.metal,'Console rear structural mast');
    this._box(this.group,[mast[0],L.floorY+.045,mast[2]],[.40,.09,.40],M.metal,'Bolted console foot',{solid:true});
    this.liveScreen=this._screen([1.15,-.50,-2.30],1.45,.816,feed,'Живое изображение · T','live',-.45);
    this.controlScreen=this._screen([1.25,-1.55,-2.25],1.22,.50,panel,'Пульт · Z · зум ±','controls',-.45);
    for(const screen of [this.liveScreen,this.controlScreen]){
      const f=screen.frame,attachment=new THREE.Vector3(0,0,-.085).applyQuaternion(f.quaternion).add(f.position);
      this._box(f,[0,0,-.058],[.24,.22,.04],M.metal,'Rear VESA attachment plate');
      this._rod(this.group,[mast[0],f.position.y,mast[2]],attachment.toArray(),.028,M.metal,'Rear display support arm');
      const port=new THREE.Vector3(0,-.07,-.105).applyQuaternion(f.quaternion).add(f.position);
      this._cylinder(f,[0,-.07,-.087],.025,.055,M.dark,'Rear display power and data backshell');
      this._ring(f,[0,-.07,-.113],.022,.004,M.metal,'Display backshell coupling nut');
      this._rod(this.group,port.toArray(),[mast[0]+.075,port.y,mast[2]],.007,M.rubber,'Retained display power and data harness');
      this.solids.push({type:'box',center:f.position.clone(),halfSize:new THREE.Vector3(screen===this.liveScreen?.753:.64,screen===this.liveScreen?.436:.278,.04),quaternion:f.quaternion.clone(),name:f.name});
    }
    this._buildOpticalReceiver(feed);
    this._rod(this.group,[mast[0]+.075,-.57,mast[2]],[mast[0]+.075,L.floorY+.08,mast[2]],.010,M.rubber,'Console mast cable trunk');
    for(const y of [-.65,-1.1,-1.55,-2.0,-2.45])this._rod(this.group,[mast[0]+.02,y,mast[2]],[mast[0]+.082,y,mast[2]],.014,M.metal,'Console trunk saddle clamp');
    const controlsY=-2.03;
    this._box(this.group,[1.30,controlsY,-2.08],[1.20,.22,.16],M.dark,'Mounted physical control shelf',{round:.025,solid:true});
    this._rod(this.group,[mast[0],controlsY,mast[2]],[1.75,controlsY,-2.17],.035,M.metal,'Control shelf bracket');
    let marking=null;
    if(typeof document!=='undefined'){
      const legends=document.createElement('canvas');legends.width=256;legends.height=64;
      const ink=legends.getContext('2d');ink.fillStyle='#d5dcda';ink.textAlign='center';ink.textBaseline='middle';ink.font='bold 31px sans-serif';
      ['−','+','АФ','■'].forEach((s,i)=>ink.fillText(s,i*64+32,33));
      const atlas=new THREE.CanvasTexture(legends);atlas.colorSpace=THREE.SRGBColorSpace;this.textures.add(atlas);
      marking=new THREE.MeshStandardMaterial({name:'Physical switch legends',map:atlas,transparent:true,roughness:.72,metalness:0,depthWrite:false});
      marking.userData.interior=true;marking.userData.cabinReflection=true;this.materials.add(marking);
    }
    let keyIndex=0;
    // Keep the first switch outside the armrest's sightline from the restrained eye.
    for(const [x,action,color,name] of [[1.03,'zoom-out',M.polymer,'Уменьшить масштаб'],[1.28,'zoom-in',M.polymer,'Увеличить масштаб'],[1.53,'autofocus',M.yellow,'Автофокус'],[1.78,'emergency-stop',M.red,'Стоп']]){
      const key=this._cylinder(this.group,[x,controlsY,-1.97],.065,.06,color,name);key.userData.noBatch=true;this.pickMeshes.push(key);this.pickActions.set(key,action);
      this._ring(this.group,[x,controlsY,-1.995],.073,.008,M.metal,'Captured switch bezel');
      this._ring(this.group,[x,controlsY,-1.946],.057,.004,M.rubber,'Sealed switch boot');
      const cap=this._cylinder(this.group,[x,controlsY,-1.937],.054,.009,color,'Recessed tactile keycap');cap.userData.noBatch=true;this.pickMeshes.push(cap);this.pickActions.set(cap,action);
      if(marking){const label=new THREE.PlaneGeometry(.07,.07),uv=label.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,(uv.getX(i)+keyIndex)/4);
        const plate=this._mesh(this.group,label,marking,'Printed working control legend',false);plate.position.set(x,controlsY,-1.932);}keyIndex++;
    }
    // The old floating switch sat inside the armrest sweep. A deck-fixed station is
    // reachable from the boarding point and stays outside the complete footrest sweep.
    const boardingX=-1.62;
    this._box(this.group,[boardingX,L.floorY+.025,-1.18],[.20,.05,.22],M.metal,'Boarding control deck flange',{round:.012,solid:true});
    this._rod(this.group,[boardingX,L.floorY+.04,-1.18],[boardingX,-1.55,-1.18],.027,M.metal,'Wired boarding control stanchion');
    const boardingHead=new THREE.Group();boardingHead.name='Boarding control aimed at access point';boardingHead.position.set(boardingX,-1.55,-1.18);
    boardingHead.quaternion.setFromUnitVectors(Z,this.boardingPoint.clone().sub(boardingHead.position).normalize());this.group.add(boardingHead);
    this._box(boardingHead,[0,0,0],[.12,.15,.09],M.dark,'Closed boarding control housing',{round:.015});
    this.solids.push({type:'box',center:boardingHead.position.clone(),halfSize:new THREE.Vector3(.06,.075,.045),quaternion:boardingHead.quaternion.clone(),name:'Closed boarding control housing'});
    this._ring(boardingHead,[0,0,.05],.040,.005,M.metal,'Boarding switch retaining bezel');
    for(const x of [boardingX-.07,boardingX+.07])for(const z of [-1.25,-1.11])this._bolt(this.group,[x,L.floorY+.055,z],Y,.8);
    const seat=this._cylinder(boardingHead,[0,0,.055],.034,.018,M.yellow,'Сесть / встать · E');seat.userData.noBatch=true;this.pickMeshes.push(seat);this.pickActions.set(seat,'seat');
  }
  _buildOpticalReceiver(feed) {
    const M=this.mats,top=new THREE.Vector3(0,.30,-2.65),bottom=new THREE.Vector3(0,-1.05,-2.65);
    const sleeve=(a,b,ri,ro,name)=>{
      const av=new THREE.Vector3(...a),delta=new THREE.Vector3(...b).sub(av),length=delta.length();
      const profile=[[ri,-length/2],[ro,-length/2],[ro,length/2],[ri,length/2],[ri,-length/2]].map(p=>new THREE.Vector2(...p));
      const mesh=this._mesh(this.group,new THREE.LatheGeometry(profile,32),M.dark,name);mesh.position.copy(av).addScaledVector(delta,.5);mesh.quaternion.setFromUnitVectors(Y,delta.normalize());
      this.solids.push({type:'cyl',a:av,b:new THREE.Vector3(...b),r:ro,name});return mesh;
    };
    const mirror=new THREE.MeshStandardMaterial({name:'receiver fold mirrors',color:0xc6d7df,metalness:1,roughness:.05});mirror.userData.interior=true;this.materials.add(mirror);
    const elbow=(center,ports,name)=>{
      const g=new THREE.Group();g.name=name;g.position.copy(center);this.group.add(g);
      for(const [label,n] of [['x+',[1,0,0]],['x-',[-1,0,0]],['y+',[0,1,0]],['y-',[0,-1,0]],['z+',[0,0,1]],['z-',[0,0,-1]]]){
        const shape=new THREE.Shape();shape.moveTo(-.15,-.15);shape.lineTo(.15,-.15);shape.lineTo(.15,.15);shape.lineTo(-.15,.15);shape.closePath();
        if(ports.includes(label)){const hole=new THREE.Path();hole.absarc(0,0,.075,0,Math.PI*2,true);shape.holes.push(hole);}
        const panel=this._mesh(g,new THREE.ExtrudeGeometry(shape,{depth:.018,bevelEnabled:false,curveSegments:24}),M.dark,'Returned optical elbow wall');
        const normal=new THREE.Vector3(...n);panel.position.copy(normal).multiplyScalar(.132);panel.quaternion.setFromUnitVectors(Z,normal);
      }
      const m=this._box(g,[0,0,0],[.20,.008,.20],mirror,'45 degree optical fold');m.quaternion.setFromUnitVectors(Y,new THREE.Vector3(0,1,1).normalize());
      for(const x of [-.115,.115])for(const y of [-.115,.115])this._bolt(g,[x,y,.154],Z,1.2);
      this.solids.push({type:'box',center:center.clone(),halfSize:new THREE.Vector3(.15,.15,.15),quaternion:new THREE.Quaternion(),name});
    };
    elbow(top,['z-','y-'],'Upper sealed fold housing');elbow(bottom,['y+','z+'],'Lower sealed fold housing');
    sleeve([0,.30,-2.965],[0,.30,-2.935],.075,.265,'Pressure viewport retaining flange');
    const viewport=new THREE.MeshPhysicalMaterial({name:'sealed receiver viewport',color:0xc9e3ea,transparent:true,opacity:.12,roughness:.04,depthWrite:false});viewport.userData.interior=true;this.materials.add(viewport);
    this._cylinder(this.group,[0,.30,-2.95],.075,.008,viewport,'Pressure-sealing optical viewport');
    sleeve([0,.30,-2.965],[0,.30,-2.80],.075,.105,'Vacuum feedthrough receiver tube');
    sleeve([0,.15,-2.65],[0,-.90,-2.65],.075,.105,'Hollow vertical optical relay');
    sleeve([0,-1.05,-2.50],L.ocular,.083,.11,'Focusable hollow ocular barrel');
    for(const z of [-2.48,-2.40,-2.32])this._ring(this.group,[0,-1.05,z],.112,.008,M.metal,'Ocular retaining collar');
    this._ring(this.group,L.ocular,.10,.014,M.rubber,'Soft ocular eyeguard');
    const lensMaterial=new THREE.MeshBasicMaterial({map:feed,color:0xffffff,toneMapped:false});lensMaterial.userData.interior=true;this.materials.add(lensMaterial);
    this.ocularLens=this._mesh(this.group,new THREE.CircleGeometry(.083,48),lensMaterial,'Окуляр · T',false);this.ocularLens.position.set(...L.ocular);this.ocularLens.userData.noBatch=true;
    this.pickMeshes.push(this.ocularLens);this.pickActions.set(this.ocularLens,'ocular');
    // Shared diagnostic centreline: two real right-angle folds, continuous from the rear port.
    this.receiverPath=[[0,.30,-2.965],top.toArray(),bottom.toArray(),L.ocular].map(p=>new THREE.Vector3(...p));
    this.receiverMirrors=[top,bottom];
  }
  _buildServices() {
    const M=this.mats;
    for(const side of [-1,1]){
      this._rod(this.group,[side*2.8,-1.2,-.3],[side*2.8,-1.2,1.9],.027,M.yellow,'Cabin transfer handrail');
      for(const z of [-.3,1.9])this._rod(this.group,[side*2.8,-1.2,z],[side*2.8,L.floorY,z],.035,M.metal,'Handrail deck stanchion');
      for(const z of [.6,2.0]){
        const x=side*2.45;this._box(this.group,[x,-1.85,z],[.60,1.4,.90],M.liner,'Closed replaceable life-support cabinet',{round:.045,solid:true});
        this._box(this.group,[x,L.floorY+.05,z],[.72,.10,1.02],M.metal,'Cabinet captured deck rail',{solid:true});
        for(const dx of [-.22,.22]){this._rod(this.group,[x+dx,-2.4,z+.47],[x+dx,-1.35,z+.47],.013,M.dark,'Service door pull');
          for(const y of [-2.42,-1.26])this._bolt(this.group,[x+dx,y,z+.458],Z,1.5);}
        for(let i=0;i<12;i++)this._box(this.group,[x-.23+i*.042,-1.51,z+.46],[.012,.22,.012],M.dark,'Ventilation inlet slat');
      }
    }
    for(const x of [-1.4,1.4]){
      this._box(this.group,[x,2.65,1.0],[.75,.16,1.15],M.dark,'Supported ceiling luminaire');
      // A diffuser emits its own calibrated display radiance; it must not reflect its own
      // point-source approximation at centimetre range and flood the entry with bloom.
      const glow=new THREE.MeshBasicMaterial({color:new THREE.Color(0xd9ece9).multiplyScalar(.08)});glow.userData.interior=true;this.materials.add(glow);
      const diffuser=this._box(this.group,[x,2.56,1.0],[.65,.025,1.02],glow,'Ceiling diffuser');
      diffuser.userData.noBatch=true;
      this._rod(this.group,[x,2.73,1],[x,Math.sqrt(4.64**2-x*x-1),1],.035,M.metal,'Luminaire pressure-frame mounting');
      // Calibrated at the existing window exposure: 80 cd washed out the pale pressure panels.
      // These installed fixtures own the cabin lighting; the zone adds no duplicate point lights.
      const light=new THREE.PointLight(0x9db5bc,3.5,10,2);light.name='Observatory ceiling light';light.position.set(x,2.35,1);light.layers.enable(INTERIOR_LAYER);this.group.add(light);
      this.lampRows.push({light,material:glow,fullColor:glow.color.clone()});
    }
    const floorR=Math.sqrt(4.64**2-L.floorY**2)-.085;
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24,b=a+Math.PI/24-.012;
      this._rod(this.group,[floorR*Math.cos(a),L.floorY+.007,floorR*Math.sin(a)],
        [floorR*Math.cos(b),L.floorY+.007,floorR*Math.sin(b)],.009,M.guidance,'Bonded deck boundary luminous tape');
    }
    const entry=this._ring(this.group,[0,L.floorY+.054,0],1.025,.009,M.guidance,'Floor entrance luminous tape');entry.rotation.x=Math.PI/2;
    for(const x of [-.45,.45])this._box(this.group,[x,L.floorY+.0015,-.95],[.026,.003,.32],M.guidance,'Hatch-to-chair deck route tape');
    // Supported power/data trunks terminate at the receiver, console and service cabinets.
    for(const side of [-1,1])for(let i=0;i<3;i++)this._rod(this.group,[side*(2.82+i*.035),L.floorY+.10,-1.8],[side*(2.82+i*.035),L.floorY+.10,2.25],.012,M.dark,'Captured floor service line');
  }
  _buildHatches() {
    const M=this.mats;this.hatchLeaves=[];this.hatchSolids=[];
    const profile=[[.93,-4.705],[1.03,-4.705],[1.03,L.floorY],[.93,L.floorY],[.93,-4.705]].map(v=>new THREE.Vector2(...v));
    this._mesh(this.group,new THREE.LatheGeometry(profile,64),M.liner,'Closed floor transfer shaft');
    for(const y of [L.floorY,-4.705]){
      const leaf=new THREE.Group();leaf.name=y< -4?'Cabin lower isolation leaf':'Floor access leaf';leaf.position.y=y;leaf.userData.animated=true;this.group.add(leaf);
      this._cylinder(leaf,[0,0,0],.935,.08,M.liner,'Pressure hatch leaf','y');
      const seal=this._ring(leaf,[0,.044,0],.86,.016,M.rubber,'Continuous hatch seal');seal.rotation.x=Math.PI/2;
      for(const side of [-1,1]){const wheel=this._ring(leaf,[0,side*.11,0],.25,.018,M.yellow,'Two-sided hatch handwheel');wheel.rotation.x=Math.PI/2;
        this._cylinder(leaf,[0,side*.07,0],.042,.12,M.metal,'Handwheel spindle','y');
        for(let i=0;i<6;i++){const a=i*Math.PI/3;this._rod(leaf,[0,side*.11,0],[.25*Math.cos(a),side*.11,.25*Math.sin(a)],.012,M.metal,'Handwheel spoke');}}
      const solid={type:'cyl',a:new THREE.Vector3(),b:new THREE.Vector3(),r:.935,name:'floor transfer hatch',dynamic:true};this.solids.push(solid);this.hatchLeaves.push(leaf);this.hatchSolids.push(solid);
      if(y< -4){const hinge=new THREE.Group();hinge.name='Cabin lower isolation hinge';hinge.position.set(.94,y,0);hinge.userData.animated=true;this.group.add(hinge);hinge.add(leaf);leaf.position.set(-.94,0,0);this.bottomHinge=hinge;this._bottomMatrix=new THREE.Matrix4();}
      if(y> -4)for(const x of [-1.02,1.02])this._rod(this.group,[x,y,0],[x,y,2.1],.032,M.metal,'Captured hatch slide rail');
    }
    const key=this._box(this.group,[-1.2,-1.9,.55],[.10,.23,.22],M.yellow,'Закрыть / открыть переход · H');key.userData.noBatch=true;this.pickMeshes.push(key);this.pickActions.set(key,'hatches');
    this._rod(this.group,[-1.2,-1.9,.55],[-1.2,L.floorY,.55],.035,M.metal,'Hatch command pedestal');
    for(const x of [-.75,.75])for(let i=0;i<5;i++)this._rod(this.group,[x,-4.6+i*.35,-.25],[x,-4.6+i*.35,.25],.025,M.yellow,'Transfer shaft handhold');
  }
  setHatches(open) {
    this.hatchFraction=THREE.MathUtils.clamp(Number(open)||0,0,1);
    const top=this.hatchLeaves[0],ts=this.hatchSolids[0];top.position.z=2.02*this.hatchFraction;
    ts.a.set(0,L.floorY-.04,top.position.z);ts.b.set(0,L.floorY+.04,top.position.z);
    this.bottomHinge.rotation.z=-Math.PI/2*this.hatchFraction;this.bottomHinge.updateMatrix();
    const bs=this.hatchSolids[1];bs.a.set(-.94,-.04,0).applyMatrix4(this.bottomHinge.matrix);bs.b.set(-.94,.04,0).applyMatrix4(this.bottomHinge.matrix);

  }
  _finishFasteners() {
    const geometry=new THREE.CylinderGeometry(.010,.010,.012,6,1,false);this.geometries.add(geometry);
    const material=cloneMaterial(this.mats.metal);material.name='gondola:instanced fastener metal';this.materials.add(material);this.fastenerCount=0;
    for(const [parent,transforms]of this._bolts){
      const mesh=new THREE.InstancedMesh(geometry,material,transforms.length);mesh.name='Captive hex-head structural fasteners';mesh.userData.noBatch=true;mesh.layers.enable(INTERIOR_LAYER);mesh.castShadow=false;mesh.receiveShadow=true;
      transforms.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.instanceMatrix.needsUpdate=true;parent.add(mesh);this.fastenerCount+=transforms.length;
    }
    this._bolts.clear();
  }
  /** Retain the two existing emitters and their independent basic diffuser materials. */
  setLightOutput(fraction){
    const f=Math.max(0,Math.min(1,fraction));
    for(const row of this.lampRows){row.light.intensity=3.5*f;row.material.color.copy(row.fullColor).multiplyScalar(f);}
  }
  /** Actual independent chair angle, also used by the body and analytic collision proxies. */
  setChair(angle) {
    this.chairQuaternion.setFromAxisAngle(Y,angle);this.chairRoot.quaternion.copy(this.chairQuaternion);
    this._chairPosition.copy(this.chairPivot).applyQuaternion(this.chairQuaternion).negate().add(this.chairPivot);
    this.chairMatrix.compose(this._chairPosition,this.chairQuaternion,this._one);
    for(const item of this._chairSolids){item.solid.center.copy(item.center).applyMatrix4(this.chairMatrix);item.solid.quaternion.copy(this.chairQuaternion).multiply(item.quaternion);}
    this.lighting?.update();
  }
  chairEye(out) {return out.copy(this.seatEye).applyMatrix4(this.chairMatrix);}
  getPickAction(mesh) {return this.pickActions.get(mesh)||null;}
  dispose() {
    this.group.removeFromParent();for(const g of this.geometries)g.dispose();for(const m of this.materials)m.dispose();for(const t of this.textures)t.dispose();
    this.pickMeshes.length=0;this.pickActions.clear();this.solids.length=0;
  }
}
