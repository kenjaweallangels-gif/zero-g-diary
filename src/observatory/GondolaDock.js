import { closedLathe } from './ClosedLathe.js';
import * as THREE from 'three';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';
import { cloneMaterial } from '../core/Materials.js';
import { batchStatic } from '../core/StaticBatcher.js';

/** Short double-isolated coupling at the bottom of the sphere. Only the 0.32 m inter-hatch
 * cavity is evacuated; the long station tunnel and the cabin downshaft stay pressurised. */
export class GondolaDock {
  constructor(ctx,controller){
    this.ctx=ctx;this.controller=controller;this.group=new THREE.Group();this.group.name='Magnetic observatory cradle and pressure coupling';
    this.group.position.fromArray(L.pivot);this.group.quaternion.copy(controller.baseQuaternion);ctx.stationRoot.add(this.group);
    this.cradle=new THREE.Group();this.cradle.name='Azimuth following open magnetic cradle';this.cradle.userData.animated=true;this.group.add(this.cradle);
    this.materials=new Set();this.geometries=new Set();this.extraColliders=[];this.exteriorColliders=[];this._exteriorParts=[];this.pickMeshes=[];
    const material=name=>{const m=cloneMaterial(ctx.materials.get(name));this.materials.add(m);return m;};
    const metal=material('metalMachined'),dark=material('metalDark'),paint=material('hullWhiteAged'),copper=new THREE.MeshStandardMaterial({color:0x94724e,metalness:.83,roughness:.4});this.materials.add(copper);
    const mesh=(parent,g,m,name)=>{const o=new THREE.Mesh(g,m);o.name=name;o.castShadow=true;o.receiveShadow=true;parent.add(o);this.geometries.add(g);return o;};
    const box=(p,size,m,name,parent=this.cradle)=>{const o=mesh(parent,new THREE.BoxGeometry(...size),m,name);o.position.set(...p);return o;};
    const cyl=(p,r,len,m,name,parent=this.cradle)=>{const o=mesh(parent,new THREE.CylinderGeometry(r,r,len,32),m,name);o.position.set(...p);return o;};
    const ring=(y,r,t,m,name)=>{const o=mesh(this.cradle,new THREE.TorusGeometry(r,t,10,96,name.includes('lip')?Math.PI*2-2.6:Math.PI*2),m,name);o.position.y=y;o.rotation.x=Math.PI/2;if(name.includes('lip'))o.rotation.z=-Math.PI/2+1.3;return o;};
    const rod=(a,b,r,m,name)=>{this._exteriorParts.push({kind:'capsule',a:new THREE.Vector3(...a),b:new THREE.Vector3(...b),r,frame:'cradle',name});const p=new THREE.Vector3(...a),d=new THREE.Vector3(...b).sub(p),o=cyl(p.addScaledVector(d,.5).toArray(),r,d.length(),m,name);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return o;};
    // 18% of the 9.6 m sphere diameter lies below the cradle lip; 40 mm magnetic running gap.
    const profile=[],ri=4.84,ro=5.02,theta0=Math.acos(-3.072/ri),theta1=Math.acos(-4.70/ri);
    for(let i=0;i<=32;i++){const a=theta0+(theta1-theta0)*i/32;profile.push(new THREE.Vector2(ri*Math.sin(a),ri*Math.cos(a)));}
    for(let i=32;i>=0;i--){const a=theta0+(theta1-theta0)*i/32;profile.push(new THREE.Vector2(ro*Math.sin(a),ro*Math.cos(a)));}profile.push(profile[0].clone());
    mesh(this.cradle,closedLathe(profile,96,Math.PI+1.3,Math.PI*2-2.6),paint,'Closed magnetic support bowl · 18 percent embedding');
    ring(-3.072,Math.sqrt(4.98**2-3.072**2),.05,metal,'Continuous retained cradle lip');
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8,c=Math.cos(a),s=Math.sin(a);if(s<-.26)continue;
      const normal=new THREE.Vector3(c*.66,-.75,s*.66).normalize(),p=normal.clone().multiplyScalar(4.87);
      const pole=box(p.toArray(),[.45,.10,.55],dark,'Active magnetic pole and laminated core');pole.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
      const coil=box(normal.clone().multiplyScalar(4.98).toArray(),[.54,.14,.64],copper,'Captured copper drive winding');coil.quaternion.copy(pole.quaternion);
      const catcherNormal=new THREE.Vector3(c*3.66,-3.11,s*3.66).normalize();const pad=box(catcherNormal.clone().multiplyScalar(4.945).toArray(),[.25,.24,.35],dark,'Emergency mechanical catcher');pad.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),catcherNormal);
      rod([c*1.2,-5.7,s*1.2],[c*3.34,-3.62,s*3.34],.09,metal,'Cradle radial load brace');
      for(const y of [-3.10,-3.28])cyl([c*3.78,y,s*3.78],.025,.035,metal,'Captive cradle flange fastener');
      const sensorNormal=new THREE.Vector3(c*3.55,-3.22,s*3.55).normalize();const sensor=box(sensorNormal.clone().multiplyScalar(4.92).toArray(),[.12,.10,.13],dark,'Magnetic gap sensor');sensor.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),sensorNormal);
    }
    ring(-5.7,1.23,.09,metal,'Axial load transfer flange');
    for(const side of [-1,1]){
      box([side*1.7,-5.55,0],[.65,1.10,.78],paint,'Bearing power and backup controller');
      for(let i=0;i<10;i++)box([side*2.04,-6.0+i*.10,0],[.045,.025,.70],metal,'Drive electronics heat sink');
      rod([side*1.2,-5.70,0],[side*1.7,-5.7,0],.07,metal,'Power controller mounting');
    }
    const annulus=(parent,y0,y1,r0,r1,name)=>mesh(parent,new THREE.LatheGeometry([[r0,y0],[r1,y0],[r1,y1],[r0,y1],[r0,y0]].map(p=>new THREE.Vector2(...p)),64),metal,name);
    annulus(this.group,-5.75,-5.025,.925,1.06,'Station-side returned pressure coaming');
    this.sleeve=new THREE.Group();this.sleeve.name='Short pressure coupling';this.sleeve.userData.animated=true;this.group.add(this.sleeve);
    annulus(this.sleeve,-5.4,-5.025,.92,.96,'Retractable short pressure sleeve');
    this.hatchPivot=new THREE.Group();this.hatchPivot.name='Station lower isolation hinge';this.hatchPivot.position.set(.94,-5.025,0);this.hatchPivot.userData.animated=true;this.group.add(this.hatchPivot);
    const leaf=cyl([-.94,0,0],.93,.075,paint,'Station pressure hatch',this.hatchPivot);
    for(const side of [-1,1]){const o=mesh(this.hatchPivot,new THREE.TorusGeometry(.22,.018,8,40),metal,'Station hatch two-sided manual wheel');o.rotation.x=Math.PI/2;o.position.set(-.94,side*.1,0);}
    this.hatchCollider={type:'cyl',a:new THREE.Vector3(),b:new THREE.Vector3(),r:.93,radius:.93,name:'station observatory hatch',gondolaAssembly:true};this.extraColliders.push(this.hatchCollider);
    const button=box([-1.05,-5.65,.2],[.16,.20,.23],paint,'Открыть переход · H',this.group);button.userData.noBatch=true;this.pickMeshes.push(button);
    this._matrix=new THREE.Matrix4();this._stationInverse=new THREE.Matrix4();
    this.group.updateWorldMatrix(true,true);
    const local=new THREE.Matrix4(),originInverse=this.group.matrixWorld.clone().invert();
    this.group.traverse(o=>{if(!o.isMesh||o.geometry.type!=='BoxGeometry')return;
      o.geometry.computeBoundingBox();local.multiplyMatrices(originInverse,o.matrixWorld);
      const center=o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(local),half=o.geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5);
      let frame='fixed';for(let parent=o;parent;parent=parent.parent)if(parent===this.cradle)frame='cradle';
      this._exteriorParts.push({kind:'box',center,half,quaternion:new THREE.Quaternion().setFromRotationMatrix(local),frame,name:o.name});
    });
    // Segmented outer bowl skin: an annular collider, never a filled box across the cabin/crew bore.
    for(let k=0;k<48;k++)for(let j=0;j<5;j++){
      const phi=Math.PI+1.3+(Math.PI*2-2.6)*(k+.5)/48,t0=theta0+(theta1-theta0)*j/5,t1=theta0+(theta1-theta0)*(j+1)/5;
      const p=t=>new THREE.Vector3(4.94*Math.sin(t)*Math.sin(phi),4.94*Math.cos(t),4.94*Math.sin(t)*Math.cos(phi));
      this._exteriorParts.push({kind:'capsule',a:p(t0),b:p(t1),r:.13,frame:'cradle',name:'closed magnetic cradle skin'});
    }
    for(const part of this._exteriorParts){const c=part.kind==='box'?{type:'box',center:new THREE.Vector3(),halfSize:part.half,quaternion:new THREE.Quaternion()}:{type:'capsule',a:new THREE.Vector3(),b:new THREE.Vector3(),radius:part.r};
      Object.assign(c,{name:part.name,gondolaAssembly:true,opticalAssembly:true,pivot:controller.pivot,omega:new THREE.Vector3(),velocity:new THREE.Vector3(),dynamic:part.frame==='cradle'});part.collider=c;this.exteriorColliders.push(c);}
    this._cradleQuaternion=new THREE.Quaternion();this._baseAxis=new THREE.Vector3(0,1,0);this._partQuaternion=new THREE.Quaternion();
    this.group.traverse(o=>{o.layers.enable(4);if(o.isMesh)o.geometry.normalizeNormals();});
    batchStatic(this.group,()=>{});ctx.station.colliders.push(...this.extraColliders,...this.exteriorColliders);this.update();
  }
  update(){
    this.cradle.rotation.y=this.controller.drive.actualAz;
    this.sleeve.position.y=L.bridge.stroke*this.controller.bridgeFraction;
    this.hatchPivot.rotation.z=this.controller.hatches.station.position*Math.PI/2;
    this._cradleQuaternion.copy(this.controller.baseQuaternion).multiply(this._partQuaternion.setFromAxisAngle(this._baseAxis,this.controller.drive.actualAz));
    for(const part of this._exteriorParts){const c=part.collider,q=part.frame==='cradle'?this._cradleQuaternion:this.controller.baseQuaternion;
      if(part.center){c.center.copy(part.center).applyQuaternion(q).add(this.controller.pivot);c.quaternion.copy(q).multiply(part.quaternion);}
      else {c.a.copy(part.a).applyQuaternion(q).add(this.controller.pivot);c.b.copy(part.b).applyQuaternion(q).add(this.controller.pivot);}
      c.omega.set(0,part.frame==='cradle'?this.controller.drive.azVelocity:0,0).applyQuaternion(this.controller.baseQuaternion);
    }
    this.group.updateWorldMatrix(true,true);this._stationInverse.copy(this.ctx.stationRoot.matrixWorld).invert();this._matrix.multiplyMatrices(this._stationInverse,this.hatchPivot.matrixWorld);
    this.hatchCollider.a.set(-.94,-.0375,0).applyMatrix4(this._matrix);this.hatchCollider.b.set(-.94,.0375,0).applyMatrix4(this._matrix);
  }
  getPickAction(mesh){return this.pickMeshes.includes(mesh)?'hatches':null;}
  dispose(){this.group.removeFromParent();for(const m of this.materials)m.dispose();for(const g of this.geometries)g.dispose();}
}
