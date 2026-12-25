import {SurfaceNodeClearanceCache} from './SurfaceNodeClearanceCache.js';

/** Bounded direct-mapped raw samples for adaptive triangle clear skips. Keys
 * select nearby samples, not geometric authority: the current point/radius must
 * still pass the guarded Lipschitz lower bound. Hash collisions simply miss. */
export class SurfaceTriangleClearanceCache extends SurfaceNodeClearanceCache{
  constructor(slots){
    if(!Number.isInteger(slots)||slots<64||slots>8192||(slots&(slots-1)))throw new RangeError('Power-of-two triangle cache slots64..8192 required');
    super(slots);this.slots=slots;this.faces=new Uint32Array(slots);this.paths=new Float64Array(slots);this.storage=Object.freeze({data:this.data,tags:this.tags,faces:this.faces,paths:this.paths});this.probes=this.collisions=0;
  }
  get bytes(){return super.bytes+(this.faces?.byteLength||0)+(this.paths?.byteLength||0);}
  resetCounts(){super.resetCounts();this.probes=this.collisions=0;}
  _slot(face,path){return((Math.imul(face,0x9e3779b1)^Math.imul(path>>>0,0x85ebca6b)^Math.floor(path/4294967296))>>>0)&(this.slots-1);}
  clearTriangleLower(face,path,x,y,z,radius,marginM){
    this.probes++;if(!this.ready||!Number.isInteger(face)||face<0||face>0xffffffff||!Number.isSafeInteger(path)||path<2||path>=2**41)return NaN;
    const slot=this._slot(face,path);if(this.tags[slot]!==this.epoch)return NaN;if(this.faces[slot]!==face||this.paths[slot]!==path){this.collisions++;return NaN;}
    return super.clearLower(slot,x,y,z,radius,marginM);
  }
  storeTriangle(face,path,x,y,z,d){
    if(!this.ready||!Number.isInteger(face)||face<0||face>0xffffffff||!Number.isSafeInteger(path)||path<2||path>=2**41)return;
    const slot=this._slot(face,path),before=this.stores;super.store(slot,x,y,z,d);if(this.stores!==before){this.faces[slot]=face;this.paths[slot]=path;}
  }
  writeInfo(out){super.writeInfo(out);out.slots=this.slots;out.probes=this.probes;out.collisions=this.collisions;return out;}
  dispose(){super.dispose();this.faces=this.paths=null;}
}
