import {SurfaceNodeClearanceCache} from './SurfaceNodeClearanceCache.js';

/** Raw samples may prove only the old parent's mandatory-refinement decision.
 * This never returns a distance, clear bound or contact witness. The caller must
 * still run the original child geometry and exact fallback for uncertain cases. */
export class SurfaceRootRefinementCache extends SurfaceNodeClearanceCache{
  constructor(slots){
    if(!Number.isInteger(slots)||slots<64||slots>8192||(slots&(slots-1)))throw new RangeError('Power-of-two root cache slots64..8192 required');
    super(slots);this.slots=slots;this.faces=new Uint32Array(slots);this.storage=Object.freeze({data:this.data,tags:this.tags,faces:this.faces});this.probes=this.collisions=0;
  }
  get bytes(){return super.bytes+(this.faces?.byteLength||0);}
  resetCounts(){super.resetCounts();this.probes=this.collisions=0;}
  _slot(face){return(Math.imul(face,0x9e3779b1)>>>0)&(this.slots-1);}
  mustRefine(face,x,y,z,radius,marginM){
    this.probes++;if(!this.ready||!Number.isInteger(face)||face<0||face>0xffffffff||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>1e6||!Number.isFinite(radius)||radius<0||!Number.isFinite(marginM)||marginM<0||marginM>1e6)return false;
    const slot=this._slot(face);if(this.tags[slot]!==this.epoch)return false;if(this.faces[slot]!==face){this.collisions++;return false;}this.tests++;
    const k=slot*4,a=this.data,travel=Math.hypot(x-a[k],y-a[k+1],z-a[k+2]),error=2*this.fieldGuardM+256*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z)+Math.abs(a[k])+Math.abs(a[k+1])+Math.abs(a[k+2])+Math.abs(a[k+3])+travel+radius+marginM+this.surfacePaddingM),lo=a[k+3]-travel-error,hi=a[k+3]+travel+error;
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo< -1e6||hi>1e6)return false;
    // This minimum guard is no larger than the exact guard with abs(d) inserted.
    // Lower d+guard excludes contact; upper d-radius-guard excludes clear. Extra
    // decision slack keeps both comparisons away from floating-point equality.
    const guard=this.surfacePaddingM+128*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z)+radius),round=64*Number.EPSILON*(1+Math.abs(lo)+Math.abs(hi)+radius+marginM+guard);
    if(!(lo+guard>marginM+round&&hi-radius-guard<marginM-round))return false;this.hits++;return true;
  }
  storeRoot(face,x,y,z,d){
    if(!this.ready||!Number.isInteger(face)||face<0||face>0xffffffff)return;const slot=this._slot(face),before=this.stores;super.store(slot,x,y,z,d);if(this.stores!==before)this.faces[slot]=face;
  }
  writeInfo(out){super.writeInfo(out);out.slots=this.slots;out.probes=this.probes;out.collisions=this.collisions;return out;}
  dispose(){super.dispose();this.faces=null;}
}
