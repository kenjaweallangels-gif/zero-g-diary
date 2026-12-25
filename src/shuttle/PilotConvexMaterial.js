import {Group,Mesh,Vector3} from 'three';
import {RigidSurfaceField} from './RigidSurfaceField.js';
import {RigidSolidClassifier} from './RigidSolidClassifier.js';

export class ConvexMaterialRefusal extends RangeError{
 constructor(code){super('Convex material registration refused: '+code);this.code=code;}
}
const refuse=code=>{throw new ConvexMaterialRefusal(code);};
const pointValid=p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
const dot=(n,p,a)=>n[0]*(p[0]-a[0])+n[1]*(p[1]-a[1])+n[2]*(p[2]-a[2]);

/** Cold, copied near-convex material envelope of an EXACT closed source mesh.
 * Every source vertex is checked against every original outward face plane.
 * The strict inner core is convex, contains a checked +1 winding seed and
 * cannot cross any original face. Outside a padded support plane is outside
 * the whole source hull. The intervening region remains unknown. A tolerance
 * weld, cavity, open mesh or large concavity never becomes a solid hull here.
 * Guards are declared numerical policy, not measured manufacturing precision
 * or a universal exact-predicate proof. No scene/gas/contact qualification. */
export class PilotConvexMaterial{
 #id;#guard;#scale;#planes;#triangles;#registration;
 constructor({id,geometry,coordinateGuardM,maxVertexPlaneTests=2000000}={}){
  if(typeof id!=='string'||!id||!Number.isFinite(coordinateGuardM)||coordinateGuardM<1e-7||coordinateGuardM>1e-3||!Number.isInteger(maxVertexPlaneTests)||maxVertexPlaneTests<1||maxVertexPlaneTests>20000000)refuse('configuration');
  const position=geometry?.getAttribute?.('position'),index=geometry?.index,count=index?.count??position?.count;
  if(!position||position.itemSize!==3||position.isInterleavedBufferAttribute||position.normalized||Object.keys(geometry.morphAttributes).length||!Number.isInteger(count)||count<12||count%3||position.count>16384||count/3>4096||geometry.drawRange.start!==0||geometry.drawRange.count<count)refuse('complete-static-triangles');
  if(count/3*position.count>maxVertexPlaneTests)refuse('vertex-plane-budget');
  for(let i=0;i<position.count;i++)if(!pointValid([position.getX(i),position.getY(i),position.getZ(i)]))refuse('vertex-domain');
  for(let i=0;i<count;i++){const j=index?index.getX(i):i;if(!Number.isInteger(j)||j<0||j>=position.count)refuse('triangle-index');}
  const root=new Group();root.add(new Mesh(geometry,[]));let field,solid;
  try{
   field=new RigidSurfaceField(root);solid=new RigidSolidClassifier(field,{weldToleranceM:1e-12,boundaryGuardM:coordinateGuardM});
   const topology=solid.parts[0];
   if(!topology.topologyQualified||topology.nonManifoldEdges||topology.signedVolumeM3<=0)refuse('closed-outward-manifold');
   if(topology.weldShiftM!==0||topology.ignoredDegenerateTriangles)refuse('exact-original-coordinate-closure');
   const p=field.position,ix=field.index,vertices=Array.from({length:p.length/3},(_,i)=>Array.from(p.slice(i*3,i*3+3))),planes=[],triangles=[];
   const scale=Math.max(1,...topology.box.map(Math.abs)),arithmeticFloorM=4096*Number.EPSILON*scale;
   if(coordinateGuardM<16*arithmeticFloorM)refuse('coordinate-resolution');
   let maximumPlaneViolationM=0,maximumArithmeticGuardM=0,vertexPlaneTests=0;
   for(let t=0;t<ix.length/3;t++){
    const v=[0,1,2].map(k=>vertices[ix[t*3+k]]),u=new Vector3().fromArray(v[1]).sub(new Vector3().fromArray(v[0])),w=new Vector3().fromArray(v[2]).sub(new Vector3().fromArray(v[0])),n=new Vector3().crossVectors(u,w),length=n.length();
    const condition=(u.length()*w.length()+scale*(u.length()+w.length()))/length;
    const arithmeticGuardM=arithmeticFloorM+128*Number.EPSILON*scale*condition;
    if(!Number.isFinite(arithmeticGuardM)||arithmeticGuardM>coordinateGuardM/16)refuse('face-conditioning');
    n.multiplyScalar(1/length);const normal=n.toArray(),anchor=[...v[0]];let supportOffsetM=0;
    for(const point of vertices){const d=dot(normal,point,anchor);vertexPlaneTests++;supportOffsetM=Math.max(supportOffsetM,d);if(d>coordinateGuardM-arithmeticGuardM)refuse('nonconvex-beyond-guard');}
    maximumPlaneViolationM=Math.max(maximumPlaneViolationM,supportOffsetM);maximumArithmeticGuardM=Math.max(maximumArithmeticGuardM,arithmeticGuardM);
    planes.push({sourceTriangle:t,normal,anchor,supportOffsetM,arithmeticGuardM});triangles.push({sourceTriangle:t,vertices:v.map(x=>[...x])});
   }
   // A positive weighted mean is a candidate, not proof of material. The
   // whole strict plane core AND original-triangle winding must agree here.
   const seed=[0,0,0];for(const v of vertices)for(let a=0;a<3;a++)seed[a]+=v[a]/vertices.length;
   let seedClearanceLowerM=Infinity;
   for(const plane of planes)seedClearanceLowerM=Math.min(seedClearanceLowerM,-dot(plane.normal,seed,plane.anchor)-coordinateGuardM-2*plane.arithmeticGuardM);
   if(!(seedClearanceLowerM>0))refuse('empty-or-unresolved-inner-core');
   const membership=solid.classifyPoint(new Vector3().fromArray(seed));
   if(membership.status!=='inside'||Math.abs(membership.winding-1)>solid.windingTolerance)refuse('inner-core-winding');
   this.#id=id;this.#guard=coordinateGuardM;this.#scale=scale;this.#planes=planes;this.#triangles=triangles;
   this.#registration=Object.freeze({id,model:'exact-closed-source-convex-core-and-outer-envelope',triangles:triangles.length,vertices:vertices.length,vertexPlaneTests,coordinateGuardM,maximumPlaneViolationM,maximumArithmeticGuardM,exactCoordinateClosure:true,seed:Object.freeze(seed),seedWinding:membership.winding,seedClearanceLowerM,signedVolumeM3:topology.signedVolumeM3,gasDomainQualified:false,physicalQualified:false});
  }finally{solid?.dispose();field?.dispose();}
 }
 get registration(){return this.#registration;}
 writeSnapshot(){return{registration:this.#registration,planes:this.#planes.map(p=>({...p,normal:[...p.normal],anchor:[...p.anchor]})),triangles:this.#triangles.map(t=>({...t,vertices:t.vertices.map(v=>[...v])}))};}
 classify(point){
  if(!pointValid(point))throw new RangeError('Finite port-frame point within the supported coordinate range required');
  const queryScale=Math.max(1,...point.map(Math.abs));let inner=Infinity,outer=-Infinity;
  for(const p of this.#planes){const d=dot(p.normal,point,p.anchor),guard=this.#guard+p.arithmeticGuardM*(1+queryScale/this.#scale);inner=Math.min(inner,-d-guard);outer=Math.max(outer,d-p.supportOffsetM-guard);}
  return{id:this.#id,classification:outer>0?'outside':inner>0?'material':'boundary-band',clearanceLowerM:Math.max(0,outer,inner),uncertaintyM:this.#guard,gasQualified:false};
 }
}
