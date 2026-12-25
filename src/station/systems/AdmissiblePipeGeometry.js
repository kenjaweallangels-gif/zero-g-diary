import * as T from 'three';

const TubeGeometry=T.ExactTubeGeometry||T.TubeGeometry;
const MINIMUM_RADIUS_FACTOR=1.25,MAX_RINGS=8192;

/** Minimum radius of a quadratic's regular centreline, including its interior extremum. */
function quadraticRadius(curve){
 const velocity=curve.v1.clone().sub(curve.v0).multiplyScalar(2),change=curve.v2.clone().sub(curve.v1).multiplyScalar(2).sub(velocity),cross=new T.Vector3().crossVectors(velocity,change).length();
 const t=change.lengthSq()>0?T.MathUtils.clamp(-velocity.dot(change)/change.lengthSq(),0,1):0,speed=velocity.addScaledVector(change,t).length();
 if(speed<1e-12)throw new RangeError('Pipe centreline has a stationary/reversing tangent');
 return cross>0?speed**3/cross:Infinity;
}

/** TubeGeometry must sample each physical bend, not evenly skip it along a long route. */
class SampledPipeCurve extends T.Curve{
 constructor(pieces,rings){super();this.type='SampledPipeCurve';this.pieces=pieces;this.rings=rings;}
 _sample(u){
  const x=T.MathUtils.clamp(u,0,1)*(this.rings.length-1),i=Math.min(Math.floor(x),this.rings.length-2),f=x-i,a=this.rings[i],b=this.rings[i+1];
  return{curve:this.pieces[b.piece],t:a.piece===b.piece?a.t+(b.t-a.t)*f:b.t*f};
 }
 getPointAt(u,out=new T.Vector3()){const s=this._sample(u);return s.curve.getPoint(s.t,out);}
 getTangentAt(u,out=new T.Vector3()){const s=this._sample(u);return s.curve.getTangent(s.t,out);}
 getPoint(u,out){return this.getPointAt(u,out);}
 getTangent(u,out){return this.getTangentAt(u,out);}
}

/** Authored local regularity and bend sampling, not global self-clearance, pipe wall,
 * pressure/flow, material or load qualification. Unselected legacy pipes stay unchanged. */
export function admissiblePipeGeometry(points,radius,{bendLimit=.045,radialSegments=8}={}){
 if(!Array.isArray(points)||points.length<2||points.length>256||!Number.isFinite(radius)||radius<=0||!Number.isFinite(bendLimit)||bendLimit<=0||!Number.isInteger(radialSegments)||radialSegments<6)throw new RangeError('Invalid authored pipe geometry');
 const p=[];for(const value of points){const v=value?.isVector3?value.clone():Array.isArray(value)&&value.length===3?new T.Vector3(...value):null;if(!v||!v.toArray().every(Number.isFinite))throw new RangeError('Pipe points must be finite metre coordinates');if(!p.length||!v.equals(p.at(-1)))p.push(v);}
 if(p.length<2||p[0].equals(p.at(-1)))throw new RangeError('Pipe requires distinct endpoints');
 const pieces=[],bends=[];let start=p[0],minimumRadius=Infinity;
 const line=(a,b)=>{if(a.distanceToSquared(b)>1e-20)pieces.push(new T.LineCurve3(a.clone(),b.clone()));};
 for(let i=1;i<p.length-1;i++){
  const incoming=p[i].clone().sub(p[i-1]),outgoing=p[i+1].clone().sub(p[i]),before=incoming.length(),after=outgoing.length();incoming.divideScalar(before);outgoing.divideScalar(after);
  const angle=Math.acos(T.MathUtils.clamp(incoming.dot(outgoing),-1,1));if(angle<1e-8)continue;if(angle>Math.PI-1e-6)throw new RangeError('Pipe cannot reverse at a routing point');
  const trim=Math.min(bendLimit,before*.49,after*.49),a=p[i].clone().addScaledVector(incoming,-trim),b=p[i].clone().addScaledVector(outgoing,trim),bend=new T.QuadraticBezierCurve3(a,p[i].clone(),b),r=quadraticRadius(bend);
  if(r<radius*MINIMUM_RADIUS_FACTOR)throw new RangeError('Pipe bend '+i+' radius '+r+'m is below '+(radius*MINIMUM_RADIUS_FACTOR)+'m');
  line(start,a);pieces.push(bend);bends.push({point:i,radiusM:r,trimM:trim});minimumRadius=Math.min(minimumRadius,r);start=b;
 }
 line(start,p.at(-1));if(!pieces.length)throw new RangeError('Pipe route has no regular length');
 const rings=[{piece:0,t:0}],maximumTurn=Math.PI/24,maximumSag=Math.min(radius*.02,.0005);
 for(let i=0;i<pieces.length;i++){
  const c=pieces[i];if(c.isLineCurve3){rings.push({piece:i,t:1});continue;}
  const divide=(a,b,depth)=>{const mid=(a+b)/2,pa=c.getPoint(a),pb=c.getPoint(b),pm=c.getPoint(mid),sag=pm.distanceTo(pa.clone().lerp(pb,.5)),angle=c.getTangent(a).angleTo(c.getTangent(b));
   if(sag<=maximumSag&&angle<=maximumTurn){rings.push({piece:i,t:b});if(rings.length>MAX_RINGS)throw new RangeError('Pipe sampling budget exceeded');return;}
   if(depth>=16)throw new RangeError('Pipe bend cannot meet sampling bounds');divide(a,mid,depth+1);divide(mid,b,depth+1);
  };divide(0,1,0);
 }
 if(rings.length>MAX_RINGS)throw new RangeError('Pipe sampling budget exceeded');
 const path=new SampledPipeCurve(pieces,rings),geometry=new TubeGeometry(path,rings.length-1,radius,radialSegments,false);
 // Keep axial UV density tied to the sampled centreline instead of adaptive ring index.
 const lengths=[0],previous=new T.Vector3(),point=new T.Vector3();path.getPointAt(0,previous);
 for(let i=1;i<rings.length;i++){path.getPointAt(i/(rings.length-1),point);lengths.push(lengths.at(-1)+point.distanceTo(previous));previous.copy(point);}
 const sampledLength=lengths.at(-1);for(let i=0;i<rings.length;i++)for(let j=0;j<=radialSegments;j++)geometry.attributes.uv.setX(i*(radialSegments+1)+j,lengths[i]/sampledLength);
 if(!geometry.attributes.position.array.every(Number.isFinite)||!geometry.attributes.normal.array.every(Number.isFinite)){geometry.dispose();throw new RangeError('Pipe does not have finite render buffers');}
 geometry.userData.admissiblePipe={radiusM:radius,sampledCentrelineLengthM:sampledLength,minimumRadiusFactor:MINIMUM_RADIUS_FACTOR,minimumCurvatureRadiusM:Number.isFinite(minimumRadius)?minimumRadius:null,maximumRadiusCurvatureProduct:Number.isFinite(minimumRadius)?radius/minimumRadius:0,bends,rings:rings.length,maximumBendTurnRad:maximumTurn,maximumBendSagM:maximumSag,endpointsM:[p[0].toArray(),p.at(-1).toArray()],wallAndPressureQualified:false,globalClearanceQualified:false};
 return geometry;
}
