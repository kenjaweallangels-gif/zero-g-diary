import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {PilotTelemetry} from './PilotTelemetry.js';
import {addPilotCabinHarnessPart} from './PilotCabinHarness.js';
import {drawDockingDisplay,writeDockingCue} from './PilotDockingDisplay.js';
import {manufacturedSurface} from '../core/ManufacturedSurfaces.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const PHASE={docked:'ЗАМКИ ЗАКРЫТЫ',unlatching:'РАССТЫКОВКА',free:'СВОБОДНЫЙ ПОЛЁТ',capturing:'МЯГКИЙ ЗАХВАТ',relatching:'ЗАМКИ ЗАКРЫВАЮТСЯ'};
const MODE={manual:'РУЧНОЙ', 'rate-damp':'ГАШЕНИЕ', 'attitude-hold':'УДЕРЖАНИЕ'};
const fmt=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—';
function clothTextures(){
  const size=64,albedo=new Uint8Array(size*size*4),normal=new Uint8Array(albedo.length);
  const height=(x,y)=>{x=(x+size)%size;y=(y+size)%size;return((Math.floor(x/4)+Math.floor(y/4))&1)?Math.cos(x*Math.PI/2):Math.cos(y*Math.PI/2);};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,shade=Math.round(236+12*height(x,y)),n=V((height(x-1,y)-height(x+1,y))*.18,(height(x,y-1)-height(x,y+1))*.18,1).normalize();
    albedo.set([shade,shade,shade,255],i);normal.set([Math.round((n.x+1)*127.5),Math.round((n.y+1)*127.5),Math.round((n.z+1)*127.5),255],i);
  }
  return[albedo,normal].map((data,i)=>{const t=new T.DataTexture(data,size,size,T.RGBAFormat);t.name='pilot-seat-weave-'+(i?'normal':'colour');t.colorSpace=i?T.NoColorSpace:T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(48,48);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;});
}

/** Authored two-seat cabin, informed by NASA Orion crew-seat/display references.
 * Every component stays inside its matching conservative layout solid. New
 * seat-cradle members have matching crew obstructions; the existing seat fit,
 * boarding curve, mass/inertia and force ownership remain unchanged.
 * The retained 2Hz displays read PilotTelemetry at accepted vehicle time. They
 * are instruments, not additional flight controls or an ECLSS simulation.
 */
export function createPilotCabinFurnishings(layout,{ctx={}}={}){
  if(!Array.isArray(layout?.solids)||layout.seats?.length!==2)throw new TypeError('The authored two-seat cabin layout is required');
  const group=new T.Group();group.name='PilotCabinFurnishings';
  const surfaceTextures=clothTextures();
  const materials={
    frame:manufacturedSurface(ctx,'pilot-cabin-frame',{family:'metal',color:0xaebbbd,roughness:.42}),
    cushion:new T.MeshStandardMaterial({color:0x30494a,map:surfaceTextures[0],normalMap:surfaceTextures[1],normalScale:new T.Vector2(.18,.18),roughness:.96,metalness:0}),
    polymer:manufacturedSurface(ctx,'pilot-cabin-polymer',{family:'plastic',color:0x151e25,roughness:.7}),
    thread:new T.MeshStandardMaterial({color:0xb6c0af,roughness:.95,metalness:0}),
  };
  for(const[key,m]of Object.entries(materials))m.name='pilot-cabin-'+key;
  const canvas=typeof document!=='undefined'?document.createElement('canvas'):null;
  let texture=null,paint=null;
  if(canvas){canvas.width=1024;canvas.height=512;paint=canvas.getContext('2d');if(!paint)throw new Error('Cockpit instrument canvas unavailable');texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=texture.magFilter=T.LinearFilter;}
  materials.display=new T.MeshStandardMaterial({color:0xffffff,map:texture,emissive:0xffffff,emissiveMap:texture,emissiveIntensity:.65,roughness:.48,metalness:0});materials.display.name='pilot-cabin-display';
  const buckets=new Map(),components=[],meshes=[],matrix=new T.Matrix4(),unit=V(1,1,1),identity=new T.Quaternion();
  let telemetry=null,controls=null,readFault=null,power=null,lamp=null,atmosphere=null,lampIntensity=0,lastPaintMs=-Infinity,disposed=false,updates=0,shotClock=false,presentationMs=0;
  const sample={},handState={},powerState={},atmosphereState={},dockingCue={};
  function add(name,geometry,key,source,position=V(),quaternion=identity){
    let g=geometry.index?geometry.toNonIndexed():geometry.clone();geometry.dispose();g.clearGroups();
    matrix.compose(position,quaternion,unit);g.applyMatrix4(matrix);
    if(source.type==='box'){matrix.compose(source.center,source.quaternion,unit);g.applyMatrix4(matrix);}
    // All batches use identical attributes; no custom per-vertex or per-frame
    // shader path. Keep ranges for independent geometry/proxy audits.
    for(const attr of Object.keys(g.attributes))if(!['position','normal','uv'].includes(attr))g.deleteAttribute(attr);
    if(!g.getAttribute('uv'))g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count*2),2));
    const bucket=buckets.get(key)||{parts:[],vertices:0};components.push({name,source:source.name,material:key,vertexStart:bucket.vertices,vertexCount:g.attributes.position.count});bucket.vertices+=g.attributes.position.count;bucket.parts.push(g);buckets.set(key,bucket);
  }
  const box=(name,size,position,key,source,radius=0,segments=null)=>add(name,radius?new RoundedBoxGeometry(...size,segments??(Math.min(...size)>.01?2:1),radius):new T.BoxGeometry(...size),key,source,V(...position));
  function seam(name,w,h,position,source,back=false){
    const r=.014,x=w/2-r,y=h/2-r,points=[];
    // Coplanar seam follows the cushion face; rounded corners avoid the
    // rectangular wireframe appearance and remain below the proxy boundary.
    for(let c=0;c<4;c++){const cx=(c===0||c===3?1:-1)*x,cy=(c<2?1:-1)*y;for(let j=0;j<=4;j++){const a=(c+j/4)*Math.PI/2;points.push(back?V(cx+r*Math.cos(a),cy+r*Math.sin(a),0):V(cx+r*Math.cos(a),0,cy+r*Math.sin(a)));}}
    const curve=new T.CatmullRomCurve3(points,true,'centripetal');add(name,new T.TubeGeometry(curve,64,.0012,4,true),'thread',source,V(...position));
  }
  function fasteners(source,w,h,z){
    const q=new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2);
    for(const x of[-1,1])for(const y of[-1,1]){
      add(source.name+':captive-fastener',new T.CylinderGeometry(.0055,.0055,.0025,12), 'frame',source,V(x*(w/2-.014),y*(h/2-.014),z),q);
      box(source.name+':fastener-slot',[.006,.001,.0004],[x*(w/2-.014),y*(h/2-.014),z+.00145],'polymer',source);
    }
  }
  for(const source of layout.solids){
    if(!/^(pilot|companion):/.test(source.name))continue;
    const name=source.name,kind=name.split(':')[1];
    if(source.detail?.role){addPilotCabinHarnessPart(source,add);continue;}
    if(kind==='pan'){
      box(name+':backing',[.90,.024,.60],[0,-.028,0],'frame',source,.007);
      box(name+':central-pad',[.64,.046,.52],[0,.007,0],'cushion',source,.018);
      for(const x of[-1,1])box(name+':hip-bolster',[.085,.056,.52],[x*.3625,.012,0],'cushion',source,.02);
      seam(name+':stitched-edge',.60,.48,[0,.031,0],source);
      for(const x of[-1,1])box(name+':edge-rail',[.025,.018,.57],[x*.4375,-.007,0],'polymer',source,.006);
    }else if(kind==='pan-rail'){
      // A 40mm closed section with an actual 2mm material wall and end annuli,
      // not a decorative solid bar. Prototype dimensions, loads unqualified.
      const shape=new T.Shape(),hole=new T.Path();
      shape.moveTo(-.02,-.02);shape.lineTo(.02,-.02);shape.lineTo(.02,.02);shape.lineTo(-.02,.02);shape.closePath();
      hole.moveTo(-.018,-.018);hole.lineTo(-.018,.018);hole.lineTo(.018,.018);hole.lineTo(.018,-.018);hole.closePath();shape.holes.push(hole);
      add(name+':closed-section',new T.ExtrudeGeometry(shape,{depth:.852,bevelEnabled:false,steps:1}),'frame',source,V(0,0,-.426));
    }else if(kind==='pan-foot'){
      box(name+':bulkhead-plate',[.104,.104,.008],[0,0,.002],'frame',source,.002);
      const q=new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2);
      for(const x of[-.034,.034])for(const y of[-.034,.034]){
        add(name+':washer',new T.CylinderGeometry(.008,.008,.001,16),'frame',source,V(x,y,-.0025),q);
        add(name+':hex-head',new T.CylinderGeometry(.0055,.0055,.003,6),'polymer',source,V(x,y,-.0045),q);
      }
    }else if(kind==='pan-saddle'){
      // Upper flange touches the actual pan backing; the two side webs wrap
      // the rail, keeping the load path connected without blocking its bore.
      box(name+':pan-flange',[.060,.008,.050],[0,.016,0],'frame',source);
      for(const x of[-.024,.024])box(name+':side-web',[.012,.032,.050],[x,-.004,0],'frame',source);
    }else if(kind==='back'){
      box(name+':load-backing',[.90,.80,.025],[0,0,.0275],'frame',source,.010);
      for(const y of[-1,1]){
        box(name+':segmented-pad',[.79,.345,.053],[0,y*.185,-.0115],'cushion',source,.018);
        seam(name+':stitched-edge',.75,.305,[0,y*.185,-.0386],source,true);
      }
      for(const x of[-1,1])box(name+':side-rail',[.035,.76,.05],[x*.4325,0,-.010],'polymer',source,.009);
    }else if(kind==='arm'){
      box(name+':rail',[.070,.025,.50],[0,-.0225,0],'frame',source,.008);
      box(name+':padded-rest',[.066,.045,.48],[0,.0125,0],'polymer',source,.012);
      for(const z of[-.20,.20])box(name+':mount-band',[.070,.005,.025],[0,-.0075,z],'thread',source,.002);
    }else if(kind==='hand-controller'){
      box(name+':armrest-base',[.070,.012,.150],[0,-.079,-.005],'frame',source,.004,1);
      box(name+':connector-boss',[.012,.012,.018],[name.startsWith('pilot:')?-.037:.037,-.079,-.030],'frame',source);
      for(const x of[-.025,.025])for(const z of[-.061,.065]){
        add(name+':base-fastener',new T.CylinderGeometry(.004,.004,.002,12),'polymer',source,V(x,-.072,z));
      }
      add(name+':sensor-neck',new T.CylinderGeometry(.012,.014,.034,24),'frame',source,V(0,-.056,0));
      for(let i=0;i<3;i++)add(name+':sealed-bellows',new T.TorusGeometry(.017+i*.001,.0025,6,16),'polymer',source,V(0,-.047+i*.005,0),new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2));
      box(name+':palm-heel',[.057,.014,.055],[0,-.035,-.008],'polymer',source,.005,1);
      box(name+':grip',[.042,.100,.046],[0,.015,-.008],'polymer',source,.015);
      box(name+':thumb-rest',[.058,.022,.050],[0,.064,-.008],'polymer',source,.008,1);
      for(const y of[-.014,.004,.022,.040])box(name+':finger-rib',[.036,.003,.003],[0,y,-.032],'polymer',source);
      // The physical grip remains rigid (isometric). Its readout shows manual
      // intent, not measured hand forces or autopilot actuator feedback.
      const pane=new T.BoxGeometry(.064,.026,.0004),uv=pane.attributes.uv,index=name.startsWith('pilot:')?0:1;
      for(let i=0;i<uv.count;i++){uv.setX(i,(uv.getX(i)+index)*.5);uv.setY(i,uv.getY(i)*192/512);}
      add(name+':manual-intent-display',pane,'display',source,V(0,-.0727,.043),new T.Quaternion().setFromAxisAngle(V(1,0,0),-Math.PI/2));
    }else if(kind==='wall-support'){
      for(const z of[-.072,.122])box(name+':mount-flange',[.08,.08,.016],[0,0,z],'frame',source,.003);
      for(const x of[-.028,.028])box(name+':web',[.012,.064,.178],[x,0,.025],'polymer',source,.003);
    }else if(kind==='console'){
      box(name+':closed-avionics-case',[.40,.30,.077],[0,0,-.0065],'polymer',source,.012);
      for(const x of[-.13,-.043,.043,.13]){
        const shape=new T.Shape(),hole=new T.Path();shape.absarc(0,0,.010,0,Math.PI*2,false);hole.absarc(0,0,.006,0,Math.PI*2,true);shape.holes.push(hole);
        add(name+':rear-receptacle',new T.ExtrudeGeometry(shape,{depth:.004,bevelEnabled:false,curveSegments:12,steps:1}),'frame',source,V(x,-.106,-.049));
      }
      for(const x of[-.12,0,.12])box(name+':case-stiffening-rib',[.008,.15,.003],[x,.026,-.0465],'polymer',source,.001);
      // The display is actually recessed in a four-sided bezel aperture.
      box(name+':bezel-upper',[.4,.034,.015],[0,.133,.0395],'frame',source);
      box(name+':bezel-lower',[.4,.082,.015],[0,-.109,.0395],'frame',source);
      for(const x of[-1,1])box(name+':bezel-side',[.044,.184,.015],[x*.178,.024,.0395],'frame',source);
      box(name+':display-backing',[.312,.184,.012],[0,.024,.038],'polymer',source);
      const pane=new T.BoxGeometry(.312,.184,.0004),uv=pane.attributes.uv,index=name.startsWith('pilot:')?0:1;
      for(let i=0;i<uv.count;i++){uv.setX(i,(uv.getX(i)+index)*.5);uv.setY(i,192/512+uv.getY(i)*320/512);}
      add(name+':accepted-time-display',pane,'display',source,V(0,.024,.0442));
      fasteners(source,.4,.3,.04825);
      for(let i=0;i<5;i++)box(name+':recessed-key',[.043,.017,.008],[-.132+i*.066,-.112,.045],'polymer',source,.004);
    }else if(kind==='console-wall-standoff'){
      const axis=V().subVectors(source.b,source.a),middle=V().addVectors(source.a,source.b).multiplyScalar(.5),q=new T.Quaternion().setFromUnitVectors(V(0,1,0),axis.clone().normalize());
      add(name+':structural-tube',new T.CylinderGeometry(.021,.021,axis.length(),16),'frame',source,middle,q);
      // Retained visible cable sleeves are inside the conservative support
      // capsule; they do not invent a new route through the pressure vessel.
      for(const u of[.12,.5,.88])add(name+':harness-clamp',new T.CylinderGeometry(.024,.024,.012,16),'polymer',source,source.a.clone().addScaledVector(axis,u),q);
    }
  }
  for(const[key,bucket]of buckets){
    const geometry=mergeGeometries(bucket.parts,false);bucket.parts.forEach(g=>g.dispose());if(!geometry)throw new Error('Cabin static batch failed');
    const mesh=new T.Mesh(geometry,materials[key]);mesh.name='pilot-cabin:'+key;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);meshes.push(mesh);
  }
  function draw(){
    if(!paint)return;
    const c=paint;c.fillStyle=power&&!powerState.operational?'#010205':'#06131a';c.fillRect(0,0,1024,512);
    // Unpowered hardware cannot illuminate a warning about its own outage.
    // The independent game HUD retains the supply monitor and switch.
    if(power&&!powerState.operational){texture.needsUpdate=true;return;}
    function label(x,y,text,colour='#91b4bf',size=18){c.fillStyle=colour;c.font=`${size}px monospace`;c.fillText(text,x,y);}
    function row(x,y,title,value){label(x,y,title);label(x+236,y,value,'#e3f5e9',24);}
    for(const x of[0,512]){c.fillStyle='#17313c';c.fillRect(x+12,44,488,2);c.strokeStyle='#355461';c.strokeRect(x+10,8,492,302);}
    label(24,32,'СВОЙ УЗЕЛ · НАВЕДЕНИЕ','#c5e8ed',22);label(536,32,'ДВИГАТЕЛИ · РЕСУРСЫ','#c5e8ed',22);
    if(!telemetry){label(24,88,'ПРИБОРЫ НЕ ПОДКЛЮЧЕНЫ','#e9b671');label(536,88,'ПРИБОРЫ НЕ ПОДКЛЮЧЕНЫ','#e9b671');}
    else if(!sample.valid){label(24,88,'НЕТ ДАННЫХ УЗЛА','#e9b671');label(536,88,'НЕТ ДОСТОВЕРНЫХ ДАННЫХ','#e9b671');}
    else{
      drawDockingDisplay(c,sample,writeDockingCue(sample,dockingCue));
      row(536,83,'ТОПЛИВО, кг',fmt(sample.fuelKg,1));row(536,122,'РЫЧАГ, %',fmt(controls.throttle*100,1));row(536,161,'ЗАДАНО, %',fmt(controls.throttleTarget*100,1));row(536,200,'РСУ, Н',fmt(sample.rcsThrustN,0));row(536,239,'РАСХОД, кг/с',fmt(sample.flowKgS,3));
      label(24,278,PHASE[sample.phase]||'—','#82d8c6',19);label(536,278,MODE[sample.mode]||'—','#82d8c6',19);
    }
    if(readFault?.()){label(24,302,'ПОЛЁТ ПРИОСТАНОВЛЕН','#f5ae73',16);label(536,302,'ПРОВЕРЬТЕ СООБЩЕНИЕ В ПУЛЬТЕ','#f5ae73',16);}
    else if(telemetry){label(24,302,'T + '+fmt(sample.time,2)+' с','#6f929f',16);label(536,302,power?'ПРИБОРЫ '+fmt(powerState.fraction*100,1)+'% · '+fmt(powerState.voltageV,0)+' В':'ДАННЫЕ ПРИНЯТОГО ШАГА',powerState.status==='reserve'?'#f5ae73':'#6f929f',16);}
    label(24,358,'РСУ · XYZ, %','#c5e8ed',36);label(536,358,atmosphere?'КАБИНА · РЕЗЕРВ':'ВТОРОЕ КРЕСЛО','#91b4bf',36);
    if(atmosphere){
      const a=atmosphereState;if(a.valid){label(536,402,fmt(a.pressurePa/1000,3)+' кПа','#e3f5e9',36);label(536,444,'O₂ '+fmt(a.oxygenPercent,3)+'%','#e3f5e9',30);label(536,482,'CO₂ '+fmt(a.co2Ppm,0)+' ppm','#e3f5e9',30);}
      else label(536,430,'НЕТ ДАННЫХ СРЕДЫ','#e9b671',30);
    }else{label(536,430,'РЕЗЕРВ','#91b4bf',60);label(536,482,'НЕТ УПРАВЛЕНИЯ','#91b4bf',30);}
    if(!handState.active){label(24,430,'БЛОК','#91b4bf',60);label(24,482,'РУЧНОЙ ВВОД ЗАКРЫТ','#91b4bf',28);}
    else{
      const axes=(x,y,z)=>[x,y,z].map(v=>Number.isFinite(v)?(v>=0?'+':'')+(v*100).toFixed(0):'—').join(' ');
      label(24,402,'СДВ '+axes(handState.tx,handState.ty,handState.tz),handState.translationAvailable?'#e3f5e9':'#e9b671',36);
      label(24,444,'ВР  '+axes(handState.rx,handState.ry,handState.rz),'#e3f5e9',36);
      label(24,482,handState.translationAvailable?(handState.translationFrame==='port'?'ОСИ УЗЛА':'ОСИ КОРАБЛЯ'):'СДВИГ ЗАБЛОКИРОВАН',handState.translationAvailable?'#91b4bf':'#e9b671',28);
    }
    texture.needsUpdate=true;
  }
  draw();
  return{group,components,meshes,materials,texture,surfaceTextures,canvas,sample,handState,powerState,atmosphereState,
    get updates(){return updates;},
    bind(flight,owner,fault=null,supply={}){if(telemetry||!owner||owner.flight!==flight||typeof owner.throttleTarget!=='number'||typeof owner.writeHandControllerState!=='function')throw new Error('Cabin instruments require one real controller owner');if(supply.power&&(!supply.power.owned||supply.power.time!==flight.vehicle.time||typeof supply.power.writeState!=='function'))throw new Error('Cabin supply requires the aligned live owner');if(supply.atmosphere&&(!supply.atmosphere.owned||supply.atmosphere.time!==flight.vehicle.time||typeof supply.atmosphere.writeState!=='function'))throw new Error('Cabin atmosphere requires the aligned live owner');telemetry=new PilotTelemetry(flight);controls=owner;readFault=fault;power=supply.power??null;lamp=supply.lamp??null;atmosphere=supply.atmosphere??null;lampIntensity=lamp?.intensity??0;lastPaintMs=-Infinity;},
    update(_dt,ctx){
      const shot=!!ctx?.isShot;
      if(shot!==shotClock){shotClock=shot;presentationMs=0;lastPaintMs=-Infinity;}
      // Keep the nominal2Hz display cadence during slow offline rendering,
      // including paused input inspection. The physical clock is only sampled.
      if(shot){const dt=ctx.presentationDt;presentationMs+=(Number.isFinite(dt)&&dt>=0?dt:1/60)*1000;return this.refresh(presentationMs);}
      return this.refresh();
    },
    refresh(nowMs=performance.now()){
      if(disposed||!telemetry||!Number.isFinite(nowMs)||nowMs-lastPaintMs<500)return false;
      telemetry.sample(sample);controls.writeHandControllerState(handState);
      if(power){power.writeState(powerState);powerState.valid=powerState.time===telemetry.flight.vehicle.time;if(!powerState.valid)powerState.operational=false;materials.display.emissiveIntensity=powerState.operational ? .65 : 0;if(lamp)lamp.intensity=powerState.operational?lampIntensity:0;}
      if(atmosphere){atmosphere.writeState(atmosphereState);atmosphereState.valid=atmosphere.owned&&atmosphereState.time===telemetry.flight.vehicle.time;}
      draw();lastPaintMs=nowMs;updates++;return true;
    },
    dispose(){if(disposed)return;disposed=true;group.removeFromParent();meshes.forEach(m=>m.geometry.dispose());Object.values(materials).forEach(m=>m.dispose());texture?.dispose();surfaceTextures.forEach(t=>t.dispose());},
  };
}
