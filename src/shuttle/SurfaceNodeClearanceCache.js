const LIMIT=1e6;

/** Raw exact field samples, not contact authority. A hit can only prove a clear
 * sphere bound using the field's1-Lipschitz contract and arithmetic allowance.
 * Scope validation belongs to the concrete surface entry. Storage is cold-owned. */
export class SurfaceNodeClearanceCache{
  constructor(count){
    if(!Number.isSafeInteger(count)||count<1||count>1048576)throw new RangeError('Bounded surface node count required');
    this.data=new Float64Array(count*4);this.tags=new Uint32Array(count);this.storage=Object.freeze({data:this.data,tags:this.tags});this.epoch=1;this.ready=false;this.disposed=false;this.resets=0;this.tests=this.hits=this.stores=0;this.window=this.field=this.query=null;
  }
  get bytes(){return(this.data?.byteLength||0)+(this.tags?.byteLength||0);}
  invalidate(){
    this.ready=false;this.window=this.field=this.query=null;if(this.disposed)return;
    if(this.epoch===0xffffffff){this.tags.fill(0);this.epoch=1;}else this.epoch++;this.resets++;
  }
  resetCounts(){this.tests=this.hits=this.stores=0;}
  bind(window,revision,field,fieldRevision,fieldGuardM,surfacePaddingM,query){
    this.resetCounts();if(this.disposed)return false;
    if(!window||!field||typeof query!=='function'||!Number.isFinite(fieldGuardM)||fieldGuardM<0||!Number.isFinite(surfacePaddingM)||surfacePaddingM<1e-8){this.invalidate();return false;}
    if(!this.ready||this.window!==window||!Object.is(this.windowRevision,revision)||this.field!==field||!Object.is(this.fieldRevision,fieldRevision)||!Object.is(this.fieldGuardM,fieldGuardM)||!Object.is(this.surfacePaddingM,surfacePaddingM)||this.query!==query||this.startTimeS!==window.startTimeS||this.endTimeS!==window.endTimeS||this.timePaddingS!==window.timePaddingS||this.durationS!==window.durationS){
      this.invalidate();this.window=window;this.windowRevision=revision;this.field=field;this.fieldRevision=fieldRevision;this.fieldGuardM=fieldGuardM;this.surfacePaddingM=surfacePaddingM;this.query=query;this.startTimeS=window.startTimeS;this.endTimeS=window.endTimeS;this.timePaddingS=window.timePaddingS;this.durationS=window.durationS;this.ready=true;
    }return true;
  }
  clearLower(node,x,y,z,radius,marginM){
    this.tests++;if(!Number.isFinite(radius)||radius<0||!Number.isFinite(marginM)||marginM<0||marginM>LIMIT||!this.ready||this.tags[node]!==this.epoch||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>LIMIT)return NaN;
    const k=node*4,a=this.data,dx=x-a[k],dy=y-a[k+1],dz=z-a[k+2],distance=Math.hypot(dx,dy,dz),error=2*this.fieldGuardM+256*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z)+Math.abs(a[k])+Math.abs(a[k+1])+Math.abs(a[k+2])+Math.abs(a[k+3])+distance+radius+marginM+this.surfacePaddingM),lo=a[k+3]-distance-error,hi=a[k+3]+distance+error;
    // Keep the exact field domain: an old in-range sample cannot authorize an
    // out-of-range new value. No cached lower can manufacture a contact witness.
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<=0||hi>LIMIT)return NaN;
    const guard=this.surfacePaddingM+128*Number.EPSILON*(1+Math.abs(x)+Math.abs(y)+Math.abs(z)+Math.max(Math.abs(lo),Math.abs(hi))+radius),lower=lo-radius-guard;
    if(!(lower>marginM))return NaN;this.hits++;return lower;
  }
  store(node,x,y,z,d){
    if(!this.ready||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z),Math.abs(d))>LIMIT||!Number.isFinite(d))return;
    const k=node*4;this.data[k]=x;this.data[k+1]=y;this.data[k+2]=z;this.data[k+3]=d;this.tags[node]=this.epoch;this.stores++;
  }
  writeInfo(out){if(!out||typeof out!=='object')throw new TypeError('Caller-owned cache info required');out.bytes=this.bytes;out.epoch=this.epoch;out.ready=this.ready;out.tests=this.tests;out.hits=this.hits;out.stores=this.stores;out.resets=this.resets;return out;}
  dispose(){if(this.disposed)return;this.invalidate();this.disposed=true;this.data=this.tags=this.storage=null;}
}
