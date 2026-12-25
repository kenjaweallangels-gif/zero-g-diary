import * as T from 'three';
import {ServiceSolidMembership} from './ServiceSolidMembership.js';
import {ServiceLinearPair} from './ServiceLinearPair.js';
import {ServicePlanarContact} from './ServicePlanarContact.js';
import {ServicePlanarDeparture} from './ServicePlanarDeparture.js';

/** Cold translation check against every mesh/instance under one declared root.
 * Broad separation uses source vertices, never cached boxes or visibility flags.
 * Internal moving-assembly pairs and anything outside that root remain unqualified. */
export class ServiceLinearScene{
 #root;#options;#capture=null;#snapshot=null;#revision=0;#contacts=[];
 constructor(root,{epsilonM=5e-8,maxEntries=12000,maxPairs=256,maxSurfaceTriangleTests=1000000,maxVertexTests=20000,maxMembershipTriangleTests=300000}={}){
  if(!root?.isObject3D)throw new TypeError('Declared scene root required');
  if(!Number.isFinite(epsilonM)||epsilonM<=0||epsilonM>5e-8)throw new RangeError('Strict nominal tolerance required');
  for(const v of[maxEntries,maxPairs,maxSurfaceTriangleTests,maxVertexTests,maxMembershipTriangleTests])if(!Number.isInteger(v)||v<1)throw new RangeError('Positive bounded work required');
  this.#root=root;this.#options=Object.freeze({epsilonM,maxEntries,maxPairs,maxSurfaceTriangleTests,maxVertexTests,maxMembershipTriangleTests});this.disposed=false;this.result={status:'invalid',reason:'not-assessed'};
 }
 get revision(){return this.#revision;}
 _capture(){
  const o=this.#options,sources=[],entries=[],checked=new Map();this.#root.updateWorldMatrix(true,true);
  this.#root.traverse(m=>{if(!m.isMesh)return;const g=m.geometry,p=g?.attributes?.position,index=g?.index;
   if(m.isSkinnedMesh||m.isBatchedMesh||m.isInstancedMesh&&m.morphTexture||m.morphTargetInfluences?.some(x=>x!==0)||!p||!Number.isInteger(p.count)||p.count<3||p.itemSize!==3||p.isInterleavedBufferAttribute||!m.matrixWorld.elements.every(Number.isFinite))throw Error('unsupported-source');
   if(!checked.has(g)){const count=index?index.count:p.count;if(count<3||count%3)throw Error('invalid-source-geometry');const box=new T.Box3(),point=new T.Vector3();for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i);if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||!Number.isFinite(point.z))throw Error('invalid-source-geometry');box.expandByPoint(point);}if(index)for(let i=0;i<index.count;i++)if(!Number.isInteger(index.getX(i))||index.getX(i)<0||index.getX(i)>=p.count)throw Error('invalid-source-index');checked.set(g,box);}
   const count=m.isInstancedMesh?m.count:1;if(!Number.isInteger(count)||count<0)throw Error('invalid-instance-count');if(entries.length+count>o.maxEntries)throw Error('entry-budget');
   if(sources.length>=o.maxEntries)throw Error('entry-budget');sources.push({m,g,p,index,pVersion:p.version,pArray:p.array,pCount:p.count,indexArray:index?.array,indexCount:index?.count,indexVersion:index?.version,pose:m.matrixWorld.clone(),count,instance:m.instanceMatrix,instanceVersion:m.instanceMatrix?.version,instanceArray:m.instanceMatrix?.array});
   for(let i=0;i<count;i++){const matrix=m.matrixWorld.clone();if(m.isInstancedMesh){const local=new T.Matrix4();m.getMatrixAt(i,local);matrix.multiply(local);}if(!matrix.elements.every(Number.isFinite)||!Number.isFinite(matrix.determinant())||Math.abs(matrix.determinant())<1e-20)throw Error('invalid-source-transform');const wrapper=new T.Mesh(g,m.material);wrapper.matrixAutoUpdate=false;wrapper.matrix.copy(matrix);wrapper.updateMatrixWorld(true);const localBounds=checked.get(g),bounds=localBounds.clone().applyMatrix4(matrix),magnitude=Math.max(...bounds.min.toArray().map(Math.abs),...bounds.max.toArray().map(Math.abs));if(!Number.isFinite(magnitude)||magnitude*Number.EPSILON*128>o.epsilonM)throw Error('world-conditioning');entries.push({source:m,instance:m.isInstancedMesh?i:-1,wrapper,bounds,localBounds});}
  });return{sources,entries};
 }
 _current(){
  if(this.disposed||!this.#capture||this.#contacts.some(c=>!c.contact.isCurrent(c.revision)))return false;this.#root.updateWorldMatrix(true,true);let at=0,valid=true;
  this.#root.traverse(m=>{if(!m.isMesh)return;const s=this.#capture.sources[at++];if(!s||s.m!==m||m.geometry!==s.g||s.g.attributes.position!==s.p||s.g.index!==s.index||s.p.version!==s.pVersion||s.p.array!==s.pArray||s.p.count!==s.pCount||s.index?.array!==s.indexArray||s.index?.count!==s.indexCount||s.index?.version!==s.indexVersion||(m.isInstancedMesh?m.count:1)!==s.count||m.instanceMatrix!==s.instance||m.instanceMatrix?.version!==s.instanceVersion||m.instanceMatrix?.array!==s.instanceArray||m.isSkinnedMesh||m.isBatchedMesh||m.isInstancedMesh&&m.morphTexture||m.morphTargetInfluences?.some(x=>x!==0)){valid=false;return;}for(let i=0;i<16;i++)if(m.matrixWorld.elements[i]!==s.pose.elements[i])valid=false;});return valid&&at===this.#capture.sources.length;
 }
 isCurrent(revision=this.#revision){return !!this.#snapshot&&revision===this.#revision&&this._current();}
 writeSnapshot(){return this.isCurrent()?structuredClone(this.#snapshot):null;}
 assess(movingMeshes,deltaWorld,{contacts=[]}={}){
  this.#snapshot=null;this.#capture=null;this.#contacts=[];this.#revision++;const r=this.result={status:'invalid',reason:'invalid-query',revision:this.#revision,physicalQualified:false,wholeSceneQualified:false,mayExecute:false,assemblyConnectionQualified:false,candidatePairs:0,broadSeparatedPairs:0,localBoundsSeparatedPairs:0,strictPairs:0,namedDepartures:0,internalMovingPairs:0,pairs:[]},o=this.#options;
  if(this.disposed||!Array.isArray(movingMeshes)||!movingMeshes.length||new Set(movingMeshes).size!==movingMeshes.length||!Array.isArray(contacts)||!Number.isFinite(deltaWorld?.x)||!Number.isFinite(deltaWorld?.y)||!Number.isFinite(deltaWorld?.z))return r;
  if(Math.max(Math.abs(deltaWorld.x),Math.abs(deltaWorld.y),Math.abs(deltaWorld.z))*Number.EPSILON*128>o.epsilonM){r.reason='world-conditioning';return r;}
  try{this.#capture=this._capture();}catch(error){r.reason=error.message;return r;}const entries=this.#capture.entries,moving=entries.filter(e=>movingMeshes.includes(e.source));r.population={rootUuid:this.#root.uuid,meshSources:this.#capture.sources.length,entries:entries.length,moving:moving.length,visibilityFiltered:false,noCollideFiltered:false};
  if(moving.length!==movingMeshes.length||moving.some(e=>e.instance!==-1||e.source.children.length)){r.reason='moving-rigid-leaf-required';return r;}const movingSet=new Set(moving),fixed=entries.filter(e=>!movingSet.has(e));r.internalMovingPairs=moving.length*(moving.length-1)/2;
  const named=new Map();for(const contact of contacts){if(!(contact instanceof ServicePlanarContact)||!contact.isCurrent()){r.reason='invalid-named-contact';return r;}const a=moving.find(e=>e.source===contact.a),b=moving.find(e=>e.source===contact.b),other=fixed.find(e=>e.source===(a?contact.b:contact.a)&&e.instance===-1);if(!!a===!!b||!other){r.reason='contact-population-mismatch';return r;}const key=entries.indexOf(a||b)+':'+entries.indexOf(other);if(named.has(key)){r.reason='duplicate-named-contact';return r;}named.set(key,contact);this.#contacts.push({contact,revision:contact.revision});}
  for(const e of moving){let membership;try{membership=new ServiceSolidMembership(e.wrapper);const s=membership.solid.stats;if(s.unqualifiedParts||s.nonManifoldClosedParts||s.ignoredDegenerateTriangles)throw Error('unqualified-moving-solid');}catch(error){r.status='unresolved';r.reason=error.message;return r;}finally{membership?.dispose();}}
  const used=new Set(),zero=new T.Vector3(),delta=new T.Vector3().copy(deltaWorld);for(const a of moving){const padding=Math.max(4*o.epsilonM,2e-7),swept=a.bounds.clone().union(a.bounds.clone().translate(delta)).expandByScalar(padding);for(const b of fixed){if(!swept.intersectsBox(b.bounds)){r.broadSeparatedPairs++;continue;}
    // Recheck in the fixed source frame: a shared world rotation must not turn
    // a distant open tube into an artificial topology candidate via loose AABBs.
    const inverse=b.wrapper.matrixWorld.clone().invert(),relative=inverse.clone().multiply(a.wrapper.matrixWorld),linear=new T.Matrix3().setFromMatrix4(inverse),localDelta=delta.clone().applyMatrix3(linear),localSweep=new T.Box3(),point=new T.Vector3(),position=a.wrapper.geometry.attributes.position;
    for(let i=0;i<position.count;i++){point.fromBufferAttribute(position,i).applyMatrix4(relative);localSweep.expandByPoint(point);localSweep.expandByPoint(point.add(localDelta));}localSweep.expandByScalar(padding*Math.hypot(...linear.elements));if(!localSweep.intersectsBox(b.localBounds)){r.broadSeparatedPairs++;r.localBoundsSeparatedPairs++;continue;}
    if(r.candidatePairs>=o.maxPairs){r.status='unresolved';r.reason='pair-budget';return r;}r.candidatePairs++;const key=entries.indexOf(a)+':'+entries.indexOf(b),contact=named.get(key);let check;
    if(contact){const snapshot=contact.writeSnapshot();if(!snapshot||snapshot.epsilonM>o.epsilonM){r.reason='stale-or-relaxed-named-contact';return r;}const departure=new ServicePlanarDeparture(contact);try{check=structuredClone(departure.assess(contact.a===a.source?delta:zero,contact.b===a.source?delta:zero));}finally{departure.dispose();}used.add(key);if(check.status==='nominal-separating-translation')r.namedDepartures++;}
    else{let pair;try{pair=new ServiceLinearPair(a.wrapper,b.wrapper,o);check=structuredClone(pair.assess(delta));if(check.reason==='unqualified-solid-topology')check.topology={moving:pair.movingMembership.solid.stats,fixed:pair.fixedMembership.solid.stats,fixedParts:pair.fixedMembership.solid.parts.map(p=>({name:p.name,boundaryEdges:p.boundaryEdges,orientationEdges:p.orientationEdges,ignoredDegenerateTriangles:p.ignoredDegenerateTriangles}))};}catch(error){check={status:'unresolved',reason:error.message};}finally{pair?.dispose();}if(check.status==='clear-nominal-linear-pair')r.strictPairs++;}
    const row={movingName:a.source.name,fixedName:b.source.name,movingUuid:a.source.uuid,fixedUuid:b.source.uuid,fixedInstance:b.instance,status:check.status,reason:check.reason};r.pairs.push(row);if(check.status!=='nominal-separating-translation'&&check.status!=='clear-nominal-linear-pair'){r.status=['invalid','unresolved','refused'].includes(check.status)?check.status:'blocked';r.reason='candidate-not-clear';r.first={...row,evidence:check};return r;}
   }}if(used.size!==named.size){r.reason='unused-named-contact';return r;}if(!this._current()||contacts.some(c=>!c.isCurrent())){r.reason='scene-or-contact-changed';return r;}
  r.status='clear-declared-linear-scene';r.reason='all-declared-mesh-instances-separated-or-pair-qualified';r.epsilonM=o.epsilonM;r.deltaWorld=delta.toArray();this.#snapshot=structuredClone(r);return r;
 }
 dispose(){this.disposed=true;this.#capture=null;this.#snapshot=null;this.#contacts=[];}
}
