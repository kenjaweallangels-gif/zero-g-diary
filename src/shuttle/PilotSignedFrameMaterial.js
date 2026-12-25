import {BufferGeometry,BufferAttribute} from 'three';
const validPoint=p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
const guard=points=>64*Number.EPSILON*Math.max(1,...points.flat().map(Math.abs));

/** Cold material adapter in an explicitly translated signed-axis frame.
 * axes describe local XYZ as signed world component numbers (1=X,2=Y,3=Z).
 * Only the24 proper signed permutations are supported; no approximate matrix,
 * scale, reflection or arbitrary rotation is silently orthogonalised. Actual
 * world triangles remain verbatim. This is not a mixed-frame contact solver. */
export class PilotSignedFrameMaterial{
 #local;#center;#axes;#registration;#triangles;#profile;#polygon;
 constructor({center,axes,geometry,...shape}={},Kernel,registeredModel){
  if(typeof Kernel!=='function'||typeof registeredModel!=='string')throw new RangeError('Explicit cold material kernel required');
  if(!validPoint(center)||!Array.isArray(axes)||axes.length!==3||axes.some(a=>!Number.isInteger(a)||Math.abs(a)<1||Math.abs(a)>3)||new Set(axes.map(Math.abs)).size!==3)throw new RangeError('Explicit signed-axis frame required');
  let parity=1;for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)if(Math.abs(axes[i])>Math.abs(axes[j]))parity=-parity;
  if(parity*axes.reduce((s,a)=>s*Math.sign(a),1)!==1)throw new RangeError('Proper axis frame required; reflection refused');
  const p=geometry?.getAttribute?.('position'),ix=geometry?.index,range=geometry?.drawRange,count=ix?.count??p?.count;
  if(!geometry?.isBufferGeometry||!p||p.itemSize!==3||p.normalized||p.isInterleavedBufferAttribute||!Number.isInteger(p.count)||ix&&(ix.itemSize!==1||ix.normalized)||Object.keys(geometry.morphAttributes).length||!Number.isInteger(count)||count%3||range?.start!==0||!(range.count===Infinity||Number.isInteger(range.count)&&range.count>=count))throw new RangeError('Complete unmodified framed surface required');
  this.#center=[...center];this.#axes=[...axes];const values=new Float64Array(p.count*3);let scale=1;
  for(let i=0;i<p.count;i++){
   const world=[p.getX(i),p.getY(i),p.getZ(i)];if(!validPoint(world))throw new RangeError('Invalid framed source vertex');
   scale=Math.max(scale,...world.map(Math.abs),...center.map(Math.abs));values.set(this.#toLocal(world),3*i);
  }
  const localGeometry=new BufferGeometry().setAttribute('position',new BufferAttribute(values,3));
  try{
   if(ix)localGeometry.setIndex(ix.clone());localGeometry.setDrawRange(range.start,range.count);
   this.#local=new Kernel({...shape,geometry:localGeometry});
   const localSnapshot=this.#local.writeSnapshot();this.#profile=localSnapshot.profile;this.#polygon=localSnapshot.polygonXY;
   this.#triangles=localSnapshot.triangles.map(t=>({...t,vertices:[0,1,2].map(j=>{const i=ix?ix.getX(3*t.sourceTriangle+j):3*t.sourceTriangle+j;return[p.getX(i),p.getY(i),p.getZ(i)];})}));
   this.#registration=Object.freeze({...this.#local.registration,model:registeredModel,center:Object.freeze([...center]),axes:Object.freeze([...axes]),frameArithmeticGuardM:64*Number.EPSILON*scale,physicalQualified:false,gasDomainQualified:false});
  }finally{localGeometry.dispose();}
 }
 #toLocal(p){return this.#axes.map(a=>Math.sign(a)*(p[Math.abs(a)-1]-this.#center[Math.abs(a)-1]));}
 get registration(){return this.#registration;}
 writeSnapshot(){return{registration:this.#registration,profileLocal:this.#profile.map(p=>[...p]),...(this.#polygon?{polygonLocalXY:this.#polygon.map(p=>[...p])}:{}),triangles:this.#triangles.map(t=>({...t,...(t.parameter?{parameter:[...t.parameter]}:{}),vertices:t.vertices.map(v=>[...v])}))};}
 classify(point){
  if(!validPoint(point))throw new RangeError('Finite supported world point required');
  const result=this.#local.classify(this.#toLocal(point)),frameArithmeticGuardM=Math.max(this.#registration.frameArithmeticGuardM,guard([point,this.#center])),distance=Math.max(0,result.canonicalBoundaryDistanceLowerM-frameArithmeticGuardM);
  return{...result,classification:distance<=result.uncertaintyM?'boundary-band':result.classification,canonicalBoundaryDistanceLowerM:distance,frameArithmeticGuardM,gasQualified:false};
 }
}
