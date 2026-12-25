import * as T from 'three';
import {admissiblePipeGeometry} from './AdmissiblePipeGeometry.js';
import {portedPlate} from './PortedPlate.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {batchStatic} from '../../core/StaticBatcher.js';
import {cloneMaterial} from '../../core/Materials.js';
import {manufacturedSurface} from '../../core/ManufacturedSurfaces.js';

const Y=new T.Vector3(0,1,0);
/** Reference assembly for the next service-module milestone. Rack-local metres; front is +Z.
 * A closed electrical enclosure, replaceable pressure cartridges and a captured maintenance tray.
 * Every interactive target binds a WaterProcessor command; no decorative switches are generated.
 * Optional adjacent finite-volume store bay is installed with the same assembly in VECTOR. */
export class ServiceWaterRack {
  constructor(ctx,model,{withStores=false,batch=true}={}) {
    this.model=model;this.group=new T.Group();this.group.name='WR-01 water recovery assembly';
    this.geometries=new Set();this.materials=new Set();this.textures=new Set();this._labelAt=-Infinity;this.targets=new Map();this.pickMeshes=[];this._bolts=[];
    this.ledger=[];this.inventory=[];
    const material=(name,color,metalness,roughness,family)=>{
      const m=manufacturedSurface(ctx,`WR-01 ${name}`,{color,metalness,roughness,family});
      m.userData.interior=true;this.materials.add(m);return m;
    };
    this.mats={frame:material('brushed frame',0x84939a,.85,.34,'metal'),paint:material('coated enclosure',0xb4bdba,.05,.68,'paint'),
      steel:material('stainless pressure hardware',0x9facb1,.92,.25,'metal'),dark:material('connector and isolator',0x1c2c33,1,.47,'anodised'),
      rubber:material('seal and vibration mount',0x142023,0,.86,'rubber'),yellow:material('manual isolation handle',0xc8a94b,.1,.55,'paint')};
    const M=this.mats;
    // Closed sections, supported on four rail shoes. No panel is a single-sided plane.
    for(const x of [-.475,.475]){
      this.box(this.group,[x,0,-.17],[.045,1.62,.43],M.frame,'Formed side frame');
      for(const y of [-.77,.77]){this.box(this.group,[x,y,-.405],[.085,.08,.09],M.dark,'Rack rail attachment shoe');this.bolt([x,y,-.351]);}
    }
    for(const y of [-.785,.785])this.box(this.group,[0,y,-.17],[.91,.05,.43],M.frame,'Cross-frame closed section');
    // Two real rear-panel passages keep the product loop behind the tray, below the enclosure.
    const rear=this.mesh(this.group,portedPlate(.91,1.52,.018,[{x:.19,y:.21,r:.0145},{x:.28,y:.30,r:.017}],{radius:0}),M.paint,'Bolted rear mounting panel');rear.position.set(0,0,-.39);
    this.box(this.group,[0,.535,-.15],[.90,.43,.42],M.paint,'Closed power and control enclosure',.025);
    this.box(this.group,[0,.535,.067],[.85,.38,.014],M.dark,'Removable instrument face');
    for(const x of [-.40,.40])for(const y of [.37,.70])this.bolt([x,y,.08]);
    this.ledger.push({part:'power enclosure',function:'motor/heater isolation and live indications',attachment:'upper frame and rear panel'});
    this.levers=new Map();
    for(const [action,x] of [['power',-.32],['feed',-.105],['pump',.105],['heater',.32]]){
      const base=this.cylinder(this.group,[x,.55,.095],.043,.04,M.dark,'Sealed control shaft','z');
      const pivot=new T.Group();pivot.name=`${action} actual control`;pivot.userData.animated=true;pivot.position.set(x,.55,.12);this.group.add(pivot);
      const lever=this.box(pivot,[0,.025,.018],[.035,.075,.028],action==='feed'?M.yellow:M.frame,`${action} operating lever`,.008);
      this.target(lever,action);this.levers.set(action,pivot);this.ledger.push({part:action,function:action,attachment:'sealed shaft on control enclosure'});
    }
    const bleed=this.cylinder(this.group,[-.34,.31,.035],.032,.08,M.yellow,'Manual bleed and drain valve','z');this.target(bleed,'drain');
    this.pipe(this.group,[[-.34,.31,-.005],[-.41,.31,-.005],[-.41,-.69,-.005],[.34,-.69,-.005]],.012,M.steel,'Captured drain manifold');
    for(const x of [-.32,.32])this.box(this.group,[x,-.25,-.34],[.036,.88,.055],M.frame,'Captured maintenance guide');
    this.tray=new T.Group();this.tray.name='Isolated captured filter tray';this.tray.userData.animated=true;this.group.add(this.tray);
    for(const x of [-.31,.31])this.box(this.tray,[x,-.21,-.295],[.035,.86,.028],M.frame,'Cartridge open-frame upright');
    for(const y of [-.45,.08])this.box(this.tray,[0,y,-.295],[.65,.035,.028],M.frame,'Cartridge clamp cross-member');
    this.box(this.tray,[0,-.645,-.15],[.69,.025,.31],M.frame,'Tray lower return flange');
    this.box(this.tray,[0,.26,-.15],[.69,.025,.31],M.frame,'Tray upper return flange');
    for(const x of [-.19,.19]){
      const profile=[[0,-.33],[.065,-.33],[.095,-.30],[.105,-.26],[.105,.25],[.095,.29],[.065,.32],[0,.32]].map(p=>new T.Vector2(...p));
      const body=this.mesh(this.tray,new T.LatheGeometry(profile,40),M.steel,'Replaceable domed pressure cartridge');body.position.set(x,-.18,-.12);this.target(body,'filter');
      for(const y of [-.45,.08]){
        this.band(this.tray,[x,y,-.12],.110,.118,.022,M.dark,'Cartridge split clamp');
        this.box(this.tray,[x,y,-.267],[.065,.035,.058],M.frame,'Clamp saddle bolted to tray');
        this.band(this.tray,[x,y,-.12],.105,.110,.024,M.rubber,'Clamp isolation band');
      }
      this.cylinder(this.tray,[x,.165,-.12],.025,.05,M.steel,'Self-sealing cartridge coupling');
      const socketProfile=[[.026,-.04],[.034,-.04],[.034,.04],[.026,.04],[.026,-.04]].map(p=>new T.Vector2(...p));
      const socket=this.mesh(this.group,new T.LatheGeometry(socketProfile,32),M.dark,'Hollow fixed blind-mate socket');socket.position.set(x,.21,-.33);socket.rotation.x=Math.PI/2;
      this.cylinder(this.tray,[x,.21,-.27],.025,.06,M.steel,'Axially withdrawn sealed male coupling','z');
      this.pipe(this.tray,[[x,.19,-.12],[x,.21,-.16],[x,.21,-.24]],.014,M.steel,'Cartridge outlet to blind-mate port');
      this.cylinder(this.tray,[x,-.535,-.12],.025,.05,M.steel,'Cartridge inlet neck');
      const inlet=this.mesh(this.group,new T.LatheGeometry(socketProfile,32),M.dark,'Hollow fixed inlet socket');inlet.position.set(x,-.585,-.33);inlet.rotation.x=Math.PI/2;
      this.cylinder(this.tray,[x,-.585,-.27],.025,.06,M.steel,'Axially withdrawn inlet coupling','z');
      this.pipe(this.tray,[[x,-.56,-.12],[x,-.585,-.16],[x,-.585,-.24]],.014,M.steel,'Cartridge inlet to blind-mate port');
      for(const y of [.21,-.585]){const sx=Math.sign(x);this.box(this.group,[sx*.355,y,-.33],[.23,.02,.025],M.frame,'Manifold socket support to side frame');}
    }
    const handle=this.pipe(this.tray,[[-.15,-.56,.005],[-.15,-.56,.07],[.15,-.56,.07],[.15,-.56,.005]],.012,M.yellow,'Captured tray pull handle',{precise:true});this.target(handle,'drawer');
    for(const x of [-.15,.15])this.box(this.tray,[x,-.60,.005],[.03,.10,.03],M.frame,'Pull-handle mounting strut to lower tray flange');
    this.ledger.push({part:'filter cartridges',function:'finite processing capacity, finite replacement stock',attachment:'split clamps, captured tray, rail guides'},
      {part:'tray handle',function:'drawer; opens only after power/feed isolation, bleed and drain',attachment:'two bolted feet on tray'});
    // Pump/heater below the removable tray; sealed feed/return paths terminate at real sockets.
    this.cylinder(this.group,[-.20,-.735,-.10],.075,.23,M.dark,'Closed circulation pump housing','x');
    this.cylinder(this.group,[.21,-.735,-.10],.062,.25,M.steel,'Closed treatment heater housing','x');
    for(const x of [-.28,-.12,.13,.29])this.box(this.group,[x,-.785,-.10],[.035,.05,.16],M.rubber,'Mounted equipment vibration foot');
    this.pipe(this.group,[[-.19,.21,-.37],[-.08,.24,-.35],[.08,-.55,-.35],[.19,-.585,-.37]],.014,M.steel,'Series connection from first bed outlet to second bed inlet');
    // Outer-route clearance only: socket/reducer/end phase and pressure-wall joints remain unqualified.
    this.pipe(this.group,[[.19,.21,-.37],[.19,.21,-.435],[.28,.30,-.435],[.28,.30,-.15],[.35,.30,-.15]],.014,M.steel,'Product line to quality-diversion unit',{precise:true});
    this.pipe(this.group,[[-.36,-.73,-.10],[-.40,-.67,-.20],[-.36,-.60,-.35],[-.19,-.585,-.37]],.012,M.steel,'Feed tube with supported elbows');
    for(const y of [-.65])this.box(this.group,[-.40,y,-.20],[.045,.03,.20],M.frame,'Feed tube standoff clamp');
    if(withStores)this._buildStores();
    this._buildFaceLabels();this._buildServiceLabels();this._finishBolts();this.captureInventory();this.batching=batch?batchStatic(this.group,()=>{}):null;
    this.group.traverse(o=>{if(o.isMesh){this.geometries.add(o.geometry);o.geometry.normalizeNormals();}});
    this.update();
  }
  _buildStores(){
    const M=this.mats,x=1.05;
    this.stores=new T.Group();this.stores.name='WR-01 finite feed product and reject reservoirs';this.group.add(this.stores);
    for(const dx of [-.475,.475])this.box(this.stores,[x+dx,0,-.17],[.045,1.62,.43],M.frame,'Store frame returned side');
    for(const y of [-.785,.785])this.box(this.stores,[x,y,-.17],[.91,.05,.43],M.frame,'Store frame cross-member');
    this.box(this.stores,[x,0,-.39],[.91,1.52,.018],M.paint,'Closed store back panel');
    for(const dx of [-.475,.475])for(const y of [-.77,.77])this.box(this.stores,[x+dx,y,-.405],[.085,.08,.09],M.dark,'Store rail attachment shoe');
    this.tanks=[];
    // Gross envelopes exceed the usable model capacities; these are diaphragm reservoirs in zero-g.
    for(const [id,dx,r,len,capacity] of [['feed',-.32,.13,.40,24],['product',0,.145,.50,40],['reject',.31,.10,.40,12]]){
      const profile=[new T.Vector2(0,-len/2-r)];
      for(let i=1;i<=8;i++){const a=-Math.PI/2+i*Math.PI/16;profile.push(new T.Vector2(r*Math.cos(a),-len/2+r*Math.sin(a)));}
      profile.push(new T.Vector2(r,len/2));
      for(let i=1;i<=8;i++){const a=i*Math.PI/16;profile.push(new T.Vector2(r*Math.cos(a),len/2+r*Math.sin(a)));}
      profile.push(new T.Vector2(0,len/2+r));
      const tank=this.mesh(this.stores,new T.LatheGeometry(profile,40),M.steel,`${id} diaphragm reservoir`);tank.position.set(x+dx,0,-.13);
      this.tanks.push({id,radius:r,cylinderLength:len,capacityLitres:capacity,grossLitres:1000*(Math.PI*r*r*len+4/3*Math.PI*r*r*r)});
      for(const y of [-.17,.17]){
        const shape=[[r,y-.015],[r+.012,y-.015],[r+.012,y+.015],[r,y+.015],[r,y-.015]].map(p=>new T.Vector2(...p));
        const strap=this.mesh(this.stores,new T.LatheGeometry(shape,32),M.dark,'Returned reservoir retaining band');strap.position.set(x+dx,0,-.13);
        const front=-.13-r-.011,back=-.38;this.box(this.stores,[x+dx,y,(front+back)/2],[.065,.045,front-back],M.frame,'Tank saddle to rear plate');
      }
      this.cylinder(this.stores,[x+dx,-len/2-r-.025,-.13],.023,.05,M.dark,'Sealed liquid withdrawal fitting');
    }
    this.box(this.stores,[x,.63,-.23],[.89,.22,.23],M.paint,'Reservoir status and diaphragm service cover',.015);
    // Three segregated continuous lines: feed to pump, product from diverter, reject from drain.
    const routes=[[[x-.32,-.355,-.13],[x-.32,-.51,-.13],[.52,-.51,-.13],[.52,-.68,-.21],[-.4,-.68,-.21],[-.36,-.73,-.1]],
      [[x,-.42,-.13],[x,-.56,-.13],[.48,-.56,-.21],[.48,.30,-.15],[.35,.30,-.15]],
      [[x+.31,-.325,-.13],[x+.31,-.64,-.13],[.56,-.64,-.005],[.34,-.69,-.005]]];
    routes.forEach((route,i)=>this.pipe(this.group,route,.012,M.steel,['Feed reservoir to circulation pump','Product diverter to clean reservoir','Drain manifold to reject reservoir'][i]));
    for(const dx of [-.32,0,.31])this.box(this.stores,[x+dx,-.59,-.25],[.035,.18,.22],M.frame,'Pipe support fixed to store backplane');
    this.box(this.stores,[x,-.725,-.19],[.83,.07,.20],M.dark,'Fixed reservoir manifold guard');
    this.ledger.push({part:'three reservoirs',function:'finite feed/product/reject mass',attachment:'two saddles per vessel, backplane, rail shoes'});
  }
  _label(parent,name,p,size,draw){
    if(typeof document==='undefined')return null;
    const c=document.createElement('canvas');c.width=1024;c.height=Math.round(1024*size[1]/size[0]);
    draw(c.getContext('2d'),c.width,c.height);const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;this.textures.add(texture);
    const mat=new T.MeshStandardMaterial({name, map:texture, roughness:.82,metalness:0});mat.userData.interior=true;this.materials.add(mat);
    const m=this.mesh(parent,new T.PlaneGeometry(...size),mat,name);m.position.set(...p);m.userData.noCollide=true;m.userData.noBatch=true;
    return {canvas:c,texture};
  }
  _buildServiceLabels(){
    this.box(this.group,[0,-.755,.04],[.66,.10,.018],this.mats.paint,'Closed service instruction plate');
    for(const x of [-.28,.28])this.box(this.group,[x,-.785,-.06],[.035,.04,.20],this.mats.frame,'Plaque standoff to lower cross-frame');
    this._label(this.group,'Tray and drain procedure',[0,-.755,.050],[.65,.09],(c,w,h)=>{
      c.fillStyle='#ccd0c4';c.fillRect(0,0,w,h);c.fillStyle='#182b2d';c.font='bold 29px sans-serif';c.textAlign='center';
      c.fillText('КАРЕТКА · ОТКЛЮЧИТЬ → ПЕРЕКРЫТЬ → ОСУШИТЬ',w/2,36,w-24);
      c.font='27px sans-serif';c.fillText('Выдвинуть · заменить фильтры · закрыть',w/2,80,w-24);
      c.fillText('Осушение — жёлтый клапан слева над кареткой',w/2,124,w-24);
    });
    if(this.stores)this.storeLabel=this._label(this.stores,'Finite reservoir actual contents',[1.05,.63,-.109],[.86,.19],()=>{});
  }
  _buildFaceLabels(){
    if(typeof document==='undefined')return;
    const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;canvas.getContext('2d').scale(2,2);this.faceCanvas=canvas;
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;this.textures.add(texture);this.faceTexture=texture;
    const mat=new T.MeshStandardMaterial({name:'WR-01 functional markings and reflective readout',map:texture,roughness:.8,metalness:0,transparent:true,depthWrite:false});
    mat.userData.interior=true;this.materials.add(mat);
    const face=this.mesh(this.group,new T.PlaneGeometry(.85,.38),mat,'WR-01 flush functional markings');face.position.set(0,.535,.075);face.userData.noCollide=true;face.userData.noBatch=true;
  }
  _updateFace(){
    const m=this.model;if(!this.faceCanvas||m.timeS-this._labelAt<.25)return;this._labelAt=m.timeS;
    const powered=m.power&&m.supplyPower;
    const line1=`${m.pressureKpa.toFixed(1)} кПа  ${m.temperatureC.toFixed(1)} °C  ${m.powerWatts.toFixed(0)} Вт`;
    const line2=`Q ${(m.flowKgPerS*3600).toFixed(3)} кг/ч · ${(m.energyJ/3.6e6).toFixed(3)} кВт·ч · насос ${(m.pumpRunS/3600).toFixed(2)} ч`;
    const key=[powered,m.supplyPower,line1,line2,m.feedKg.toFixed(2),m.productKg.toFixed(2),m.rejectKg.toFixed(2),m.loopKg.toFixed(2),m.filterStock,m.filterLoadKg.toFixed(2)].join('|');if(key===this._faceKey)return;this._faceKey=key;
    const c=this.faceCanvas.getContext('2d');c.clearRect(0,0,1024,512);c.fillStyle='#eef1e7';c.textAlign='center';c.font='bold 36px sans-serif';
    for(const [x,label] of [[-.32,'ПИТАНИЕ'],[-.105,'ПОДАЧА'],[.105,'НАСОС'],[.32,'НАГРЕВ']])c.fillText(label,(x/.85+.5)*1024,94,230);
    c.font='28px monospace';c.textAlign='left';c.fillText('WR-01',24,36);
    c.fillStyle=powered?'#9fc3ba':'#172125';c.fillRect(22,388,980,98);c.fillStyle='#132a2b';c.font='31px monospace';
    if(powered){
    c.fillText(line1,40,427);
    c.font='27px monospace';c.fillText(line2,40,468,950);
    }
    this.faceTexture.needsUpdate=true;
    if(this.storeLabel){
      const {canvas,texture}=this.storeLabel,c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
      c.fillStyle='#c7d0c9';c.fillRect(0,0,w,h);c.fillStyle='#162e31';c.textAlign='center';c.font='bold 32px sans-serif';
      c.fillText('WR-01 · МЕМБРАННЫЕ ЁМКОСТИ',w/2,40);c.font='30px monospace';
      c.fillText('ИСХОДНАЯ       ПРОДУКТ       ДРЕНАЖ',w/2,92);
      if(m.supplyPower)c.fillText(`${m.feedKg.toFixed(2)} / 24     ${m.productKg.toFixed(2)} / 40     ${m.rejectKg.toFixed(2)} / 12 кг`,w/2,139,w-24);
      c.font='26px sans-serif';if(m.supplyPower)c.fillText(`Контур ${m.loopKg.toFixed(2)} кг · фильтр ${(100*(1-m.filterLoadKg/m.filterCapacityKg)).toFixed(0)}% · запас ${m.filterStock}`,w/2,185);texture.needsUpdate=true;
    }
  }
  mesh(parent,geometry,material,name){const m=new T.Mesh(geometry,material);const rec={id:`wr01-${this.inventory.length+1}`,function:name,mesh:m,connectedSystem:'water-recovery',mounting:'WR-01 formed frame, rear panel and rail shoes',serviceAccess:'Aisle; isolate power/feed, bleed/drain before tray withdrawal',powerAndData:/readout|instrument|motor|control enclosure/i.test(name)?'WR-01 isolated 120 V branch':'Passive mechanical/fluid part',interactionOrPassiveRole:'Passive hardware',materialAndScale:{material:material.name,units:'metres',finish:material.userData.manufacturedFinish||null}};this.inventory.push(rec);m.userData.detailId=rec.id;m.name=name;m.castShadow=true;m.receiveShadow=true;parent.add(m);this.geometries.add(geometry);return m;}
  box(parent,p,size,mat,name,r=0){const m=this.mesh(parent,r?new RoundedBoxGeometry(...size,2,r):new T.BoxGeometry(...size),mat,name);m.position.set(...p);return m;}
  band(parent,p,inner,outer,length,mat,name){
    const h=length/2,shape=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(p=>new T.Vector2(...p));
    const m=this.mesh(parent,new T.LatheGeometry(shape,32),mat,name);m.position.set(...p);return m;
  }
  cylinder(parent,p,r,length,mat,name,axis='y'){const m=this.mesh(parent,new T.CylinderGeometry(r,r,length,24),mat,name);m.position.set(...p);if(axis==='z')m.rotation.x=Math.PI/2;else if(axis==='x')m.rotation.z=Math.PI/2;return m;}
  pipe(parent,points,r,mat,name,{bendLimit=.045,precise=false}={}){
    if(precise)return this.mesh(parent,admissiblePipeGeometry(points,r,{bendLimit}),mat,name);
    // Rounded elbows stay in the routed polyline's convex hull; spline overshoot can cut through a tray.
    const p=points.map(p=>new T.Vector3(...p)),curve=new T.CurvePath();let start=p[0];
    for(let i=1;i<p.length-1;i++){
      const d=Math.min(bendLimit,p[i].distanceTo(p[i-1])*.25,p[i].distanceTo(p[i+1])*.25);
      const a=p[i].clone().addScaledVector(p[i-1].clone().sub(p[i]).normalize(),d),b=p[i].clone().addScaledVector(p[i+1].clone().sub(p[i]).normalize(),d);
      curve.add(new T.LineCurve3(start,a));curve.add(new T.QuadraticBezierCurve3(a,p[i],b));start=b;
    }
    curve.add(new T.LineCurve3(start,p.at(-1)));
    return this.mesh(parent,new T.TubeGeometry(curve,Math.max(32,points.length*10),r,8,false),mat,name);
  }
  target(mesh,action){mesh.userData.noBatch=true;this.targets.set(mesh,action);this.pickMeshes.push(mesh);}
  bolt(p){this._bolts.push(new T.Vector3(...p));}
  _finishBolts(){
    const g=new T.CylinderGeometry(.008,.008,.012,6),mat=cloneMaterial(this.mats.steel);this.materials.add(mat);this.geometries.add(g);
    const mesh=new T.InstancedMesh(g,mat,this._bolts.length),q=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2),matrix=new T.Matrix4();
    for(let i=0;i<this._bolts.length;i++)mesh.setMatrixAt(i,matrix.compose(this._bolts[i],q,new T.Vector3(1,1,1)));
    for(let i=0;i<this._bolts.length;i++)this.inventory.push({id:`wr01-fastener-${i}`,function:'Captive attachment screw at an actual cover/frame fixing',location:{frame:'WR-01 local',position:this._bolts[i].toArray()},connectedSystem:'structure',mounting:'Cover or frame threaded insert',serviceAccess:'Front tool access',powerAndData:'Passive',interactionOrPassiveRole:'Passive fastener',materialAndScale:{material:mat.name,units:'metres',shankDiameter:.016}});
    mesh.name='Captive attachment fasteners';mesh.userData.noBatch=true;this.group.add(mesh);
  }
  interact(mesh){const action=this.targets.get(mesh);return action?this.model.command(action):false;}
  update(){
    this._updateFace();const m=this.model;this.tray.position.z=m.drawer.position;
    this.levers.get('power').rotation.x=m.power?-.35:.35;
    this.levers.get('feed').rotation.z=m.feedValve.position*Math.PI/2;
    this.levers.get('pump').rotation.x=m.pumpCommand?-.35:.35;
    this.levers.get('heater').rotation.x=m.heatCommand?-.35:.35;
  }
  captureInventory(){this.group.updateMatrixWorld(true);const inv=this.group.matrixWorld.clone().invert();for(const r of this.inventory)if(r.mesh){r.location={frame:'WR-01 local',position:new T.Box3().setFromObject(r.mesh).getCenter(new T.Vector3()).applyMatrix4(inv).toArray()};delete r.mesh;}}
  dispose(){this.group.removeFromParent();for(const g of this.geometries)g.dispose();for(const m of this.materials)m.dispose();for(const t of this.textures)t.dispose();this.targets.clear();this.pickMeshes.length=0;}
}
