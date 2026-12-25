import {OrbitalVehicle} from '../shuttle/OrbitalVehicle.js';
import {StationManeuver} from '../core/StationManeuver.js';
import {StationStepPartition} from '../shuttle/StationStepPartition.js';
import {ColliderMotionWindow} from '../shuttle/ColliderMotionWindow.js';
import {RigidSurfaceField} from '../shuttle/RigidSurfaceField.js';
import {RigidSolidClassifier} from '../shuttle/RigidSolidClassifier.js';
import {BoundedProxyIntervalExclusion} from '../shuttle/BoundedProxyIntervalExclusion.js';
import {ExclusionWorkBudget,hasOriginalInnerWorkBudget} from '../shuttle/ExclusionWorkBudget.js';
import {hasOriginalWindowFieldDataGuards,hasOriginalWindowCoverage,hasOriginalFieldQueryKernel} from '../shuttle/ProxyWindowGuards.js';
import {isMikoRigEnvelopeCurrent} from './MikoRigEnvelope.js';

/** Exclusion of an explicit closed rigid body against declared station proxies.
 * Actual RK4/Hermite intervals and original kernels only. This is not a proof
 * of animated-skin enclosure, render coverage, exact-ODE CCD or contact forces.
 * Caller owns the borrowed body meshes and one anchored window per world frame.
 */
export class MikoStationClearance {
  #vehicle; #trajectory; #surface; #solid; #exclusion; #partition=null; #partitionRevision=-1;
  #budget; #frame=-1; #window=null; #windowRevision; #margin; #maxSpans; #ready=false; #disposed=false;
  #partitionInfo={}; #work={};
  #bodyEnvelope; #bodyRoot;
  #result={status:'not-assessed',reason:null,frame:-1,spans:0,checkedSpans:0,fieldQueries:0,samples:0,
    initialSeeds:0,triangleTests:0,clearanceLowerBoundM:NaN,physicalImpactWitness:false};

  constructor({vehicle,trajectory,bodyRoot=null,bodyEnvelope=null,marginM=0.001,maxSpans=8,surfaceOptions={},solidOptions={},sweepOptions={},workLimits={fieldQueries:10000,seeds:10000,triangleTests:1000000,fieldNodes:100000,primitiveWork:1000000}}={}) {
    bodyRoot??=bodyEnvelope?.bodyRoot;
    if(!(vehicle instanceof OrbitalVehicle)||!(trajectory instanceof StationManeuver)||!bodyRoot?.isObject3D||
      !Number.isFinite(marginM)||marginM<0||marginM>1||!Number.isInteger(maxSpans)||maxSpans<1||maxSpans>256)throw new TypeError('Actual vehicle/station, closed rigid body and bounded clearance parameters required');
    if(bodyEnvelope!==null&&!isMikoRigEnvelopeCurrent(bodyEnvelope,bodyRoot))throw new Error('Invalid or stale model-bound enclosure');
    this.#bodyEnvelope=bodyEnvelope;this.#bodyRoot=bodyRoot;
    this.#vehicle=vehicle;this.#trajectory=trajectory;this.#margin=marginM;this.#maxSpans=maxSpans;
    this.#budget=new ExclusionWorkBudget(workLimits);
    try {
      // The copied proxy field carries its own arithmetic guard. A larger body
      // guard pays it; a window exceeding this still refuses in the solid query.
      this.#surface=new RigidSurfaceField(bodyRoot,{paddingM:1e-6,...surfaceOptions});
      this.#solid=new RigidSolidClassifier(this.#surface,solidOptions);
      if(this.#solid.stats.unqualifiedParts||this.#solid.stats.nonManifoldClosedParts||this.#solid.stats.ignoredDegenerateTriangles||
        this.#solid.parts.some(p=>!(p.signedVolumeM3>0)))throw new Error('Body requires closed positive nondegenerate per-part topology');
      this.#exclusion=new BoundedProxyIntervalExclusion(this.#solid,{...sweepOptions,reuseBoundary:true});
    }catch(error){this.#solid?.dispose();this.#surface?.dispose();throw error;}
  }

  #sourcesCurrent() {
    const w=this.#window,f=w?.field;
    return !this.#disposed && (this.#bodyEnvelope===null||isMikoRigEnvelopeCurrent(this.#bodyEnvelope,this.#bodyRoot))&&w instanceof ColliderMotionWindow && w.revision===this.#windowRevision &&
      hasOriginalWindowFieldDataGuards(w,f)&&hasOriginalWindowCoverage(w)&&hasOriginalFieldQueryKernel(f)&&
      w.isCurrent(this.#windowRevision)&&this.#solid.isCurrent()&&this.#budget.frame===this.#frame&&!this.#budget.exhausted&&
      (!this.#budget.innerFieldWork||hasOriginalInnerWorkBudget(this.#budget));
  }

  assess(window,frame) {
    this.#ready=false;const r=this.#result;r.status='invalid';r.reason='invalid-frame-window-or-body';r.frame=frame;
    r.spans=r.checkedSpans=r.fieldQueries=r.samples=r.initialSeeds=r.triangleTests=0;r.clearanceLowerBoundM=NaN;
    if(this.#disposed||!(window instanceof ColliderMotionWindow)||!Number.isSafeInteger(frame)||frame<0||frame<this.#frame)return false;
    if(frame>this.#frame){this.#budget.begin(frame);this.#frame=frame;this.#window=window;this.#windowRevision=window.revision;}
    else if(window!==this.#window||window.revision!==this.#windowRevision){r.reason='frame-window-replaced';return false;}
    if(!this.#sourcesCurrent())return false;
    if(!this.#partition)this.#partition=new StationStepPartition({step:this.#vehicle,trajectory:this.#trajectory,trial:true,reusable:true,maxSpans:this.#maxSpans});
    else this.#partition.refresh();
    this.#partition.writeInfo(this.#partitionInfo);
    if(this.#partitionInfo.status!=='resolved'){r.reason='station-partition:'+this.#partitionInfo.reason;return false;}
    this.#partitionRevision=this.#partition.revision;r.spans=this.#partitionInfo.count;let minimum=Infinity;
    for(let i=0;i<r.spans;i++){
      const interval=this.#partition.interval(i,this.#partitionRevision);
      if(!interval||!this.#sourcesCurrent()||!window.covers(interval.startTimeS,interval.endTimeS)){r.reason='stale-or-uncovered-partition';return false;}
      const q=this.#exclusion.query(window,interval,this.#margin,this.#budget);
      r.fieldQueries+=q.fieldQueries;r.samples+=q.samples;r.initialSeeds+=q.initialSeeds;r.triangleTests+=q.initialTriangleTests;
      if(q.status!=='clear-bounded-proxy-window'){r.status=q.status;r.reason=q.reason;return false;}
      minimum=Math.min(minimum,q.clearanceLowerBoundM);r.checkedSpans++;
    }
    if(!this.#sourcesCurrent()||!this.#partition.isCurrent(this.#partitionRevision)){r.reason='source-changed-after-assessment';return false;}
    this.#ready=true;r.status='clear-numerical-proxy-window';r.reason='initial-solid-and-all-boundary-spans';r.clearanceLowerBoundM=minimum;return true;
  }

  isCurrent() {
    if(!this.#ready||!this.#sourcesCurrent()||!this.#partition?.isCurrent(this.#partitionRevision)){this.#ready=false;return false;}
    return true;
  }

  invalidate(){this.#ready=false;}

  writeState(out) {
    Object.assign(out,this.#result);this.#budget.write(this.#work);
    out.workFrame=this.#work.frame;out.workFieldQueries=this.#work.fieldQueries;out.workSeeds=this.#work.seeds;
    out.workTriangleTests=this.#work.triangleTests;out.workFieldNodes=this.#work.fieldNodes;
    out.workPrimitiveWork=this.#work.primitiveWork;out.workExhausted=this.#work.exhausted;
    out.current=this.isCurrent();out.bodyParts=this.#solid.stats.parts;out.bodyTriangles=this.#surface.index?.length/3;
    out.modelEnvelopeBound=this.#bodyEnvelope!==null;
    return out;
  }

  dispose(){if(this.#disposed)return;this.#disposed=true;this.#ready=false;this.#partition?.dispose();this.#solid.dispose();this.#surface.dispose();}
}
