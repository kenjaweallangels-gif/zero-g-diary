import {ConvexPointSupport} from './ConvexDistance.js';

/** Exact convex sectors of a closed annular polygon frustum. Radii are face
 * apothems, not circumscribed vertex radii. Inner/outer segment ends may have different axial positions
 * at a mitered corner; each profile quad must be convex; internal cell boundaries are not exposed contact surfaces.
 * Cold construction only. No material law, manifold or dynamics is inferred. */
export function createFacetedMaterialCells({id,facets,phaseRad,inner0,inner1,outer0,outer1,z0,z1,outerZ0=z0,outerZ1=z1,metadata=null}){
  if(typeof id!=='string'||!id||!Number.isInteger(facets)||facets<3||facets>1024||![phaseRad,inner0,inner1,outer0,outer1,z0,z1,outerZ0,outerZ1].every(Number.isFinite)||!(inner0>0&&inner1>0&&outer0>inner0&&outer1>inner1&&z1>z0&&outerZ1>outerZ0))throw new RangeError('Invalid positive faceted material band');
  const profile=[[inner0,z0],[outer0,outerZ0],[outer1,outerZ1],[inner1,z1]];let sweptMoment=0;
  for(let i=0;i<4;i++){const a=profile[i],b=profile[(i+1)%4],c=profile[(i+2)%4],ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-b[0],vy=c[1]-b[1];if(ux*vy-uy*vx < -64*Number.EPSILON*Math.hypot(ux,uy)*Math.hypot(vx,vy))throw new RangeError('Material profile must be convex');sweptMoment+=(b[1]-a[1])*(a[0]*a[0]+a[0]*b[0]+b[0]*b[0]);}
  const cells=[],step=2*Math.PI/facets,cos=Math.cos(Math.PI/facets),cellVolumeM3=Math.tan(Math.PI/facets)*sweptMoment/3;
  if(!(cellVolumeM3>0))throw new RangeError('Material profile must have positive volume');
  for(let facet=0;facet<facets;facet++){
    const points=[];for(let end=0;end<2;end++)for(let side=0;side<2;side++){const r=side?(end?outer1:outer0):(end?inner1:inner0),z=side?(end?outerZ1:outerZ0):(end?z1:z0);for(const a of[phaseRad+facet*step,phaseRad+(facet+1)*step])points.push(r/cos*Math.cos(a),r/cos*Math.sin(a),z);}
    const support=new ConvexPointSupport(points),center=[0,0,0],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<8;i++)for(let k=0;k<3;k++){const value=points[i*3+k];center[k]+=value/8;min[k]=Math.min(min[k],value);max[k]=Math.max(max[k],value);}
    let radiusM=0;for(let i=0;i<8;i++)radiusM=Math.max(radiusM,Math.hypot(points[i*3]-center[0],points[i*3+1]-center[1],points[i*3+2]-center[2]));
    cells.push({id:`${id}:${facet}`,facet,support,boundCenterBodyM:Object.freeze(center),radiusM,bounds:Object.freeze({min:Object.freeze(min),max:Object.freeze(max)}),volumeM3:cellVolumeM3,metadata});
  }
  return cells;
}
