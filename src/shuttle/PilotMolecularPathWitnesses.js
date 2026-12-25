const KINDS=['source','departure','wall','returned','escaped','unresolved'];
const STRIDE=10;

/** Bounded cold diagnostic recorder. It consumes no random draws and receives
 * only copied scalar coordinates; records never participate in transport.
 * A truncated witness is explicit and must not be used as a complete path. */
export class PilotMolecularPathWitnesses{
 #ids;#targets;#matched;#buffer;#events=0;#dropped=0;#pathIndex=0;#paths=[];#matchingPaths=0;#totalPaths=0;
 constructor({targetSurfaceIds,maxPaths=8,maxEventsPerPath=128}={},surfaceIds){
  if(!Array.isArray(surfaceIds)||!surfaceIds.length||new Set(surfaceIds).size!==surfaceIds.length||surfaceIds.some(id=>typeof id!=='string'||!id.trim())||!Array.isArray(targetSurfaceIds)||!targetSurfaceIds.length||new Set(targetSurfaceIds).size!==targetSurfaceIds.length||targetSurfaceIds.some(id=>!surfaceIds.includes(id))||!Number.isInteger(maxPaths)||maxPaths<1||maxPaths>64||!Number.isInteger(maxEventsPerPath)||maxEventsPerPath<2||maxEventsPerPath>4096||maxPaths*maxEventsPerPath>65536)throw new RangeError('Invalid bounded molecular path witness configuration');
  this.#ids=[...surfaceIds];this.#targets=Uint8Array.from(surfaceIds,id=>targetSurfaceIds.includes(id)?1:0);this.#matched=new Uint8Array(surfaceIds.length);this.#buffer=new Float64Array(maxEventsPerPath*STRIDE);
  Object.defineProperty(this,'config',{value:Object.freeze({maxPaths,maxEventsPerPath,targetSurfaceIds:Object.freeze([...targetSurfaceIds])}),enumerable:true});
 }
 #record(kind,position,direction,surface=-1,triangle=-1,distance=0){
  if(this.#paths.length>=this.config.maxPaths)return;
  if(this.#events>=this.config.maxEventsPerPath){this.#dropped++;return;}
  const k=this.#events++*STRIDE,b=this.#buffer;
  b[k]=kind;b[k+1]=surface;b[k+2]=triangle;b[k+3]=distance;
  b[k+4]=position.x;b[k+5]=position.y;b[k+6]=position.z;
  b[k+7]=direction?.x??0;b[k+8]=direction?.y??0;b[k+9]=direction?.z??0;
 }
 begin(pathIndex,point,triangle){this.#pathIndex=pathIndex;this.#events=this.#dropped=0;this.#matched.fill(0);this.#record(0,point,null,-1,triangle);}
 departure(origin,direction){this.#record(1,origin,direction);}
 wall(surface,triangle,distance,point,direction){if(this.#targets[surface])this.#matched[surface]=1;this.#record(2,point,direction,surface,triangle,distance);}
 finish(terminal,point,direction,distance=0){
  this.#totalPaths++;const matched=this.#matched.some(Boolean);if(!matched)return;this.#matchingPaths++;
  if(this.#paths.length>=this.config.maxPaths)return;
  this.#record(terminal===1?3:terminal===0?4:5,point,direction,-1,-1,distance);
  const events=[],b=this.#buffer;
  for(let i=0;i<this.#events;i++){const k=i*STRIDE;events.push({kind:KINDS[b[k]],surfaceId:b[k+1]<0?null:this.#ids[b[k+1]],triangle:b[k+2],distanceM:b[k+3],positionM:Array.from(b.subarray(k+4,k+7)),direction:Array.from(b.subarray(k+7,k+10))});}
  this.#paths.push({pathIndex:this.#pathIndex,terminal:['escaped','returned','unresolved'][terminal],completeTrace:this.#dropped===0,droppedEvents:this.#dropped,matchedSurfaceIds:this.#ids.filter((_,i)=>this.#matched[i]),events});
 }
 writeState(){return{model:'bounded-molecular-path-witnesses',config:this.config,totalPaths:this.#totalPaths,matchingPaths:this.#matchingPaths,retainedPaths:this.#paths.length,omittedMatchingPaths:this.#matchingPaths-this.#paths.length,physicalQualified:false,paths:this.#paths.map(p=>({...p,matchedSurfaceIds:[...p.matchedSurfaceIds],events:p.events.map(e=>({...e,positionM:[...e.positionM],direction:[...e.direction]}))}))};}
}
