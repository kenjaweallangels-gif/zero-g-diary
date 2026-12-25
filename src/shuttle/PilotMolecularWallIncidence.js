/** Cold bounded diagnostic of the ORIGINAL triangle winding at wall hits.
 * Positive incidence is a back-face hit before the two-sided transport flips
 * its reflection normal. Winding is not automatically physical material/gas
 * ownership. This observer never changes a path, normal, energy or random draw. */
export class PilotMolecularWallIncidence{
 #ids;#counts;#witnesses=[];#omitted=0;
 constructor(options={},surfaceIds){
  if(!options||typeof options!=='object'||Array.isArray(options))throw new RangeError('Incidence options must be an object');
  const {grazingCosineTolerance=1e-10,maxWitnesses=16}=options;
  if(!Array.isArray(surfaceIds)||new Set(surfaceIds).size!==surfaceIds.length||surfaceIds.some(id=>typeof id!=='string'||!id.trim())||!Number.isFinite(grazingCosineTolerance)||grazingCosineTolerance<0||grazingCosineTolerance>1e-3||!Number.isInteger(maxWitnesses)||maxWitnesses<0||maxWitnesses>64)throw new RangeError('Explicit identities and bounded incidence diagnostics required');
  this.#ids=[...surfaceIds];this.#counts=new Float64Array(3*surfaceIds.length);
  Object.defineProperty(this,'config',{value:Object.freeze({grazingCosineTolerance,maxWitnesses}),enumerable:true});
 }
 record(pathIndex,surface,triangle,distanceM,point,direction,normal){
  if(!Number.isSafeInteger(pathIndex)||pathIndex<0||!Number.isInteger(surface)||surface<0||surface>=this.#ids.length||!Number.isSafeInteger(triangle)||triangle<0||!Number.isFinite(distanceM)||distanceM<0)throw new RangeError('Invalid incidence event');
  if(!Number.isFinite(point?.x)||!Number.isFinite(point?.y)||!Number.isFinite(point?.z)||!Number.isFinite(direction?.x)||!Number.isFinite(direction?.y)||!Number.isFinite(direction?.z)||!Number.isFinite(normal?.x)||!Number.isFinite(normal?.y)||!Number.isFinite(normal?.z))throw new RangeError('Finite wall vectors required');
  const dl=direction.x**2+direction.y**2+direction.z**2,nl=normal.x**2+normal.y**2+normal.z**2;
  if(Math.abs(dl-1)>1e-6||Math.abs(nl-1)>1e-6)throw new RangeError('Unit incident direction and winding normal required');
  const dot=Math.max(-1,Math.min(1,direction.x*normal.x+direction.y*normal.y+direction.z*normal.z)),t=this.config.grazingCosineTolerance,kind=dot < -t?0:dot>t?1:2,k=3*surface+kind;
  if(this.#counts[k]>=Number.MAX_SAFE_INTEGER)throw new RangeError('Incidence counter overflow');
  this.#counts[k]++;
  if(kind!==0){
   if(this.#witnesses.length<this.config.maxWitnesses)this.#witnesses.push({pathIndex,surfaceId:this.#ids[surface],triangle,kind:kind===1?'back-winding':'grazing-band',normalDotDirection:dot,distanceM,positionM:[point.x,point.y,point.z],direction:[direction.x,direction.y,direction.z],windingNormal:[normal.x,normal.y,normal.z]});
   else this.#omitted++;
  }
 }
 writeState(){
  const surfaces=this.#ids.map((id,i)=>({id,frontWindingHits:this.#counts[3*i],backWindingHits:this.#counts[3*i+1],grazingHits:this.#counts[3*i+2]}));
  return{model:'original-triangle-winding-incidence',config:this.config,surfaces,totals:surfaces.reduce((a,s)=>({frontWindingHits:a.frontWindingHits+s.frontWindingHits,backWindingHits:a.backWindingHits+s.backWindingHits,grazingHits:a.grazingHits+s.grazingHits}),{frontWindingHits:0,backWindingHits:0,grazingHits:0}),witnesses:this.#witnesses.map(w=>({...w,positionM:[...w.positionM],direction:[...w.direction],windingNormal:[...w.windingNormal]})),omittedWitnesses:this.#omitted,materialSideQualified:false,gasDomainQualified:false};
 }
}
