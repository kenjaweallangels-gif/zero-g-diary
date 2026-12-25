import { closedLathe } from './ClosedLathe.js';
import * as THREE from 'three';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';
import { batchStatic } from '../core/StaticBatcher.js';
import { patchSurfaceMicroDetail } from '../core/SurfaceMicroDetail.js';
import { manufacturedSurface, metricLatheUV } from '../core/ManufacturedSurfaces.js';

const v=new THREE.Vector3(),w=new THREE.Vector3(),q=new THREE.Quaternion();
const Y=new THREE.Vector3(0,1,0),X=new THREE.Vector3(1,0,0);

/** Fictional six-metre crew observatory. OTA, relay and pressure cabin share the actual mount attitude.
 * This is prescribed mechanism kinematics, not a flight-qualified structural/thermal model. */
export class RotatingTelescope {
  constructor(ctx,drive) {
    this.ctx=ctx;this.drive=drive;this.extraColliders=[];this._collisionParts=[];
    this.functionalDetail={schema:'functional-detail-v1',scope:'rotating-telescope',baseline:{primaryMirror:1,secondaryMirror:1,apertureCoverPetals:12,filterSlots:3},added:{},closedAssemblies:0,attachmentInterfaces:0};
    this.group=new THREE.Group();this.group.name='RotatingCrewTelescope';this.group.position.fromArray(L.pivot);ctx.stationRoot.add(this.group);
    this.pivot=new THREE.Group();this.pivot.name='GondolaPivot';this.pivot.rotation.z=L.baseRoll;this.group.add(this.pivot);
    const metal=manufacturedSurface(ctx,'OTA machined aluminium',{family:'metal',color:0xa7b3ba,metalness:.95,roughness:.38});
    const white=manufacturedSurface(ctx,'OTA dielectric thermal coating',{family:'paint',color:0xc6ccc9,metalness:0,roughness:.64});
    const dark=manufacturedSurface(ctx,'OTA hard anodised brackets',{family:'anodised',color:0x293238,roughness:.46});
    const foil=new THREE.MeshStandardMaterial({name:'OTA retained aluminised thermal blankets',color:0xe0e2e3,metalness:1,roughness:.46,envMapIntensity:1});
    const blanketMaps=ctx.textures?.pbr?.('mli_silver',{repeat:1});
    if(blanketMaps){foil.map=blanketMaps.map;foil.normalMap=blanketMaps.normalMap;foil.metalnessMap=foil.aoMap=blanketMaps.ormMap;}
    // Macro folds already come from the measured foil normal map. Repeating the packed
    // micro scan on top made two incompatible scales of sharp glitter; use a satin blanket.
    foil.normalScale.set(.45,.45);
    const mirror=new THREE.MeshStandardMaterial({color:0xb9d1d6,metalness:1,roughness:.09});
    const carbon=new THREE.MeshStandardMaterial({color:0x101a1e,metalness:.35,roughness:.66});
    const box=(parent,p,size,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);m.position.set(...p);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
    const cyl=(parent,p,r,length,mat,axis='z',r2=r,open=false)=>{
      const m=new THREE.Mesh(new THREE.CylinderGeometry(r2,r,length,48,1,open),mat);m.position.set(...p);
      if(axis==='z')m.rotation.x=Math.PI/2;else if(axis==='x')m.rotation.z=Math.PI/2;
      m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
    };
    const ring=(parent,p,r,t,mat,axis='z')=>{const m=new THREE.Mesh(new THREE.TorusGeometry(r,t,8,64),mat);m.position.set(...p);if(axis==='x')m.rotation.y=Math.PI/2;if(axis==='y')m.rotation.x=Math.PI/2;m.castShadow=true;parent.add(m);return m;};
    const rod=(parent,a,b,r,mat)=>{const delta=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),m=cyl(parent,new THREE.Vector3(...a).addScaledVector(delta,.5).toArray(),r,delta.length(),mat,'y');m.quaternion.setFromUnitVectors(Y,delta.normalize());
      if(r>=.05){const frame=this._frameFor(parent),c={type:'capsule',a:new THREE.Vector3(),b:new THREE.Vector3(),radius:r,name:'external telescope structural member',dynamic:frame!=='fixed',pivot:new THREE.Vector3(...L.pivot),omega:new THREE.Vector3(),velocity:new THREE.Vector3(),opticalAssembly:true};ctx.station.colliders.push(c);this.extraColliders.push(c);this._collisionParts.push({parent,frame,a:new THREE.Vector3(...a),b:new THREE.Vector3(...b),collider:c});}
      return m;};
    this.azimuth=new THREE.Group();this.azimuth.name='CrewAzimuthStage';this.azimuth.userData.animated=true;this.pivot.add(this.azimuth);
    this.elevation=new THREE.Group();this.elevation.name='ElevationStage';this.elevation.userData.animated=true;this.azimuth.add(this.elevation);this.moving=this.elevation;
    const tube=this.opticalTube=new THREE.Group();tube.name='Complete optical assembly';tube.position.z=L.tubeOffsetZ;this.elevation.add(tube);
    // Open forward baffle with a real bore, closed outer/inner skins and rolled ends.
    const profile=[[3.56,-5.55],[3.60,-5.55],[3.60,4.75],[3.56,4.75],[3.56,-5.55]].map(([r,z])=>new THREE.Vector2(r,z));
    const skin=new THREE.Mesh(new THREE.LatheGeometry(profile,64),white);skin.rotation.x=Math.PI/2;tube.add(skin);skin.castShadow=true;skin.receiveShadow=true;
    skin.name='Thin returned outer OTA shell';
    const innerProfile=[[3.18,-5.55],[3.20,-5.55],[3.20,-2.55],[3.15,-2.2],[3.15,4.75],[3.13,4.75],[3.13,-2.2],[3.18,-2.55],[3.18,-5.55]].map(p=>new THREE.Vector2(...p));
    const inner=new THREE.Mesh(new THREE.LatheGeometry(innerProfile,64),carbon);inner.rotation.x=Math.PI/2;inner.name='Black internal stray-light liner';inner.castShadow=true;inner.receiveShadow=true;tube.add(inner);
    // Hollow equipment annulus: separated thin skins, ring frames and longerons, not a 0.48 m solid wall.
    for(const z of [-5.50,-3.9,-2.1,0,2.1,4.7]){
      ring(tube,[0,0,z],3.61,.055,metal);
      const ri=z< -2.55?3.20:3.15;
      const frameProfile=[[ri,z-.025],[3.56,z-.025],[3.56,z+.025],[ri,z+.025],[ri,z-.025]].map(p=>new THREE.Vector2(...p));
      const frame=new THREE.Mesh(new THREE.LatheGeometry(frameProfile,64),metal);frame.rotation.x=Math.PI/2;frame.name='OTA annular load frame';tube.add(frame);
    }
    for(let i=0;i<12;i++){const a=i*Math.PI/6;rod(tube,[3.35*Math.cos(a),3.35*Math.sin(a),-5.5],[3.35*Math.cos(a),3.35*Math.sin(a),4.7],.035,carbon).name='OTA sandwich-cavity longeron';}
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8,x=Math.cos(a),y=Math.sin(a);
      rod(tube,[x*3.61,y*3.61,-5.45],[x*3.61,y*3.61,4.65],.028,dark);
    }
    // Individually returned blankets occupy the clear bays between rings and seam battens.
    // Service cassettes, radiator saddles and guidance-head shoes retain exposed coated mounting
    // patches: no blanket is buried through their attachment interfaces. Geometry follows Hubble's
    // replaceable blanket principle, with authored dimensions for this fictional larger instrument.
    const stations=[-5.5,-3.9,-2.1,0,2.1,4.7];this.blanketPanelCount=0;
    const angleDistance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
    for(let i=0;i<16;i++)for(let j=0;j<stations.length-1;j++){
      const a=i*Math.PI/8,centre=a+Math.PI/16,z0=stations[j]+.075,z1=stations[j+1]-.075;
      const cassette=z1>1.9&&z0<3.35&&Array.from({length:6},(_,n)=>(n+.5)*Math.PI/3).some(b=>angleDistance(centre,b)<.30);
      const guidance=z1> -2.85&&z0< -1.55&&[.2,2.3,4.4].some(b=>angleDistance(centre,b)<.30);
      const radiator=z1>2.25&&[Math.atan2(-1.7,3.48),Math.atan2(-1.7,-3.48)].some(b=>angleDistance(centre,b)<.29);
      if(cassette||guidance||radiator)continue;
      const start=a+Math.PI/2+.018,span=Math.PI/8-.036;
      const profile=[[3.607,z0],[3.630,z0],[3.630,z1],[3.607,z1],[3.607,z0]].map(p=>new THREE.Vector2(...p));
      const geometry=metricLatheUV(closedLathe(profile,12,start,span),{radius:3.63,angle:span,offset:start,tile:1.625});
      const panel=new THREE.Mesh(geometry,foil);panel.rotation.x=Math.PI/2;panel.name='Conformal returned MLI blanket segment';panel.castShadow=true;panel.receiveShadow=true;tube.add(panel);this.blanketPanelCount++;
    }
    // The two entrance knife-edge rings leave room for the inward-folded cover. A 65-mm
    // round hoop at the first station clipped the actual petal skin by almost 48 mm.
    this.coverBaffleClearances=[{z:-4.8,r:3.123,t:.012},{z:-3.35,r:3.123,t:.012},{z:-1.9,r:3.12,t:.065}];
    for(const b of this.coverBaffleClearances)ring(tube,[0,0,b.z],b.r,b.t,carbon).name='Internal aperture knife-edge baffle';
    // Returned rear skin has a real off-axis optical bore into the moving pressure cabin.
    const rearShape=new THREE.Shape();rearShape.absarc(0,0,3.5,0,Math.PI*2,false);
    const bore=new THREE.Path();bore.absarc(0,.3,.23,0,Math.PI*2,true);rearShape.holes.push(bore);
    const rearSkin=new THREE.Mesh(new THREE.ExtrudeGeometry(rearShape,{depth:.12,bevelEnabled:false,curveSegments:64}),carbon);
    rearSkin.position.z=4.79;rearSkin.name='Opaque baffled primary-cell rear skin';rearSkin.castShadow=true;rearSkin.receiveShadow=true;tube.add(rearSkin);
    const primaryProfile=[];for(let i=0;i<=24;i++){const r=.56+(3-.56)*i/24;primaryProfile.push(new THREE.Vector2(r,4.48-r*r/48));}
    for(let i=24;i>=0;i--){const r=.56+(3-.56)*i/24;primaryProfile.push(new THREE.Vector2(r,4.60-r*r/48));}primaryProfile.push(primaryProfile[0].clone());
    this.primary=new THREE.Mesh(new THREE.LatheGeometry(primaryProfile,64),mirror);this.primary.rotation.x=Math.PI/2;tube.add(this.primary);
    const baffleProfile=[[.48,4.28],[.56,4.28],[.56,4.58],[.48,4.58],[.48,4.28]].map(p=>new THREE.Vector2(...p));
    const baffle=new THREE.Mesh(new THREE.LatheGeometry(baffleProfile,32),carbon);baffle.rotation.x=Math.PI/2;tube.add(baffle);
    // Place the secondary/spider aft of the complete inward cover sweep (-5.67..-2.64 m).
    this.secondary=cyl(tube,[0,0,-1.7],.58,.22,mirror);
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3;rod(tube,[0,0,-1.58],[3.08*Math.cos(a),3.08*Math.sin(a),-1.9],.045,carbon);}
    // Back-end metrology/focus actuator, relay enclosure and heat rejection panels.
    // Rear metrology lives on the OTA cell; no old fixed-coude enclosure protrudes into the cabin.
    for(const sx of [-1,1]){box(tube,[sx*3.83,-1.8,3.4],[.18,1.6,2.6],dark);for(let i=0;i<8;i++)box(tube,[sx*3.95,-2.47+i*.19,3.4],[.06,.025,2.3],metal);}
    this.cover=new THREE.Group();tube.add(this.cover);
    this.coverPetals=[];
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6,a=angle-Math.PI/12,b=angle+Math.PI/12,hx=3.03*Math.cos(angle),hy=3.03*Math.sin(angle);
      const shape=new THREE.Shape();shape.moveTo(0,0);shape.lineTo(3.11*Math.cos(a),3.11*Math.sin(a));shape.absarc(0,0,3.11,a,b,false);shape.lineTo(0,0);
      if(i===0){const hole=new THREE.Path();hole.absarc(2.1,0,.37,0,Math.PI*2,true);shape.holes.push(hole);}
      const geometry=new THREE.ExtrudeGeometry(shape,{depth:.03,bevelEnabled:false,curveSegments:48});geometry.translate(-hx,-hy,-.015);
      const pivot=new THREE.Group();pivot.position.set(hx,hy,-5.67);pivot.name=`MainCoverPetal-${i}`;pivot.userData.animated=true;this.cover.add(pivot);
      const skin=new THREE.Mesh(geometry,white);skin.castShadow=true;skin.receiveShadow=true;pivot.add(skin);
      const axis=new THREE.Vector3(-Math.sin(angle),Math.cos(angle),0);this.coverPetals.push({pivot,axis});
      cyl(tube,[hx,hy,-5.67],.045,.18,metal,'x').rotation.z=angle;
    }
    this.solarPort=new THREE.Group();this.solarPort.position.set(2.1,0,-5.78);tube.add(this.solarPort);
    cyl(this.solarPort,[0,0,0],.34,.35,metal);cyl(this.solarPort,[0,0,-.19],.25,.035,new THREE.MeshStandardMaterial({color:0x304047,metalness:.95,roughness:.12}));
    this.solarShutter=cyl(this.solarPort,[0,0,-.225],.255,.02,white);this.solarShutter.name='SolarEntranceShutter';this.solarShutter.userData.animated=true;
    for(let i=0;i<12;i++){const a=i*Math.PI/6;rod(this.solarPort,[.37*Math.cos(a),.37*Math.sin(a),.08],[.48*Math.cos(a),.48*Math.sin(a),.08],.018,metal);}
    // Two small folds offset the returning chief ray by +0.30 m into the capsule bore.
    // The complete relay moves with the crew; there is no stationary coudé dogleg through the mount.
    this.foldMirror=cyl(tube,[0,0,4.04],.11,.018,mirror,'y');
    this.foldMirror.quaternion.setFromUnitVectors(Y,new THREE.Vector3(0,-1,1).normalize());
    this.relayMirror=cyl(tube,[0,.30,4.04],.11,.018,mirror,'y');
    this.relayMirror.quaternion.setFromUnitVectors(Y,new THREE.Vector3(0,1,-1).normalize());
    this.focusCarriage=new THREE.Group();this.focusCarriage.name='FocalPlaneCarriage';this.focusCarriage.userData.animated=true;
    this.focusCarriage.position.set(0,.30,4.40);tube.add(this.focusCarriage);
    ring(this.focusCarriage,[0,0,0],.148,.02,metal);
    cyl(this.focusCarriage,[0,0,0],.125,.018,new THREE.MeshStandardMaterial({color:0x487180,roughness:.08,metalness:.03,transparent:true,opacity:.15}));
    this.focusStage=this.focusCarriage;
    for(const sx of [-1,1])rod(tube,[sx*.17,.30,4.25],[sx*.17,.30,4.54],.012,metal);
    this.filterWheel=new THREE.Group();this.filterWheel.position.set(-.28,.30,4.65);this.filterWheel.name='OpticalFilterWheel';this.filterWheel.userData.animated=true;tube.add(this.filterWheel);
    const wheelShape=new THREE.Shape();wheelShape.absarc(0,0,.43,0,Math.PI*2,false);
    const filterGlass=new THREE.MeshStandardMaterial({color:0x577a85,metalness:.05,roughness:.08,transparent:true,opacity:.35});
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3,x=.28*Math.cos(a),y=.28*Math.sin(a),hole=new THREE.Path();hole.absarc(x,y,.12,0,Math.PI*2,true);wheelShape.holes.push(hole);cyl(this.filterWheel,[x,y,.025],.12,.018,filterGlass);}
    const wheelSkin=new THREE.Mesh(new THREE.ExtrudeGeometry(wheelShape,{depth:.025,bevelEnabled:false,curveSegments:32}),dark);this.filterWheel.add(wheelSkin);
    ring(tube,[-.28,.30,4.65],.465,.025,metal);box(tube,[-.84,.30,4.65],[.24,.26,.18],dark);
    for(const sx of [-1,1])rod(tube,[sx*.88,.30,4.84],[sx*.88,.30,4.63],.022,metal);
    this.internalShutter=cyl(tube,[0,.30,4.73],.15,.025,dark);this.internalShutter.name='OpticalTrainShutter';this.internalShutter.userData.animated=true;
    const portProfile=[[.22,4.82],[.265,4.82],[.265,4.96],[.22,4.96],[.22,4.82]].map(p=>new THREE.Vector2(...p));
    const port=new THREE.Mesh(new THREE.LatheGeometry(portProfile,32),metal);port.rotation.x=Math.PI/2;port.position.y=.30;tube.add(port);
    this.opticalPortal=port;
    this.diagnosticRay=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,-5.5),new THREE.Vector3(.72,0,4.45),new THREE.Vector3(0,0,-1.7),new THREE.Vector3(0,0,4.04),new THREE.Vector3(0,.30,4.04),new THREE.Vector3(0,.30,4.95)]),new THREE.LineBasicMaterial({color:0x51cabf}));
    this.diagnosticRay.visible=false;this.diagnosticRay.userData.noCollide=true;tube.add(this.diagnosticRay);
    this.collider={type:'cyl',a:new THREE.Vector3(),b:new THREE.Vector3(),r:3.65,radius:3.65,name:'external telescope OTA',opticalAssembly:true,dynamic:true,pivot:new THREE.Vector3(...L.pivot),omega:new THREE.Vector3(),velocity:new THREE.Vector3()};
    ctx.station.colliders.push(this.collider);
    const contactBox=(parent,center,halfSize,name)=>{const frame=this._frameFor(parent),c={type:'box',center:new THREE.Vector3(),halfSize:new THREE.Vector3(...halfSize),quaternion:new THREE.Quaternion(),name,dynamic:frame!=='fixed',pivot:new THREE.Vector3(...L.pivot),omega:new THREE.Vector3(),velocity:new THREE.Vector3(),opticalAssembly:true};if(parent.isMesh)parent.userData.noBatch=true;ctx.station.colliders.push(c);this.extraColliders.push(c);this._collisionParts.push({parent,frame,center:new THREE.Vector3(...center),collider:c});};
    this._contactBox=contactBox;
    for(const sx of [-1,1])contactBox(tube,[sx*3.86,-1.8,3.4],[.15,.8,1.3],'external telescope radiator');
    const solarContact={type:'capsule',a:new THREE.Vector3(),b:new THREE.Vector3(),radius:.34,name:'external telescope solar entrance',dynamic:true,pivot:new THREE.Vector3(...L.pivot),omega:new THREE.Vector3(),velocity:new THREE.Vector3(),opticalAssembly:true};ctx.station.colliders.push(solarContact);this.extraColliders.push(solarContact);this._collisionParts.push({parent:tube,frame:'elevation',a:new THREE.Vector3(2.1,0,-5.99),b:new THREE.Vector3(2.1,0,-5.58),collider:solarContact});
    this._stationInverse=new THREE.Matrix4();this._partMatrix=new THREE.Matrix4();this._previousQuaternion=new THREE.Quaternion();this._lastPosition=new THREE.Vector3();this._occlusionRay=new THREE.Ray();this._localRay=new THREE.Ray();this._occlusionBox=new THREE.Box3();this._colliderInverse=new THREE.Matrix4();this._unit=new THREE.Vector3(1,1,1);
    this._buildFunctionalHardware({metal,white,dark,foil,carbon,mirror,box,cyl,ring,rod});
    // Lathe endpoint normals can retain the unnormalised closing-profile edge length.
    this.group.traverse(o=>{if(o.isMesh)o.geometry.normalizeNormals();});
    this.group.userData.limitations='Fictional six-metre moving crew observatory. Complete moving capsule shares yaw/pitch. Approximate optical response; no stationary coudé train or flight-qualified thermal/structural claim.';
    this.update(0);
    this.secondary.userData.animated=true;this.primary.userData.noBatch=true;this.foldMirror.userData.noBatch=true;this.relayMirror.userData.noBatch=true;this.opticalPortal.userData.noBatch=true;
    this.cover.name='MainApertureCover';this.cover.userData.animated=true;
    this.solarPort.name='SolarEntranceStop';this.solarPort.userData.animated=true;
    this.batching=ctx.observatoryBatching===false?null:batchStatic(this.group,()=>{});
  }
  _frameFor(parent) {
    for(let p=parent;p;p=p.parent){if(p===this.elevation)return 'elevation';if(p===this.azimuth)return 'azimuth';}
    return 'fixed';
  }
  _buildFunctionalHardware({metal,white,dark,foil,carbon,mirror,box,cyl,ring,rod}) {
    const tube=this.opticalTube,detail=this.functionalDetail;
    const add=(category,n=1)=>{detail.added[category]=(detail.added[category]||0)+n;};
    const tag=(mesh,name)=>{mesh.name=name;return mesh;};
    const plate=(parent,p,size,mat,name,contact=false)=>{
      const mesh=tag(box(parent,p,size,mat),name);add(name);detail.closedAssemblies++;
      if(contact)this._contactBox(mesh,[0,0,0],size.map(x=>x*.5),name);return mesh;
    };
    const bolts=(parent,r,z,count,mat=metal,axis='z',center=[0,0,0])=>{
      for(let i=0;i<count;i++){
        const a=i*Math.PI*2/count,c=Math.cos(a),s=Math.sin(a),p=axis==='x'?[center[0]+z,center[1]+r*c,center[2]+r*s]:axis==='y'?[center[0]+r*c,center[1]+z,center[2]+r*s]:[center[0]+r*c,center[1]+r*s,center[2]+z];
        cyl(parent,p,.024,.018,mat,axis);add('captiveBearingFasteners');
      }
    };
    const hollow=(parent,p,ri,ro,length,mat,axis='z',name='closedAnnularHousing')=>{
      const shape=[[ri,-length/2],[ro,-length/2],[ro,length/2],[ri,length/2],[ri,-length/2]].map(p=>new THREE.Vector2(...p));
      const mesh=tag(new THREE.Mesh(new THREE.LatheGeometry(shape,48),mat),name);mesh.position.fromArray(p);
      if(axis==='z')mesh.rotation.x=Math.PI/2;else if(axis==='x')mesh.rotation.z=Math.PI/2;
      mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);add(name);detail.closedAssemblies++;return mesh;
    };
    // Closed foil blankets sit on the real tube; seam battens and retention tabs carry their edges.
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a),r=3.615;
      const seam=plate(tube,[c*r,s*r,-.25],[.028,.06,9.9],metal,'MLIlongitudinalSeam');seam.rotation.z=a;
      for(const z of [-4.8,-3.0,-1.0,1.0,3.0,4.45]){
        const tab=plate(tube,[c*3.635,s*3.635,z],[.045,.13,.10],white,'MLIretentionTab');tab.rotation.z=a;detail.attachmentInterfaces++;
      }
    }
    // The aft cell carries individual support whiffletrees and actuator cartridges.
    hollow(tube,[0,0,4.68],2.96,3.42,.14,dark,'z','primaryMirrorCell');
    for(let i=0;i<18;i++){
      const a=i*Math.PI/9,c=Math.cos(a),s=Math.sin(a);
      cyl(tube,[2.72*c,2.72*s,4.67],.105,.18,metal);add('primarySupportActuator');
      plate(tube,[2.72*c,2.72*s,4.79],[.20,.20,.055],dark,'primaryActuatorConnector');
      if(i%3===0){rod(tube,[2.72*c,2.72*s,4.72],[3.18*c,3.18*s,4.72],.035,metal);add('mirrorWhiffletreeLink');}
    }
    // Six electronics cassettes have supported lids, connector blocks and conducted heat paths.
    for(let i=0;i<6;i++){
      const a=(i+.5)*Math.PI/3,c=Math.cos(a),s=Math.sin(a),housing=plate(tube,[3.61*c,3.61*s,2.6],[.22,.60,1.28],white,'OTAelectronicsCassette',true);housing.rotation.z=a;
      const lid=plate(tube,[3.74*c,3.74*s,2.6],[.035,.54,1.20],foil,'electronicsThermalBlanket');lid.rotation.z=a;
      for(const dz of [-.44,.44]){
        const connector=plate(tube,[3.76*c,3.76*s,2.6+dz],[.045,.16,.12],dark,'sealedElectricalConnector');connector.rotation.z=a;
      }
      const bracket=plate(tube,[3.57*c,3.57*s,2.6],[.12,.67,1.40],metal,'electronicsMountingSaddle');bracket.rotation.z=a;detail.attachmentInterfaces++;
    }
    for(const sx of [-1,1]){
      for(const z of [2.35,4.45])rod(tube,[sx*3.48,-1.7,z],[sx*3.83,-1.7,z],.045,metal);
      add('radiatorMountingBracket',2);
      const line=[sx*3.5,-1.8,2.3],end=[sx*3.76,-1.8,2.3];rod(tube,line,end,.025,dark);add('radiatorHeatPipe');
    }
    // Actual secondary support includes trim cartridges and a symmetric spider; no free-floating pods.
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3,c=Math.cos(a),s=Math.sin(a);
      cyl(tube,[c*.48,s*.48,-1.48],.07,.22,metal);add('secondaryTrimActuator');
      rod(tube,[c*.48,s*.48,-1.42],[c*.70,s*.70,-1.72],.018,dark);add('secondaryFlexure');
    }
    // Focus rods, filter motor and actual rear pressure feed-through are all ahead of cabin z=4.95.
    cyl(tube,[-.22,.3,4.37],.035,.28,metal);add('focusLeadScrew');
    for(const z of [4.23,4.51])plate(tube,[-.22,.3,z],[.11,.15,.05],dark,'focusEndBearing');
    plate(tube,[-.84,.30,4.72],[.28,.31,.035],white,'filterMotorServiceLid');add('filterIndexSensor',3);
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3;cyl(this.filterWheel,[.39*Math.cos(a),.39*Math.sin(a),.035],.022,.025,metal);}
    bolts(tube,.29,4.91,12,metal,'z',[0,.3,0]);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,c=Math.cos(a),s=Math.sin(a);
      plate(tube,[c*3.27,s*3.27,-5.42],[.15,.15,.30],dark,'coverHingeActuator');
      rod(tube,[c*3.25,s*3.25,-5.50],[c*3.03,s*3.03,-5.67],.022,metal);detail.attachmentInterfaces++;
    }
    // Twelve serviceable rear-cell covers reveal an assembled mirror support rather than a
    // featureless disc. Each returned cover has captive latches, local ribs and wired actuators.
    // This face is inside the pressure cabin: use matte service coatings and the cabin's
    // reflection environment, not white exterior MLI reflecting the unobstructed Earth.
    const cabinEnv=this.ctx.station.interior?.mats?.env||null;
    const rearPaint=new THREE.MeshStandardMaterial({name:'Cabin rear-cell matte coating',color:0x89948f,metalness:.08,roughness:.78,envMap:cabinEnv,envMapIntensity:.65});
    const rearMetal=new THREE.MeshStandardMaterial({name:'Cabin rear-cell satin metal',color:0x727e82,metalness:.65,roughness:.58,envMap:cabinEnv,envMapIntensity:.65});
    patchSurfaceMicroDetail(rearPaint,this.ctx.textures?.surfaceDetail?.('paint'));
    patchSurfaceMicroDetail(rearMetal,this.ctx.textures?.surfaceDetail?.('metal'));
    for(const m of [rearPaint,rearMetal])m.userData.interior=true;
    this.ctx.events?.on?.('ready',()=>{
      // Interior PMREM is loaded asynchronously after construction of the external rig.
      const env=this.ctx.station.interior?.mats?.env;
      if(env)for(const m of [rearPaint,rearMetal]){m.envMap=env;m.needsUpdate=true;}
    });
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,lo=a+.022,hi=a+Math.PI/6-.022,shape=new THREE.Shape();
      shape.moveTo(.65*Math.cos(lo),.65*Math.sin(lo));shape.lineTo(3.28*Math.cos(lo),3.28*Math.sin(lo));
      shape.absarc(0,0,3.28,lo,hi,false);shape.lineTo(.65*Math.cos(hi),.65*Math.sin(hi));shape.absarc(0,0,.65,hi,lo,true);
      const cover=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:true,bevelSize:.012,bevelThickness:.008,bevelSegments:2,curveSegments:16}),i%3===0?rearPaint:rearMetal);
      cover.position.z=4.93;cover.name='Returned primary-cell maintenance cover';cover.castShadow=true;cover.receiveShadow=true;tube.add(cover);add('primaryCellServiceCover');detail.closedAssemblies++;
      const c=Math.cos(a+Math.PI/12),s=Math.sin(a+Math.PI/12);
      for(const r of [.83,1.95,3.12]){
        cyl(tube,[r*c,r*s,5.00],.032,.028,dark);cyl(tube,[r*c,r*s,5.019],.018,.012,metal);add('captiveCoverLatch');
      }
      rod(tube,[.92*c,.92*s,5.014],[2.90*c,2.90*s,5.014],.023,dark);add('rearCellCoverStiffener');
      const mount=plate(tube,[2.45*c,2.45*s,5.04],[.17,.24,.12],dark,'mirrorCellServiceConnector');mount.rotation.z=a+Math.PI/12;
      rod(tube,[2.45*c,2.45*s,5.11],[1.30*c,1.30*s,5.11],.011,dark,'Captured service harness');
      for(const r of [1.5,2,2.4]){const clamp=plate(tube,[r*c,r*s,5.12],[.07,.035,.025],metal,'serviceHarnessClamp');clamp.rotation.z=a+Math.PI/12;}
    }
    // External fine-guidance heads and their rigid metrology bench, thermal straps and connector backs.
    for(const a of [.2,2.3,4.4]){
      const c=Math.cos(a),s=Math.sin(a),p=[3.78*c,3.78*s,-2.2];
      const shoe=plate(tube,[3.56*c,3.56*s,-2.2],[.25,.62,1.2],metal,'fineGuidanceKinematicSaddle',true);shoe.rotation.z=a;
      const head=plate(tube,p,[.35,.46,.92],dark,'fineGuidanceCameraHousing',true);head.rotation.z=a;
      hollow(tube,[p[0],p[1],-2.88],.115,.16,.44,dark,'z','fineGuidanceStrayLightBaffle');
      cyl(tube,[p[0],p[1],-2.69],.113,.018,mirror);add('fineGuidanceFrontOptic');
      for(const dz of [-.33,.33]){rod(tube,[p[0],p[1],-2.2+dz],[3.60*c,3.60*s,-2.2+dz],.025,metal);detail.attachmentInterfaces++;}
      for(let j=0;j<5;j++){const fin=plate(tube,[(3.98+j*.018)*c,(3.98+j*.018)*s,-2.2],[.012,.39,.65],metal,'fineGuidanceHeatSink');fin.rotation.z=a;}
      const back=plate(tube,[p[0],p[1],-1.70],[.30,.35,.06],white,'fineGuidanceConnectorBack');back.rotation.z=a;
      rod(tube,[p[0],p[1],-1.66],[3.68*c,3.68*s,-.6],.015,dark);add('fineGuidanceCapturedCable');
    }
    // Threaded focus screw and bellows provide legible mechanical travel at close range.
    const thread=[];for(let i=0;i<=320;i++){const a=i*Math.PI/8;thread.push(new THREE.Vector3(-.22+.039*Math.cos(a),.30+.039*Math.sin(a),4.25+i*.24/320));}
    const screw=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(thread),320,.003,5,false),metal);screw.name='Focus lead-screw thread';tube.add(screw);add('focusThreadedDrive');
    for(let i=0;i<12;i++)ring(this.focusCarriage,[0,0,-.10+i*.012],.16,.005,dark);add('focusDustBellows',12);
    this.group.userData.functionalDetail=detail;
  }
  update(dt) {
    const d=this.drive;this.azimuth.rotation.y=d.actualAz;this.elevation.rotation.x=d.actualEl;
    const mechanisms=d.mechanisms;
    this.cover.visible=true;this.solarPort.visible=true;
    const angle=(1-mechanisms.cover.position)*Math.PI/2;
    for(const petal of this.coverPetals)petal.pivot.quaternion.setFromAxisAngle(petal.axis,angle);
    this.solarShutter.position.x=.62*mechanisms.solarStop.position;
    this.filterWheel.rotation.z=mechanisms.filter.position;
    this.internalShutter.position.x=.60*mechanisms.shutter.position;
    this.secondary.position.z=-1.7;this.focusCarriage.position.z=4.40+(d.actualFocusMm||0)*.001;
    this.secondary.rotation.x=Math.PI/2+(d.actualMirrorXArcsec||0)*Math.PI/648000;this.secondary.rotation.y=(d.actualMirrorYArcsec||0)*Math.PI/648000;
    const c=this.collider;c.a.set(0,0,-5.55+L.tubeOffsetZ).applyQuaternion(this.ctx.observatory.gondola.quaternion).add(c.pivot);c.b.set(0,0,4.75+L.tubeOffsetZ).applyQuaternion(this.ctx.observatory.gondola.quaternion).add(c.pivot);
    c.omega.set((d.elVelocity||0)*Math.cos(d.actualAz), d.azVelocity||0, -(d.elVelocity||0)*Math.sin(d.actualAz));c.velocity.set(0,0,0);this._previousQuaternion.copy(d.quaternion);c.omega.applyQuaternion(this.ctx.observatory.gondola.baseQuaternion);
    this.group.updateWorldMatrix(true,true);this._stationInverse.copy(this.ctx.stationRoot.matrixWorld).invert();
    for(const part of this._collisionParts){
      const pc=part.collider;this._partMatrix.multiplyMatrices(this._stationInverse,part.parent.matrixWorld);
      if(pc.type==='box'){pc.center.copy(part.center).applyMatrix4(this._partMatrix);pc.quaternion.setFromRotationMatrix(this._partMatrix);}
      else{pc.a.copy(part.a).applyMatrix4(this._partMatrix);pc.b.copy(part.b).applyMatrix4(this._partMatrix);}
      if(!pc.dynamic)pc.omega.set(0,0,0);else if(part.frame==='azimuth')pc.omega.set(0,d.azVelocity||0,0);else pc.omega.copy(c.omega);pc.velocity.set(0,0,0);
    }void dt;
  }
  aperture(out) {return out.set(this.drive.optics.solarApertureActive?2.1:0,0,(this.drive.optics.solarApertureActive?-5.99:-5.72)+L.tubeOffsetZ).applyQuaternion(this.ctx.observatory.gondola.quaternion).add(this.collider.pivot);}
  /** Ray-cast a bounded set of analytic station envelopes, ignoring the optical assembly itself. */
  blocked(direction) {
    this.aperture(v);
    const ray=this._occlusionRay;ray.origin.copy(v);ray.direction.copy(direction);
    for(const c of this.ctx.station.colliders) {
      if(c===this.collider||c.opticalAssembly||c.name?.startsWith('observatory support'))continue;
      if(c.type==='sphere') {
        w.subVectors(c.center,v);const t=w.dot(direction);
        if(t>.08&&w.lengthSq()-t*t<c.radius*c.radius)return true;
      }else if(c.type==='capsule'||c.type==='cyl') {
        // Analytic closest distance catches thin struts between sample positions.
        if(ray.distanceSqToSegment(c.a,c.b,w,this._lastPosition)<(c.radius||c.r)**2&&w.distanceToSquared(v)>.0064)return true;
      }else if(c.type==='box') {
        this._colliderInverse.compose(c.center,c.quaternion,this._unit).invert();this._localRay.copy(ray).applyMatrix4(this._colliderInverse);
        this._occlusionBox.min.copy(c.halfSize).negate();this._occlusionBox.max.copy(c.halfSize);
        if(this._localRay.intersectBox(this._occlusionBox,w)&&w.distanceToSquared(this._localRay.origin)>.0064)return true;
      }
    }
    return false;
  }
}
