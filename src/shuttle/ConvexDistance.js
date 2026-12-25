import {Vector3,Quaternion} from 'three';
const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const inRange=v=>finite3(v)&&Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=1e6;

/** Explicit CONVEX hull of copied body-frame points. A hollow mesh/compound must
 * be decomposed into convex solids before this adapter; taking its hull fills
 * its holes. Vertex/pose storage is read-only; use setPose for a rigid shared
 * metre frame, never raw ECI km. */
export class ConvexPointSupport{
  constructor(points){
    if(!points||points.length<3||points.length%3)throw new TypeError('Convex support requires finite xyz points');
    this.points=Float64Array.from(points);for(let i=0;i<this.points.length;i++)if(!Number.isFinite(this.points[i])||Math.abs(this.points[i])>1e6)throw new RangeError('Invalid convex vertex');
    this.position=new Vector3();this.quaternion=new Quaternion();this._inverse=new Quaternion();this._direction=new Vector3();this._sum=new Vector3();
  }
  setPose(position,quaternion){if(!inRange(position)||!quaternion?.isQuaternion||!Number.isFinite(quaternion.lengthSq())||Math.abs(quaternion.lengthSq()-1)>1e-9)throw new RangeError('A finite rigid metre pose is required');this.position.copy(position);this.quaternion.copy(quaternion).normalize();this._inverse.copy(this.quaternion).conjugate();return this;}
  support(direction,out){
    if(!finite3(direction)||!Number.isFinite(direction.lengthSq())||direction.lengthSq()===0)throw new RangeError('Invalid convex support direction');
    if(!inRange(this.position)||this._inverse.x!==-this.quaternion.x||this._inverse.y!==-this.quaternion.y||this._inverse.z!==-this.quaternion.z||this._inverse.w!==this.quaternion.w)throw new Error('Convex pose changed outside setPose');
    const d=this._direction.copy(direction).applyQuaternion(this._inverse),p=this.points,s=this._sum;let best=-Infinity,count=0;s.set(0,0,0);
    for(let i=0;i<p.length;i+=3){const value=p[i]*d.x+p[i+1]*d.y+p[i+2]*d.z;if(value>best){best=value;count=1;s.set(p[i],p[i+1],p[i+2]);}else if(value===best){count++;s.x+=p[i];s.y+=p[i+1];s.z+=p[i+2];}}
    return out.copy(s).multiplyScalar(1/count).applyQuaternion(this.quaternion).add(this.position);
  }
}

/** Support/simplex distance in one shared rigid metre frame. The exhaustive
 * <=15 simplex-face candidates are an authored distance subalgorithm, not an
 * implementation copied from a library. Feasible convex combinations give
 * upper bounds; a support plane in the opposite direction gives a lower bound.
 * Both bounds include an arithmetic guard. Ill conditioning/iteration limits
 * return unresolved; near means within tolerance, NOT penetration/EPA/TOI.
 * Caller must supply exact finite support of nonempty compact CONVEX solids.
 * References: Gilbert/Johnson/Keerthi1988; Linahan2015 arXiv:1505.07873.
 */
export class ConvexDistance{
  constructor({toleranceM=1e-7,maxIterations=96,paddingM=1e-8}={}){
    if(!Number.isFinite(toleranceM)||toleranceM<1e-8||!Number.isFinite(paddingM)||paddingM<1e-8||!Number.isInteger(maxIterations)||maxIterations<1)throw new RangeError('Invalid convex distance limits');
    this.toleranceM=toleranceM;this.maxIterations=maxIterations;this.paddingM=paddingM;
    this._simplex=new Float64Array(36);this._weights=new Float64Array(4);this._best=new Float64Array(4);this._subset=new Int32Array(4);
    this._a=new Vector3();this._b=new Vector3();this._direction=new Vector3();this._opposite=new Vector3();this._closest=new Vector3();
    this.result={status:'unresolved',reason:'not-queried',iterations:0,supportCalls:0,lowerBoundM:0,upperBoundM:Infinity,simplexSize:0,pointA:new Vector3(),pointB:new Vector3(),normalBtoA:new Vector3()};
  }
  _support(a,b,d,slot){
    this._a.set(NaN,NaN,NaN);this._b.set(NaN,NaN,NaN);a.support(d,this._a);this._opposite.copy(d).negate();b.support(this._opposite,this._b);this.result.supportCalls+=2;
    if(!inRange(this._a)||!inRange(this._b))throw new RangeError('Invalid convex support output');const s=this._simplex,k=slot*9;
    s[k]=this._a.x-this._b.x;s[k+1]=this._a.y-this._b.y;s[k+2]=this._a.z-this._b.z;s[k+3]=this._a.x;s[k+4]=this._a.y;s[k+5]=this._a.z;s[k+6]=this._b.x;s[k+7]=this._b.y;s[k+8]=this._b.z;
  }
  _reduce(count){
    const s=this._simplex,w=this._weights,best=this._best,ids=this._subset;let bestNorm=Infinity;
    for(let mask=1;mask<(1<<count);mask++){
      let n=0;for(let i=0;i<count;i++){w[i]=0;if(mask&(1<<i))ids[n++]=i;}
      const i0=ids[0],k0=i0*9,ax=s[k0],ay=s[k0+1],az=s[k0+2];w[i0]=1;
      if(n>1){const k1=ids[1]*9,ux=s[k1]-ax,uy=s[k1+1]-ay,uz=s[k1+2]-az,uu=ux*ux+uy*uy+uz*uz,ru=-(ax*ux+ay*uy+az*uz);if(!(uu>1e-30))continue;
        if(n===2){const t=ru/uu;w[i0]=1-t;w[ids[1]]=t;}
        else{const k2=ids[2]*9,vx=s[k2]-ax,vy=s[k2+1]-ay,vz=s[k2+2]-az,vv=vx*vx+vy*vy+vz*vz,uv=ux*vx+uy*vy+uz*vz,rv=-(ax*vx+ay*vy+az*vz);
          if(n===3){const det=uu*vv-uv*uv;if(!(det>32*Number.EPSILON*uu*vv))continue;const t=(ru*vv-rv*uv)/det,u=(rv*uu-ru*uv)/det;w[i0]=1-t-u;w[ids[1]]=t;w[ids[2]]=u;}
          else{const k3=ids[3]*9,wx=s[k3]-ax,wy=s[k3+1]-ay,wz=s[k3+2]-az,ww=wx*wx+wy*wy+wz*wz,cx=vy*wz-vz*wy,cy=vz*wx-vx*wz,cz=vx*wy-vy*wx,det=ux*cx+uy*cy+uz*cz;if(!(det*det>64*Number.EPSILON*uu*vv*ww))continue;
            const t=-(ax*cx+ay*cy+az*cz)/det,u=-(ux*(ay*wz-az*wy)+uy*(az*wx-ax*wz)+uz*(ax*wy-ay*wx))/det,v=-(ux*(vy*az-vz*ay)+uy*(vz*ax-vx*az)+uz*(vx*ay-vy*ax))/det;w[i0]=1-t-u-v;w[ids[1]]=t;w[ids[2]]=u;w[ids[3]]=v;
          }
        }
      }
      let sum=0,valid=true;for(let i=0;i<count;i++){if(!Number.isFinite(w[i])||w[i]<-1e-12){valid=false;break;}w[i]=Math.max(0,w[i]);sum+=w[i];}if(!valid||!(sum>0))continue;
      let x=0,y=0,z=0;for(let i=0;i<count;i++){w[i]/=sum;x+=w[i]*s[i*9];y+=w[i]*s[i*9+1];z+=w[i]*s[i*9+2];}const norm=x*x+y*y+z*z;if(norm<bestNorm){bestNorm=norm;for(let i=0;i<count;i++)best[i]=w[i];}
    }
    if(!Number.isFinite(bestNorm))return 0;
    this._closest.set(0,0,0);const r=this.result;r.pointA.set(0,0,0);r.pointB.set(0,0,0);let kept=0;
    for(let i=0;i<count;i++)if(best[i]>0){const k=i*9,weight=best[i];this._closest.x+=weight*s[k];this._closest.y+=weight*s[k+1];this._closest.z+=weight*s[k+2];r.pointA.x+=weight*s[k+3];r.pointA.y+=weight*s[k+4];r.pointA.z+=weight*s[k+5];r.pointB.x+=weight*s[k+6];r.pointB.y+=weight*s[k+7];r.pointB.z+=weight*s[k+8];if(kept!==i)for(let j=0;j<9;j++)s[kept*9+j]=s[k+j];kept++;}
    return kept;
  }
  query(a,b){
    const r=this.result;r.status='unresolved';r.reason='';r.iterations=r.supportCalls=r.simplexSize=0;r.lowerBoundM=0;r.upperBoundM=Infinity;r.pointA.set(0,0,0);r.pointB.set(0,0,0);r.normalBtoA.set(0,0,0);
    if(typeof a?.support!=='function'||typeof b?.support!=='function'){r.status='invalid';r.reason='support-provider';return r;}
    try{
      this._direction.set(1,0,0);this._support(a,b,this._direction,0);let count=1;
      for(let iteration=0;iteration<this.maxIterations;iteration++){
        count=this._reduce(count);r.iterations=iteration+1;r.simplexSize=count;if(!count){r.reason='degenerate-simplex';return r;}
        const distance=this._closest.length(),magnitude=Math.max(Math.abs(r.pointA.x),Math.abs(r.pointA.y),Math.abs(r.pointA.z),Math.abs(r.pointB.x),Math.abs(r.pointB.y),Math.abs(r.pointB.z)),guard=this.paddingM+256*Number.EPSILON*(1+magnitude+distance);r.upperBoundM=distance+guard;
        if(r.upperBoundM<=this.toleranceM){r.status='near';r.reason='within-tolerance';r.lowerBoundM=0;return r;}
        if(distance===0){r.reason='arithmetic-floor';r.lowerBoundM=0;return r;}
        this._direction.copy(this._closest).multiplyScalar(1/distance);r.normalBtoA.copy(this._direction);this._direction.negate();
        if(count>=4){r.reason='full-simplex';return r;}this._support(a,b,this._direction,count);const s=this._simplex,k=count*9,lower=-(this._direction.x*s[k]+this._direction.y*s[k+1]+this._direction.z*s[k+2])-guard;r.lowerBoundM=Math.max(r.lowerBoundM,0,lower);
        if(r.lowerBoundM>r.upperBoundM){r.status='invalid';r.reason='inconsistent-support-bounds';return r;}
        if(r.upperBoundM-r.lowerBoundM<=this.toleranceM){r.status=r.lowerBoundM>0?'separated':'near';r.reason='distance-bounds';return r;}
        let duplicate=false;for(let i=0;i<count;i++)if(s[i*9]===s[k]&&s[i*9+1]===s[k+1]&&s[i*9+2]===s[k+2]){duplicate=true;break;}if(duplicate){r.reason='support-stalled';return r;}count++;
      }
      r.reason='iteration-budget';return r;
    }catch{r.status='invalid';r.reason='support-threw-or-invalid';return r;}
  }
}
