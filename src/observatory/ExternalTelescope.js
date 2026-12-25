import * as THREE from 'three';
import { OBSERVATORY_LAYOUT as L } from '../station/ObservatoryLayout.js';
import { batchStatic } from '../core/StaticBatcher.js';
import { cloneMaterial } from '../core/Materials.js';

const v=new THREE.Vector3(),w=new THREE.Vector3(),q=new THREE.Quaternion();
const Y=new THREE.Vector3(0,1,0),X=new THREE.Vector3(1,0,0);

/** Fictional six-metre station observatory. All moving surfaces use the actual mount attitude. */
export class ExternalTelescope {
  constructor(ctx,drive) {
    this.ctx=ctx;this.drive=drive;this.extraColliders=[];this._collisionParts=[];
    this.group=new THREE.Group();this.group.name='ExternalCoudeTelescope';ctx.stationRoot.add(this.group);
    this.pivot=new THREE.Group();this.pivot.position.fromArray(L.gimbal);this.group.add(this.pivot);
    const metal=cloneMaterial(ctx.materials.get('metalMachined')),white=cloneMaterial(ctx.materials.get('hullWhite'));
    const dark=cloneMaterial(ctx.materials.get('metalDark')),foil=cloneMaterial(ctx.materials.get('mliBlack'));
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
      if(r>=.05){const c={type:'capsule',a:new THREE.Vector3(),b:new THREE.Vector3(),radius:r,name:'external telescope structural member',dynamic:parent!==this.group,pivot:new THREE.Vector3(...L.gimbal),omega:new THREE.Vector3(),opticalAssembly:true};ctx.station.colliders.push(c);this.extraColliders.push(c);this._collisionParts.push({parent,a:new THREE.Vector3(...a),b:new THREE.Vector3(...b),collider:c});}
      return m;};
    // The fixed truss skirts the complete 6.61 m swept envelope, then meets the low azimuth bearing.
    // Connecting the pressure vessel directly to the OTA pivot would run struts through the moving tube.
    for(const sx of [-1,1]) {
      rod(this.group,[17.5+sx*2.4,-8,-14.15],[17.5+sx*2.65,-15.8,-14.15],.12,metal);
      rod(this.group,[17.5+sx*2.65,-15.8,-14.15],[17.5+sx*.9,-15.8,-23],.12,metal);
      rod(this.group,[17.5+sx*.9,-15.8,-23],[17.5+sx*.9,-15.2,-23],.12,metal);
      rod(this.group,[17.5+sx*2.65,-15.8,-14.15],[17.5-sx*.9,-15.8,-23],.055,dark);
    }
    box(this.pivot,[0,-7.5,0],[3,.35,2.2],white);
    cyl(this.pivot,[0,-7.2,0],1.35,.50,metal,'y');ring(this.pivot,[0,-6.92,0],1.18,.07,dark,'y');
    this.azimuth=new THREE.Group();this.azimuth.name='AzimuthStage';this.azimuth.userData.animated=true;this.pivot.add(this.azimuth);
    // Azimuth stage, paired elevation trunnions and torque motor housings.
    for(const sx of [-1,1]) {
      box(this.azimuth,[sx*4.5,0,0],[.35,1.4,2.1],white);
      rod(this.azimuth,[0,-6.90,0],[sx*4.5,-6.90,0],.22,metal);
      rod(this.azimuth,[sx*4.5,-6.90,0],[sx*4.5,0,0],.22,metal);
      cyl(this.azimuth,[sx*4.15,0,0],.64,.95,metal,'x');ring(this.azimuth,[sx*4.75,0,0],.55,.065,dark,'x');
      box(this.azimuth,[sx*4.55,.67,.75],[.40,.45,.58],dark);
    }
    this.elevation=new THREE.Group();this.elevation.name='ElevationStage';this.elevation.userData.animated=true;this.azimuth.add(this.elevation);
    const tube=this.elevation;
    // Open forward baffle with a real bore, closed outer/inner skins and rolled ends.
    const profile=[[3.12,-5.55],[3.60,-5.55],[3.60,4.75],[3.13,4.75],[3.13,-5.55]].map(([r,z])=>new THREE.Vector2(r,z));
    const skin=new THREE.Mesh(new THREE.LatheGeometry(profile,64),white);skin.rotation.x=Math.PI/2;tube.add(skin);skin.castShadow=true;skin.receiveShadow=true;
    for(const z of [-5.50,-3.9,-2.1,0,2.1,4.7])ring(tube,[0,0,z],3.61,.055,metal);
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8,x=Math.cos(a),y=Math.sin(a);
      rod(tube,[x*3.61,y*3.61,-5.45],[x*3.61,y*3.61,4.65],.028,dark);
      if(i%2===0){const panel=box(tube,[x*3.63,y*3.63,.9],[.035,1.18,3.45],foil);panel.rotation.z=a;}
    }
    // The two entrance knife-edge rings leave room for the inward-folded cover. A 65-mm
    // round hoop at the first station clipped the actual petal skin by almost 48 mm.
    this.coverBaffleClearances=[{z:-4.8,r:3.123,t:.012},{z:-3.35,r:3.123,t:.012},{z:-1.9,r:3.12,t:.065}];
    for(const b of this.coverBaffleClearances)ring(tube,[0,0,b.z],b.r,b.t,carbon);
    cyl(tube,[0,0,4.8],3.5,.34,foil);
    const primaryProfile=[];for(let i=0;i<=24;i++){const r=.56+(3-.56)*i/24;primaryProfile.push(new THREE.Vector2(r,4.48-r*r/48));}
    for(let i=24;i>=0;i--){const r=.56+(3-.56)*i/24;primaryProfile.push(new THREE.Vector2(r,4.60-r*r/48));}primaryProfile.push(primaryProfile[0].clone());
    this.primary=new THREE.Mesh(new THREE.LatheGeometry(primaryProfile,64),mirror);this.primary.rotation.x=Math.PI/2;tube.add(this.primary);
    const baffleProfile=[[.48,4.3],[.56,4.3],[.56,5.25],[.48,5.25],[.48,4.3]].map(p=>new THREE.Vector2(...p));
    const baffle=new THREE.Mesh(new THREE.LatheGeometry(baffleProfile,32),carbon);baffle.rotation.x=Math.PI/2;tube.add(baffle);
    // Place the secondary/spider aft of the complete inward cover sweep (-5.67..-2.64 m).
    this.secondary=cyl(tube,[0,0,-1.7],.58,.22,mirror);
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3;rod(tube,[0,0,-1.58],[3.08*Math.cos(a),3.08*Math.sin(a),-1.9],.045,carbon);}
    // Back-end metrology/focus actuator, relay enclosure and heat rejection panels.
    cyl(tube,[0,0,5.13],.85,.82,dark);cyl(tube,[0,0,5.46],.38,.25,metal);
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
    // Fixed coudé conduit through mount axes and pressure-window feed-through; no beam through an open hull.
    rod(this.group,[17.5,-7.7,-14.35],[20.15,-7.7,-14.35],.14,dark);
    rod(this.group,[20.15,-7.7,-14.35],[20.15,-15.2,-14.35],.14,dark);
    rod(this.group,[20.15,-15.2,-14.35],[20.15,-15.2,-23],.14,dark);
    rod(this.group,[20.15,-15.2,-23],[17.5,-15.2,-23],.14,dark);
    rod(this.azimuth,[0,-7.2,0],[-4.5,-7.2,0],.14,dark);
    rod(this.azimuth,[-4.5,-7.2,0],[-4.5,0,0],.14,dark);
    rod(tube,[-3.83,0,0],[-3.83,0,5.46],.10,dark);
    rod(tube,[-3.83,0,5.46],[0,0,5.46],.10,dark);
    // The fold belongs to the moving relay enclosure, not an unsupported stationary point
    // inside the swept OTA. Its normal reflects the axial +Z return into the -X relay dogleg.
    this.focusCarriage=new THREE.Group();this.focusCarriage.name='FocalPlaneCarriage';this.focusCarriage.userData.animated=true;this.focusCarriage.position.set(0,0,5.46);tube.add(this.focusCarriage);
    this.foldMirror=cyl(this.focusCarriage,[0,0,0],.22,.04,mirror,'y');this.foldMirror.quaternion.setFromUnitVectors(Y,new THREE.Vector3(1,0,1).normalize());
    for(const sx of [-1,1])rod(tube,[sx*.25,0,5.30],[sx*.25,0,5.64],.018,metal);
    this.filterWheel=new THREE.Group();this.filterWheel.position.set(-.28,0,5.3);this.filterWheel.name='OpticalFilterWheel';this.filterWheel.userData.animated=true;tube.add(this.filterWheel);
    const wheelShape=new THREE.Shape();wheelShape.absarc(0,0,.43,0,Math.PI*2,false);
    const filterGlass=new THREE.MeshStandardMaterial({color:0x577a85,metalness:.05,roughness:.08,transparent:true,opacity:.35});
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3,x=.28*Math.cos(a),y=.28*Math.sin(a),hole=new THREE.Path();hole.absarc(x,y,.12,0,Math.PI*2,true);wheelShape.holes.push(hole);cyl(this.filterWheel,[x,y,.025],.12,.018,filterGlass);}
    const wheelSkin=new THREE.Mesh(new THREE.ExtrudeGeometry(wheelShape,{depth:.025,bevelEnabled:false,curveSegments:32}),dark);this.filterWheel.add(wheelSkin);
    this.internalShutter=cyl(tube,[0,0,5.45],.23,.025,dark);this.internalShutter.name='OpticalTrainShutter';this.internalShutter.userData.animated=true;
    this.diagnosticRay=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,-5.5),new THREE.Vector3(0,0,4.4),new THREE.Vector3(0,0,-1.7),new THREE.Vector3(0,0,5.46),new THREE.Vector3(-3.83,0,5.46)]),new THREE.LineBasicMaterial({color:0x51cabf}));
    this.diagnosticRay.visible=false;tube.add(this.diagnosticRay);
    this.collider={type:'cyl',a:new THREE.Vector3(),b:new THREE.Vector3(),r:3.65,radius:3.65,name:'external telescope OTA',dynamic:true,pivot:new THREE.Vector3(...L.gimbal),omega:new THREE.Vector3()};
    ctx.station.colliders.push(this.collider);
    const contactBox=(parent,center,halfSize,name)=>{const c={type:'box',center:new THREE.Vector3(),halfSize:new THREE.Vector3(...halfSize),quaternion:new THREE.Quaternion(),name,dynamic:parent!==this.pivot,pivot:new THREE.Vector3(...L.gimbal),omega:new THREE.Vector3(),opticalAssembly:true};ctx.station.colliders.push(c);this.extraColliders.push(c);this._collisionParts.push({parent,center:new THREE.Vector3(...center),collider:c});};
    for(const sx of [-1,1]){contactBox(tube,[sx*3.86,-1.8,3.4],[.15,.8,1.3],'external telescope radiator');contactBox(this.azimuth,[sx*4.5,0,0],[.175,.7,1.05],'external telescope trunnion housing');}
    contactBox(this.pivot,[0,-7.5,0],[1.5,.175,1.1],'external telescope fixed bearing');
    const solarContact={type:'capsule',a:new THREE.Vector3(),b:new THREE.Vector3(),radius:.34,name:'external telescope solar entrance',dynamic:true,pivot:new THREE.Vector3(...L.gimbal),omega:new THREE.Vector3(),opticalAssembly:true};ctx.station.colliders.push(solarContact);this.extraColliders.push(solarContact);this._collisionParts.push({parent:tube,a:new THREE.Vector3(2.1,0,-5.99),b:new THREE.Vector3(2.1,0,-5.58),collider:solarContact});
    this._stationInverse=new THREE.Matrix4();this._partMatrix=new THREE.Matrix4();this._previousQuaternion=new THREE.Quaternion();this._lastPosition=new THREE.Vector3();this._occlusionRay=new THREE.Ray();this._localRay=new THREE.Ray();this._occlusionBox=new THREE.Box3();this._colliderInverse=new THREE.Matrix4();this._unit=new THREE.Vector3(1,1,1);
    // Lathe endpoint normals can retain the unnormalised closing-profile edge length.
    this.group.traverse(o=>{if(o.isMesh)o.geometry.normalizeNormals();});
    this.group.userData.limitations='Fictional six-metre coudé telescope. Approximate optical response; dynamic ray/collision acceptance required.';
    this.update(0);
    this.secondary.userData.animated=true;this.primary.userData.noBatch=true;this.foldMirror.userData.noBatch=true;
    this.cover.name='MainApertureCover';this.cover.userData.animated=true;
    this.solarPort.name='SolarEntranceStop';this.solarPort.userData.animated=true;
    this.batching=batchStatic(this.group,()=>{});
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
    this.secondary.position.z=-1.7;this.focusCarriage.position.z=5.46+(d.actualFocusMm||0)*.001;
    this.secondary.rotation.x=Math.PI/2+(d.actualMirrorXArcsec||0)*Math.PI/648000;this.secondary.rotation.y=(d.actualMirrorYArcsec||0)*Math.PI/648000;
    const c=this.collider;c.a.set(0,0,-5.55).applyQuaternion(d.quaternion).add(c.pivot);c.b.set(0,0,5.55).applyQuaternion(d.quaternion).add(c.pivot);
    c.omega.set(d.elVelocity*Math.cos(d.actualAz), d.azVelocity, -d.elVelocity*Math.sin(d.actualAz));this._previousQuaternion.copy(d.quaternion);
    this.group.updateWorldMatrix(true,true);this._stationInverse.copy(this.ctx.stationRoot.matrixWorld).invert();
    for(const part of this._collisionParts){
      const pc=part.collider;this._partMatrix.multiplyMatrices(this._stationInverse,part.parent.matrixWorld);
      if(pc.type==='box'){pc.center.copy(part.center).applyMatrix4(this._partMatrix);pc.quaternion.setFromRotationMatrix(this._partMatrix);}
      else{pc.a.copy(part.a).applyMatrix4(this._partMatrix);pc.b.copy(part.b).applyMatrix4(this._partMatrix);}
      if(!pc.dynamic)pc.omega.set(0,0,0);else if(part.parent===this.azimuth)pc.omega.set(0,d.azVelocity,0);else pc.omega.copy(c.omega);
    }void dt;
  }
  aperture(out) {return out.set(this.drive.optics.solarApertureActive?2.1:0,0,this.drive.optics.solarApertureActive?-5.99:-5.72).applyQuaternion(this.drive.quaternion).add(this.collider.pivot);}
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
