import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {WebbingReserve} from './WebbingReserve.js';
import {createPilotWebbingReserveView} from './PilotWebbingReserveView.js';
import {PilotWebbingClamp,createPilotWebbingClamp} from './PilotWebbingClamp.js';

const internals=new WeakMap();
/** Own both finite mechanisms. The public API cannot expose the reserve's old
 * ideal brake or bypass its visible clamp. This remains a separate service
 * fixture: no seat/body/crew, load or hand-force qualification is asserted. */
export class ClampedWebbingFeed{
 constructor(stockOptions={}){const stock=new WebbingReserve(stockOptions);if(stock.spec.minIssuedM<.060||stock.spec.minimumCarriageM<stock.spec.radiusM+.025)throw new RangeError('The captured outlet must retain the strip and complete roller throughout its stock range');internals.set(this,{stock,clamp:new PilotWebbingClamp()});}
 get stockSpec(){return internals.get(this).stock.spec;}
 get issuedM(){return internals.get(this).stock.issuedM;}
 get reserveM(){return internals.get(this).stock.reserveM;}
 get carriageM(){return internals.get(this).stock.carriageM;}
 get stockSettled(){return internals.get(this).stock.settled;}
 get velocityMps(){return internals.get(this).stock.velocityMps;}
 get phase(){return internals.get(this).clamp.phase;}
 get captured(){return internals.get(this).clamp.captured;}
 get feedAllowed(){return internals.get(this).clamp.open;}
 get angleRad(){return internals.get(this).clamp.angleRad;}
 get pinM(){return internals.get(this).clamp.pinM;}
 get gapM(){return internals.get(this).clamp.gapM;}
 sampleStock(s,out){return internals.get(this).stock.sample(s,out);}
 requestOpen(){const {stock,clamp}=internals.get(this);if(!stock.settled)return false;stock.setBrake(true);return clamp.requestOpen();}
 requestClose(){const {stock,clamp}=internals.get(this);if(!stock.settled)return false;stock.setBrake(true);return clamp.requestClose();}
 commandIssued(metres){const {stock,clamp}=internals.get(this);if(!Number.isFinite(metres)||metres<stock.spec.minIssuedM||metres>stock.spec.maxIssuedM)throw new RangeError('Feed exceeds the finite retained stock');if(!clamp.open)return false;stock.setBrake(false);return stock.commandIssued(metres);}
 step(dt){if(!Number.isFinite(dt)||dt<0||dt>1)throw new RangeError('Feed needs a finite physical interval within one second');const {stock,clamp}=internals.get(this);let left=dt;while(left>0){const h=Math.min(left,1/240);left-=h;clamp.step(h);if(!clamp.open){if(!stock.settled)throw new Error('Moving stock lost its open clamp');stock.setBrake(true);}stock.step(h);}}
}

/** Install the actual clamp across the SAME moving outgoing strip. The bed
 * extension/supports meet real anvil/frame faces. Existing seat clamps and App
 * are untouched; this fixture must pass before a seat-installed routing. */
export function createClampedWebbingFeed(model,{ctx={},batch=true}={}){
 if(!(model instanceof ClampedWebbingFeed))throw new TypeError('An owned finite stock/clamp pair is required');
 const {stock,clamp}=internals.get(model),reserve=createPilotWebbingReserveView(stock,{ctx,batch}),metal=reserve.parts[0].mesh.material,mechanism=createPilotWebbingClamp(clamp,{metal,batch}),group=new T.Group(),parts=[],geometries=[];group.name='ClampedConservedWebbingFixture';group.add(reserve.group,mechanism.group);mechanism.group.position.set(-.040,-2*stock.spec.radiusM,0);if(batch)mechanism.partRoot.position.copy(mechanism.group.position);
 // Diagnostics retain part records, never the controllers which could bypass
 // the aggregate's permission/interlock API. Updates keep their closed-over state.
 delete reserve.model;delete mechanism.model;
 const top=-stock.spec.radiusM-.060,anvilBottom=-2*stock.spec.radiusM-.0046;
 if(anvilBottom<=top){mechanism.dispose();reserve.dispose();throw new RangeError('This fixture needs positive supported anvil height');}
 const add=(name,size,position,order)=>{const geometry=new T.BoxGeometry(...size);geometry.translate(...position);geometries.push(geometry);const mesh=new T.Mesh(geometry,metal);mesh.name=name;mesh.renderOrder=order;parts.push({name,mesh});};
 add('clamp-bed-extension',[.040,.006,.096],[-.045,top-.003,0],1);for(const side of [-1,1])add(`anvil-support:${side}`,[.016,anvilBottom-top,.012],[-.040,(anvilBottom+top)/2,side*.038],2);
 const partRoot=new T.Group();for(const p of parts)partRoot.add(p.mesh);if(batch){for(const order of [1,2]){const selected=parts.filter(p=>p.mesh.renderOrder===order),clones=selected.map(p=>p.mesh.geometry.toNonIndexed()),geometry=mergeGeometries(clones,false);let start=0;geometry.userData.sourceParts=selected.map((p,i)=>{const row={name:p.name,start,count:clones[i].attributes.position.count};start+=row.count;return row;});clones.forEach(g=>g.dispose());geometries.push(geometry);const m=new T.Mesh(geometry,metal);m.renderOrder=order;group.add(m);}}else group.add(partRoot);
 let disposed=false;return{group,partRoot,parts,reserve,clamp:mechanism,update(){const a=reserve.update(),b=mechanism.update();return a||b;},dispose(){if(disposed)return;disposed=true;group.removeFromParent();partRoot.removeFromParent();mechanism.dispose();reserve.dispose();geometries.forEach(g=>g.dispose());}};
}
