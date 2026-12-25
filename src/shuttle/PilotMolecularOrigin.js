import {Ray,Vector3,DoubleSide} from 'three';

/** Cold numerical origin displacement, not a gas/material classifier. The
 * incident/source triangle alone is excluded from a swept normal segment.
 * Any other inlet or wall can shorten the displacement. Coincident barriers
 * and an unrepresentable displacement refuse the path, never tunnel through.
 * Subsequent travel MUST query from near=0: epsilon is an offset budget, not
 * permission to ignore real nearby collisions. BVH raycast arrays are cold QA. */
export class PilotMolecularOrigin{
 #wall;#inlet;#ray=new Ray();#candidate=new Vector3();#epsilon;#attempts=0;#reduced=0;#refused=0;#minimum=Infinity;
 constructor(wallTree,inletTree,epsilonM){
  if((wallTree!==null&&typeof wallTree?.raycast!=='function')||typeof inletTree?.raycast!=='function'||!Number.isFinite(epsilonM)||epsilonM<=0||epsilonM>.001)throw new RangeError('Triangle trees and an explicit offset budget are required');
  this.#wall=wallTree;this.#inlet=inletTree;this.#epsilon=epsilonM;
 }
 place(out,point,normal,sourceWallTriangle=-1,sourceInletTriangle=-1){
  this.#attempts++;this.obstacleKind=null;this.obstacleTriangle=-1;this.obstacleDistanceM=null;this.appliedOffsetM=0;this.reason=null;
  this.#ray.origin.copy(point);this.#ray.direction.copy(normal);let distance=Infinity;
  for(const [tree,kind,skip]of [[this.#wall,'wall',sourceWallTriangle],[this.#inlet,'inlet',sourceInletTriangle]]){
   if(!tree)continue;
   for(const hit of tree.raycast(this.#ray,DoubleSide,0,this.#epsilon))if(hit.faceIndex!==skip&&hit.distance<distance){distance=hit.distance;this.obstacleKind=kind;this.obstacleTriangle=hit.faceIndex;this.obstacleDistanceM=distance;}
  }
  const step=Math.min(this.#epsilon,distance/2);
  if(!(step>0)){this.reason='coincident-offset-barrier';this.#refused++;return false;}
  this.#candidate.copy(this.#ray.origin).addScaledVector(this.#ray.direction,step);
  if(this.#candidate.equals(this.#ray.origin)){this.reason='unrepresentable-offset';this.#refused++;return false;}
  out.copy(this.#candidate);
  this.appliedOffsetM=step;this.#minimum=Math.min(this.#minimum,step);if(step<this.#epsilon)this.#reduced++;return true;
 }
 writeState(){return{model:'clearance-limited-normal-offset',requestedOffsetM:this.#epsilon,attempts:this.#attempts,reduced:this.#reduced,refused:this.#refused,minimumAppliedOffsetM:this.#minimum===Infinity?null:this.#minimum,travelNearM:0,materialSideQualified:false};}
}
