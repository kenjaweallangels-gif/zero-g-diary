import * as T from 'three';
import {BoundedActuator} from '../observatory/BoundedActuator.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {cloneMaterial} from '../core/Materials.js';

const Cylinder=T.ExactCylinderGeometry||T.CylinderGeometry;
export const PILOT_BUCKLE=Object.freeze({
 count:5,angle0:54*Math.PI/180,hubApothemM:.027,
 socketInnerM:.027,socketOuterM:.055,socketHalfWidthM:.012,
 slotHalfWidthM:.009,slotHalfDepthM:.0015,plateM:.002,
 tongueInnerM:.030,tongueOuterM:.087,tongueHalfWidthM:.008,tongueM:.002,
 pinRadiusM:.0018,boreRadiusM:.0021,pinAtM:.044,pinLengthM:.014,
 pinReleaseM:.012,tongueReleaseM:.038,webbingAtM:.076,webbingWidthM:.040,
});
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const rectangular=(x0,x1,y0,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
function plate(points,holes,depth){
 const shape=new T.Shape(points.map(p=>new T.Vector2(...p)));
 for(const hole of holes){const path=new T.Path();if(hole.radius)path.absarc(hole.x,hole.y,hole.radius,0,Math.PI*2,true);else{const p=hole.points;path.moveTo(...p[0]);for(let i=1;i<p.length;i++)path.lineTo(...p[i]);path.closePath();}shape.holes.push(path);}
 const g=new T.ExtrudeGeometry(shape,{depth,steps:1,curveSegments:32,bevelEnabled:false});g.translate(0,0,-depth/2);return g;
}

/** Authored five-way pull-yoke buckle, not a reconstruction or certified crew
 * restraint. NASA Orion Crew Systems motivates five-point restraint only.
 * The same finite mechanical coordinates drive every tongue/pin and its meshes.
 * Hand forces, spring work, friction, strap loads and faulted/absent tongues need
 * separate models; this mechanism does not assert that the player is restrained. */
export class PilotRestraintBuckle{
 constructor(){
  const d=PILOT_BUCKLE;this.pin=new BoundedActuator(0,0,d.pinReleaseM,.012,.06);this.tongue=new BoundedActuator(0,0,d.tongueReleaseM,.040,.12);this.phase='latched';this.goal='latched';this.time=0;
 }
 get captured(){return this.phase==='latched'&&this.pin.position===0&&this.pin.velocity===0&&this.tongue.position===0&&this.tongue.velocity===0;}
 requestRelease(){if(this.goal==='released')return false;this.goal='released';this.phase='releasingPins';this.tongue.command(this.tongue.position);this.pin.command(PILOT_BUCKLE.pinReleaseM);return true;}
 requestCapture(){if(this.goal==='latched')return false;this.goal='latched';this.phase='insertingTongues';this.pin.command(PILOT_BUCKLE.pinReleaseM);this.tongue.command(0);return true;}
 _settled(a){if(Math.abs(a.position-a.target)<1e-7&&Math.abs(a.velocity)<1e-6){a.position=a.target;a.velocity=0;a.moving=false;return true;}return false;}
 step(dt){
  if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Buckle needs a finite physical interval within one second');
  let left=dt;while(left>0){const h=Math.min(left,1/240);left-=h;this.time+=h;
   if(this.phase==='releasingPins'){
    // Reversal may still have tongue speed. It must finish stopping/reinserting
    // with pins clear; never drive a pin into a tongue that is sliding radially.
    this.pin.step(h);if(this._settled(this.pin)){this.tongue.command(PILOT_BUCKLE.tongueReleaseM);this.phase='releasingTongues';}
   }else if(this.phase==='releasingTongues'){
    this.tongue.step(h);if(this._settled(this.tongue))this.phase='released';
   }else if(this.phase==='insertingTongues'){
    this.pin.step(h);if(!this._settled(this.pin))continue;
    this.tongue.step(h);if(this._settled(this.tongue)){this.pin.command(0);this.phase='insertingPins';}
   }else if(this.phase==='insertingPins'){
    this.pin.step(h);if(this._settled(this.pin))this.phase='latched';
   }
  }
 }
}

/** Closed skins, real open slots/bores, five removable tongues and a mechanically
 * connected common pull yoke. No per-update geometry rebuild or allocations.
 * Socket boxes are conservative body guards, not pin/tongue contact solvers. */
export function createPilotRestraintBuckle(model,{metal=null,grip=null,batch=true}={}){
 if(!(model instanceof PilotRestraintBuckle))throw new TypeError('A five-way buckle mechanism is required');
 const d=PILOT_BUCKLE,group=new T.Group(),yoke=new T.Group(),sockets=[],tongues=[],pins=[],geometries=new Set(),owned=[];group.name='PilotFiveWayBuckle';group.add(yoke);yoke.name='CommonPullYoke';
 if(!metal){metal=new T.MeshStandardMaterial({name:'Prototype restraint buckle metal',color:0x879295,roughness:.40,metalness:1});owned.push(metal);}
 if(!grip){grip=new T.MeshStandardMaterial({name:'Prototype release grip dielectric',color:0xbb3e27,roughness:.65,metalness:0});owned.push(grip);}
 const add=(parent,name,g,material=metal,position=null)=>{const mesh=new T.Mesh(g,material);mesh.name=name;if(position)mesh.position.copy(position);parent.add(mesh);geometries.add(g);return mesh;};
 const hub=[];for(let i=0;i<5;i++){const a=d.angle0+(i+.5)*2*Math.PI/5,r=d.hubApothemM/Math.cos(Math.PI/5);hub.push([r*Math.cos(a),r*Math.sin(a)]);}
 add(group,'closed-pentagonal-backbone',plate(hub,[],.007));
 const face=plate(rectangular(d.socketInnerM,d.socketOuterM,-d.socketHalfWidthM,d.socketHalfWidthM),[{x:d.pinAtM,y:0,radius:d.boreRadiusM}],d.plateM),wall=new T.BoxGeometry(d.socketOuterM-d.socketInnerM,d.socketHalfWidthM-d.slotHalfWidthM,2*d.slotHalfDepthM),stem=new Cylinder(d.pinRadiusM,d.pinRadiusM,d.pinLengthM,64),head=new Cylinder(.0035,.0035,.002,64);
 stem.rotateX(Math.PI/2);head.rotateX(Math.PI/2);
 const tongueGeometry=plate([[d.tongueInnerM,-d.tongueHalfWidthM],[.056,-d.tongueHalfWidthM],[.065,-.024],[d.tongueOuterM,-.024],[d.tongueOuterM,.024],[.065,.024],[.056,d.tongueHalfWidthM],[d.tongueInnerM,d.tongueHalfWidthM]],
  [{x:d.pinAtM,y:0,radius:d.boreRadiusM},{points:rectangular(d.webbingAtM-.003,d.webbingAtM+.003,-.021,.021)}],d.tongueM);
 // One closed forged spider, not five arms overlapping a separate hub solid.
 // Its radial lands lift the UNDERSIDE of each captured head. Preserve real
 // through-bores and the16mm central circle with disjoint curved root edges.
 const spider=[],spiderHoles=[],hubRadius=.016,halfLand=.0035,beta=Math.asin(halfLand/hubRadius),root=Math.sqrt(hubRadius*hubRadius-halfLand*halfLand);
 for(let i=0;i<5;i++){const a=d.angle0+i*2*Math.PI/5,c=Math.cos(a),s=Math.sin(a);for(const [x,y]of [[root,-halfLand],[.050,-halfLand],[.050,halfLand],[root,halfLand]])spider.push([x*c-y*s,x*s+y*c]);const arc=2*Math.PI/5-2*beta;for(let j=1;j<12;j++){const t=a+beta+arc*j/12;spider.push([hubRadius*Math.cos(t),hubRadius*Math.sin(t)]);}spiderHoles.push({x:d.pinAtM*c,y:d.pinAtM*s,radius:d.boreRadiusM});}
 for(let i=0;i<5;i++){
  const angle=d.angle0+i*2*Math.PI/5,socket=new T.Group(),tongue=new T.Group(),pin=new T.Group();socket.rotation.z=tongue.rotation.z=pin.rotation.z=angle;group.add(socket,tongue,pin);socket.name=`socket:${i}`;tongue.name=`tongue:${i}`;pin.name=`pin:${i}`;
  add(socket,`socket-front:${i}`,face,metal,V(0,0,d.slotHalfDepthM+d.plateM/2));add(socket,`socket-back:${i}`,face,metal,V(0,0,-d.slotHalfDepthM-d.plateM/2));
  for(const side of [-1,1])add(socket,`socket-side:${i}:${side}`,wall,metal,V((d.socketOuterM+d.socketInnerM)/2,side*(d.socketHalfWidthM+d.slotHalfWidthM)/2,0));
  add(tongue,`bored-webbing-tongue:${i}`,tongueGeometry);add(pin,`retention-pin:${i}`,stem,metal,V(d.pinAtM,0,0));add(pin,`retention-head:${i}`,head,metal,V(d.pinAtM,0,.008));
  sockets.push(socket);tongues.push(tongue);pins.push(pin);
 }
 add(yoke,'pull-spider',plate(spider,spiderHoles,.002),metal,V(0,0,.006));
 add(yoke,'recessed-release-grip',new Cylinder(.014,.014,.009,64),grip,V(0,0,.0115)).rotation.x=Math.PI/2;
 // All yoke and pin parts are one rigid translator. Canonicalise their mating
 // surfaces in that common frame before float32 upload, for BOTH the diagnostic
 // parts and production batch. Independently transformed touching faces suffered
 // depth ties at a few pixels even when their metric positions agreed to nm.
 group.updateMatrixWorld(true);
 for(const root of [yoke,...pins]){
  const records=[];root.traverse(m=>{if(m.isMesh)records.push(m);});
  for(const m of records){const g=m.geometry.clone().applyMatrix4(m.matrixWorld);geometries.add(g);m.geometry=g;m.position.set(0,0,0);m.quaternion.identity();m.scale.set(1,1,1);}
  root.traverse(m=>{if(!m.isMesh){m.position.set(0,0,0);m.quaternion.identity();m.scale.set(1,1,1);}});
 }
 // Contact-edge multisamples must choose the same opaque layer in the part
 // control and the batches. Otherwise object-depth sorting changes depth-tie
 // ownership at head/yoke interfaces without changing their metric geometry.
 group.traverse(m=>{if(!m.isMesh)return;m.renderOrder=m.name.startsWith('bored-webbing-tongue')?1:m.name.startsWith('pull-')?2:m.name.startsWith('retention-')?3:m.name==='recessed-release-grip'?4:0;});
 // Keep metric part records for construction audits, then bake the same triangles
 // into fixed/common-translator batches and instance identical tongues. Borrowed plain
 // materials must not share an instanced shader variant.
 let rendered=group,drawYoke=yoke,drawTongues=null;const instances=[],matrix=new T.Matrix4();
 if(batch){
  rendered=new T.Group();rendered.name=group.name;drawYoke=new T.Group();rendered.add(drawYoke);drawYoke.name=yoke.name;group.updateMatrixWorld(true);
  const merge=(root,filter=()=>true)=>{const geos=[],sourceParts=[],inverse=root.matrixWorld.clone().invert();let start=0;root.traverse(m=>{if(!m.isMesh||!filter(m))return;const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,m.matrixWorld));sourceParts.push({name:m.name,start,count:g.attributes.position.count});start+=g.attributes.position.count;geos.push(g);});const merged=mergeGeometries(geos,false);merged.userData.sourceParts=sourceParts;geos.forEach(g=>g.dispose());geometries.add(merged);return merged;};
  const fixed=new T.Group();for(const m of [...group.children])if(m!==yoke&&!tongues.includes(m)&&!pins.includes(m))fixed.add(m);fixed.updateMatrixWorld(true);
  add(rendered,'fixed-sockets-batch',merge(fixed));
  const translator=new T.Group();translator.add(yoke,...pins);translator.updateMatrixWorld(true);
  add(drawYoke,'common-yoke-metal-batch',merge(translator,m=>m.material===metal&&!m.name.startsWith('retention-'))).renderOrder=2;
  add(drawYoke,'common-retention-pins-batch',merge(translator,m=>m.name.startsWith('retention-'))).renderOrder=3;group.add(yoke,...pins);
  const rawGrip=yoke.getObjectByName('recessed-release-grip'),drawGrip=new T.Mesh(rawGrip.geometry,grip);drawGrip.name=rawGrip.name;drawGrip.position.copy(rawGrip.position);drawGrip.quaternion.copy(rawGrip.quaternion);drawGrip.renderOrder=4;drawYoke.add(drawGrip);
  // Restore raw records to their authored root for independent geometry checks.
  for(const m of [...fixed.children])group.add(m);group.updateMatrixWorld(true);
  const instancedMaterial=cloneMaterial(metal);instancedMaterial.name=metal.name+':instanced';owned.push(instancedMaterial);
  drawTongues=new T.InstancedMesh(tongueGeometry,instancedMaterial,5);drawTongues.name='five-tongues';
  drawTongues.renderOrder=1;drawTongues.frustumCulled=false;rendered.add(drawTongues);instances.push(drawTongues);
  rendered.userData.rendering={sourceParts:38,draws:5,instanced:[5],geometryChangesDuringMotion:false};
 }
 let oldPin=NaN,oldTongue=NaN,disposed=false,updates=0;
 const update=()=>{if(oldPin===model.pin.position&&oldTongue===model.tongue.position)return false;oldPin=model.pin.position;oldTongue=model.tongue.position;yoke.position.z=oldPin;drawYoke.position.z=oldPin;for(let i=0;i<5;i++){const a=d.angle0+i*2*Math.PI/5;tongues[i].position.set(Math.cos(a)*oldTongue,Math.sin(a)*oldTongue,0);pins[i].position.z=oldPin;if(drawTongues){matrix.makeRotationZ(a);matrix.setPosition(tongues[i].position);drawTongues.setMatrixAt(i,matrix);}}if(drawTongues)drawTongues.instanceMatrix.needsUpdate=true;updates++;return true;};update();
 return{group:rendered,partRoot:group,yoke,sockets,tongues,pins,model,update,get updates(){return updates;},
  webbingPoint(index,out){if(!Number.isInteger(index)||index<0||index>=5)throw new RangeError('Unknown webbing tongue');const a=d.angle0+index*2*Math.PI/5;return out.set(Math.cos(a)*(d.webbingAtM+model.tongue.position),Math.sin(a)*(d.webbingAtM+model.tongue.position),0);},
  // A borrowed material is never disposed here. Shared geometries are released once.
  dispose(){if(disposed)return;disposed=true;rendered.removeFromParent();group.removeFromParent();instances.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());owned.forEach(m=>m.dispose());}
 };
}
