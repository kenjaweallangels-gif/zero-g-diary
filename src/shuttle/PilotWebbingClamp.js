import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {BoundedActuator} from '../observatory/BoundedActuator.js';

export const WEBBING_CLAMP=Object.freeze({tapeM:.0012,camRadiusM:.008,eccentricM:.002,shaftY:.0146,camSegments:128,pinStrokeM:.010,pinX:-.018,pinRadiusM:.0018,leverBackZ:.037,leverFrontZ:.041,pinTipZ:.037,guideX:.008});
/** Authored positive-return eccentric carrier, not a flight-qualified clamp.
 * A two-sided slot captures the cam; no fictional jaw-follow spring is assumed.
 * Pin and cam coordinates describe retention only, NOT friction/crew restraint.
 * The ideal circular slot has <=2.410um128-facet cam approximation clearance.
 * Contact loads, preload, backlash, friction, wear and hand work remain open. */
export class PilotWebbingClamp{
 #pin=new BoundedActuator(0,0,WEBBING_CLAMP.pinStrokeM,.010,.050);
 #cam=new BoundedActuator(0,0,Math.PI,.9,1.8);
 #goal='closed';
 get pinM(){return this.#pin.position;}
 get angleRad(){return this.#cam.position;}
 get pinVelocityMps(){return this.#pin.velocity;}
 get angularVelocityRadps(){return this.#cam.velocity;}
 get liftM(){return WEBBING_CLAMP.eccentricM*(1-Math.cos(this.#cam.position));}
 get gapM(){return WEBBING_CLAMP.tapeM+this.liftM;}
 get captured(){return this.#goal==='closed'&&this.#pin.position===0&&this.#pin.velocity===0&&this.#cam.position===0&&this.#cam.velocity===0;}
 get open(){return this.#goal==='open'&&this.#pin.position===WEBBING_CLAMP.pinStrokeM&&this.#pin.velocity===0&&this.#cam.position===Math.PI&&this.#cam.velocity===0;}
 get phase(){return this.captured?'closed':this.open?'open':this.#goal==='open'?(this.#pin.position===WEBBING_CLAMP.pinStrokeM&&this.#pin.velocity===0?'opening':'unlocking'):(this.#cam.position===0&&this.#cam.velocity===0?'locking':'closing');}
 requestOpen(){if(this.#goal==='open')return false;this.#goal='open';return true;}
 requestClose(){if(this.#goal==='closed')return false;this.#goal='closed';return true;}
 step(dt){
  if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Clamp needs a finite physical interval within one second');
  let left=dt;while(left>0){const h=Math.min(left,1/240);left-=h;
   if(this.#goal==='open'){
    this.#pin.command(WEBBING_CLAMP.pinStrokeM);this.#pin.step(h);
    if(this.#pin.position===WEBBING_CLAMP.pinStrokeM&&this.#pin.velocity===0){this.#cam.command(Math.PI);this.#cam.step(h);}
   }else if(this.#cam.position!==0||this.#cam.velocity!==0){
    this.#pin.command(WEBBING_CLAMP.pinStrokeM);this.#pin.step(h);
    if(this.#pin.position===WEBBING_CLAMP.pinStrokeM&&this.#pin.velocity===0){this.#cam.command(0);this.#cam.step(h);}
   }else{this.#pin.command(0);this.#pin.step(h);}
  }
 }
}
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),rectangle=(x0,x1,y0,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],circle=(r,n=64,x=0,y=0)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)]);
function plate(points,holes,depth){const outer=points.map(p=>new T.Vector2(...p));if(!T.ShapeUtils.isClockWise(outer))outer.reverse();const s=new T.Shape(outer);for(const hole of holes){const inner=hole.map(p=>new T.Vector2(...p));if(T.ShapeUtils.isClockWise(inner))inner.reverse();s.holes.push(new T.Path(inner));}const g=new T.ExtrudeGeometry(s,{depth,steps:1,bevelEnabled:false});g.translate(0,0,-depth/2);return g;}

/** Real closed parts and open bores; rigid presentation only. The movable slot
 * encloses the cam above AND below, so its finite4mm return is constructive.
 * Geometry is retained under LOD; updates only change existing rigid roots. */
export function createPilotWebbingClamp(model,{metal=null,batch=true}={}){
 if(!(model instanceof PilotWebbingClamp))throw new TypeError('A finite clamp mechanism is required');
 const d=WEBBING_CLAMP,owned=metal===null;if(!metal)metal=new T.MeshStandardMaterial({color:0x91a0a3,metalness:1,roughness:.45});
 const group=new T.Group(),partRoot=new T.Group(),fixed=new T.Group(),jaw=new T.Group(),rotor=new T.Group(),pin=new T.Group(),parts=[],geometries=new Set();partRoot.add(fixed,jaw,rotor,pin);rotor.position.y=d.shaftY;pin.position.set(d.pinX,d.shaftY,0);group.name=partRoot.name='PositiveReturnWebbingClamp';
 const add=(root,name,g,p=V(),order=0)=>{geometries.add(g);g.translate(p.x,p.y,p.z);const mesh=new T.Mesh(g,metal);mesh.name=name;mesh.renderOrder=order;root.add(mesh);parts.push({name,mesh,root:root===fixed?'fixed':root===jaw?'jaw':root===rotor?'rotor':'pin'});return mesh;},box=(root,name,p,size,order=0)=>add(root,name,new T.BoxGeometry(...size),V(...p),order),Cylinder=T.ExactCylinderGeometry||T.CylinderGeometry;
 const zCylinder=(r,h)=>{const g=new Cylinder(r,r,h,64);g.rotateX(Math.PI/2);return g;};
 box(fixed,'bottom-anvil',[0,-.0026,0],[.024,.004,.092]);
 for(const side of [-1,1]){
  add(fixed,`jaw-guide:${side}`,new Cylinder(.0018,.0018,.0112,64),V(d.guideX,.005,side*.025),1);add(fixed,`guide-head:${side}`,new Cylinder(.0028,.0028,.002,64),V(d.guideX,.0116,side*.025),2);
  add(fixed,`bored-fork:${side}`,plate(rectangle(-.009,.009,-.0152,.008),[circle(side>0?.0043:.0023)],.004),V(0,d.shaftY,side*.032),1);
  add(fixed,`shaft-head:${side}`,zCylinder(.0037,.002),V(0,d.shaftY,side<0?-.035:.044),2);
 }
 add(fixed,'fixed-cam-shaft',zCylinder(.002,.077),V(0,d.shaftY,.0045));
 add(fixed,'bored-lock-guide',plate(rectangle(-.023,.009,-.0046,.0226),[circle(.0021,64,d.pinX,d.shaftY)],.004),V(0,0,.048),1);
 const pressure=plate(rectangle(-.012,.012,-.028,.028),[circle(.002,64,d.guideX,-.025),circle(.002,64,d.guideX,.025)],.004);pressure.applyMatrix4(new T.Matrix4().makeBasis(V(1,0,0),V(0,0,1),V(0,-1,0)));add(jaw,'bored-pressure-jaw',pressure,V(0,.0026,0),3);
 for(const side of [-1,1])box(jaw,`return-column:${side}`,[side*.014,.0106,0],[.004,.020,.024],4);
 box(jaw,'positive-return-bridge',[0,.0226,0],[.032,.004,.024],3);
 add(rotor,'eccentric-bored-cam',plate(circle(d.camRadiusM,d.camSegments,0,-d.eccentricM),[circle(.0023)],.008),V(),4);
 // The drive hub runs in the larger front fork bore. The lever is outside the
 // full jaw width, not merely outside the narrow cam cage; its first placement
 // cleared the endpoints but cut the jaw in the middle of the return stroke.
 add(rotor,'bored-drive-hub',plate(circle(.004),[circle(.0023)],.033),V(0,0,.0205),5);
 add(rotor,'bored-release-lever',plate(rectangle(-.045,.006,-.004,.004),[circle(.0023),circle(.0021,64,d.pinX,0)],.004),V(0,0,.039),4);
 add(pin,'locking-shank',zCylinder(d.pinRadiusM,.016),V(0,0,.045),5);add(pin,'locking-head',zCylinder(.0035,.002),V(0,0,.054),6);
 const drawJaw=new T.Group(),drawRotor=new T.Group(),drawPin=new T.Group();drawRotor.position.y=d.shaftY;drawPin.position.set(d.pinX,d.shaftY,0);
 if(batch){for(const [root,draw]of [[fixed,group],[jaw,drawJaw],[rotor,drawRotor],[pin,drawPin]])for(let order=0;order<=6;order++){const selected=parts.filter(p=>p.mesh.parent===root&&p.mesh.renderOrder===order);if(!selected.length)continue;const clones=selected.map(p=>p.mesh.geometry.index?p.mesh.geometry.toNonIndexed():p.mesh.geometry.clone()),geometry=mergeGeometries(clones,false);let start=0;geometry.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.add(geometry);const mesh=new T.Mesh(geometry,metal);mesh.renderOrder=order;draw.add(mesh);}group.add(drawJaw,drawRotor,drawPin);}else group.add(partRoot);
 let previousAngle=NaN,previousPin=NaN,disposed=false,updates=0;
 function update(){if(disposed||model.angleRad===previousAngle&&model.pinM===previousPin)return false;previousAngle=model.angleRad;previousPin=model.pinM;jaw.position.y=drawJaw.position.y=model.liftM;rotor.rotation.z=drawRotor.rotation.z=-model.angleRad;pin.position.z=drawPin.position.z=model.pinM;updates++;return true;}
 update();return{group,partRoot,parts,jaw,rotor,pin,model,update,get updates(){return updates;},dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();geometries.forEach(g=>g.dispose());if(owned)metal.dispose();}};
}
