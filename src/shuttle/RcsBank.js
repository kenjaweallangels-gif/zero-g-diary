import {Vector3} from 'three';

/** Prototype symmetric 24-jet layout. Forces act on the vehicle, positions are metres
 * from its centre of mass. Continuous valves are an approximation, not a PWM model. */
export class RcsBank {
  constructor({armM=2,jetThrustN=100,ispS=240,positionsM=null}={}) {
    if(![armM,jetThrustN,ispS].every(v=>Number.isFinite(v)&&v>0))throw new RangeError('Invalid RCS hardware');
    if(positionsM!==null&&(positionsM.length!==72||!Array.from(positionsM).every(Number.isFinite)))throw new RangeError('RCS positions must contain24 finite body-frame metre vectors');
    this.armM=armM;this.ispS=ispS;this.count=24;
    this.positions=new Float64Array(72);this.directions=new Float64Array(72);
    this.columns=new Float64Array(144);this.levels=new Float64Array(24);this.norms=new Float64Array(24);
    this.force=new Vector3();this.torque=new Vector3();this.totalThrustN=0;this.massFlowKgS=0;
    this.residual=new Float64Array(6);this.jetThrustN=jetThrustN;
    const p=new Vector3(),f=new Vector3(),torque=new Vector3();let j=0;
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1])for(const a of [-1,1])for(const b of [-1,1]) {
      p.set(0,0,0);p.setComponent((axis+1)%3,a*armM);p.setComponent((axis+2)%3,b*armM);
      if(positionsM!==null)p.fromArray(positionsM,j*3);
      f.set(0,0,0);f.setComponent(axis,sign*jetThrustN);torque.crossVectors(p,f);
      p.toArray(this.positions,j*3);f.clone().normalize().toArray(this.directions,j*3);
      f.toArray(this.columns,j*6);torque.multiplyScalar(1/armM).toArray(this.columns,j*6+3);
      let norm=0;for(let k=0;k<6;k++)norm+=this.columns[j*6+k]**2;this.norms[j]=norm;j++;
    }
  }
  clear() {this.levels.fill(0);this.force.set(0,0,0);this.torque.set(0,0,0);this.totalThrustN=0;this.massFlowKgS=0;this.residual.fill(0);return this;}
  /** Bounded coordinate descent on force + torque/arm. Saturation leaves a measured
   * residual; no unavailable force or torque is silently applied. Not fuel-optimal. */
  solve(force,torque) {
    this.clear();const e=this.residual,c=this.columns;
    e[0]=force.x;e[1]=force.y;e[2]=force.z;e[3]=torque.x/this.armM;e[4]=torque.y/this.armM;e[5]=torque.z/this.armM;
    let nonzero=false;for(let k=0;k<6;k++)if(e[k]!==0)nonzero=true;if(!nonzero)return this;
    for(let pass=0;pass<24;pass++)for(let index=0;index<24;index++) {
      const j=pass%2?23-index:index,offset=j*6;let dot=0;
      for(let k=0;k<6;k++)dot+=c[offset+k]*e[k];
      const old=this.levels[j],next=Math.max(0,Math.min(1,old+dot/this.norms[j])),delta=next-old;this.levels[j]=next;
      for(let k=0;k<6;k++)e[k]-=c[offset+k]*delta;
    }
    for(let j=0;j<24;j++) {
      const u=this.levels[j],i=j*6;this.force.x+=u*c[i];this.force.y+=u*c[i+1];this.force.z+=u*c[i+2];
      this.torque.x+=u*c[i+3]*this.armM;this.torque.y+=u*c[i+4]*this.armM;this.torque.z+=u*c[i+5]*this.armM;this.totalThrustN+=u*this.jetThrustN;
    }
    this.massFlowKgS=this.totalThrustN/(this.ispS*9.80665);return this;
  }
}
