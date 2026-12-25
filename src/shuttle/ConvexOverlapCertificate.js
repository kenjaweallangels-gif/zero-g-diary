import {Vector3} from 'three';

const valid=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=1e6;

/** Bounded STRICT overlap certificate for full-dimensional compact convex solids.
 * Feasible support differences belong to A-B. A tetrahedron strictly enclosing
 * zero gives an inscribed-ball LOWER bound on translational penetration. Any
 * sampled support plane gives an UPPER translation that would separate A/B.
 * This is not EPA, an exact depth/normal, a contact patch, or a hollow union.
 * Inconclusive/touching/ill-conditioned samples remain unresolved, never clear.
 * Arithmetic padding is explicit, not a universal IEEE exact-predicate proof. */
export class ConvexOverlapCertificate{
  constructor({paddingM=1e-8,maxTetrahedra=16000}={}){
    if(!Number.isFinite(paddingM)||paddingM<1e-8||!Number.isInteger(maxTetrahedra)||maxTetrahedra<1)throw new RangeError('Invalid convex overlap limits');
    this.paddingM=paddingM;this.maxTetrahedra=maxTetrahedra;
    const directions=[1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1];
    for(let zeros=0;zeros<=1;zeros++)for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if((x===0)+(y===0)+(z===0)===zeros){const n=Math.hypot(x,y,z);directions.push(x/n,y/n,z/n);}
    this._directions=Float64Array.from(directions);this._samples=new Float64Array(26*9);this._weights=new Float64Array(4);this._ids=new Int32Array(4);
    this._direction=new Vector3();this._opposite=new Vector3();this._a=new Vector3();this._b=new Vector3();this._u=new Vector3();this._v=new Vector3();this._cross=new Vector3();
    this.result={status:'unresolved',reason:'not-queried',supportCalls:0,tetrahedra:0,penetrationLowerM:0,penetrationUpperM:Infinity,separationLowerM:0,translationDirection:new Vector3(),commonPointA:new Vector3(),commonPointB:new Vector3(),witnessResidualM:Infinity};
  }
  _fullDimension(offset,guard){
    const s=this._samples,ax=s[offset],ay=s[offset+1],az=s[offset+2];let best=0,i1=-1,i2=-1;
    for(let i=1;i<26;i++){const k=i*9+offset,dx=s[k]-ax,dy=s[k+1]-ay,dz=s[k+2]-az,n=dx*dx+dy*dy+dz*dz;if(n>best){best=n;i1=k;}}
    if(i1<0||best<=guard*guard)return false;this._u.set(s[i1]-ax,s[i1+1]-ay,s[i1+2]-az);best=0;
    for(let i=1;i<26;i++){const k=i*9+offset;this._v.set(s[k]-ax,s[k+1]-ay,s[k+2]-az);this._cross.crossVectors(this._u,this._v);const n=this._cross.lengthSq();if(n>best){best=n;i2=k;}}
    if(i2<0)return false;this._v.set(s[i2]-ax,s[i2+1]-ay,s[i2+2]-az);this._cross.crossVectors(this._u,this._v).normalize();
    for(let i=1;i<26;i++){const k=i*9+offset;if(Math.abs(this._cross.x*(s[k]-ax)+this._cross.y*(s[k+1]-ay)+this._cross.z*(s[k+2]-az))>2*guard)return true;}
    return false;
  }
  _tetrahedron(a,b,c,d,guard){
    const s=this._samples,ids=this._ids,w=this._weights;ids[0]=a;ids[1]=b;ids[2]=c;ids[3]=d;
    const k=a*9,ax=s[k],ay=s[k+1],az=s[k+2],ux=s[b*9]-ax,uy=s[b*9+1]-ay,uz=s[b*9+2]-az,vx=s[c*9]-ax,vy=s[c*9+1]-ay,vz=s[c*9+2]-az,wx=s[d*9]-ax,wy=s[d*9+1]-ay,wz=s[d*9+2]-az;
    const cx=vy*wz-vz*wy,cy=vz*wx-vx*wz,cz=vx*wy-vy*wx,det=ux*cx+uy*cy+uz*cz,uu=ux*ux+uy*uy+uz*uz,vv=vx*vx+vy*vy+vz*vz,ww=wx*wx+wy*wy+wz*wz;
    if(!(det*det>64*Number.EPSILON*uu*vv*ww))return 0;
    w[1]=-(ax*cx+ay*cy+az*cz)/det;w[2]=-(ux*(ay*wz-az*wy)+uy*(az*wx-ax*wz)+uz*(ax*wy-ay*wx))/det;w[3]=-(ux*(vy*az-vz*ay)+uy*(vz*ax-vx*az)+uz*(vx*ay-vy*ax))/det;w[0]=1-w[1]-w[2]-w[3];
    for(let i=0;i<4;i++)if(!Number.isFinite(w[i])||w[i]<=1e-12)return 0;
    let lower=Infinity;
    for(let omitted=0;omitted<4;omitted++){
      let i0=-1,i1=-1,i2=-1;for(let i=0;i<4;i++)if(i!==omitted){if(i0<0)i0=ids[i]*9;else if(i1<0)i1=ids[i]*9;else i2=ids[i]*9;}
      this._u.set(s[i1]-s[i0],s[i1+1]-s[i0+1],s[i1+2]-s[i0+2]);this._v.set(s[i2]-s[i0],s[i2+1]-s[i0+1],s[i2+2]-s[i0+2]);this._cross.crossVectors(this._u,this._v);const length=this._cross.length();if(!(length>0))return 0;
      lower=Math.min(lower,Math.abs(this._cross.x*s[i0]+this._cross.y*s[i0+1]+this._cross.z*s[i0+2])/length-guard);
    }
    return lower>0?lower:0;
  }
  query(a,b){
    const r=this.result;r.status='unresolved';r.reason='';r.supportCalls=r.tetrahedra=0;r.penetrationLowerM=r.separationLowerM=0;r.penetrationUpperM=r.witnessResidualM=Infinity;r.translationDirection.set(0,0,0);r.commonPointA.set(0,0,0);r.commonPointB.set(0,0,0);
    if(typeof a?.support!=='function'||typeof b?.support!=='function'){r.status='invalid';r.reason='support-provider';return r;}
    let magnitude=1,guard=this.paddingM;
    try{
      const s=this._samples,d=this._directions;
      for(let i=0;i<26;i++){
        this._direction.fromArray(d,i*3);this._opposite.copy(this._direction).negate();this._a.set(NaN,NaN,NaN);this._b.set(NaN,NaN,NaN);a.support(this._direction,this._a);b.support(this._opposite,this._b);r.supportCalls+=2;
        if(!valid(this._a)||!valid(this._b))throw new RangeError('Invalid convex overlap support');
        const k=i*9;s[k]=this._a.x-this._b.x;s[k+1]=this._a.y-this._b.y;s[k+2]=this._a.z-this._b.z;this._a.toArray(s,k+3);this._b.toArray(s,k+6);
        magnitude=Math.max(magnitude,Math.abs(this._a.x),Math.abs(this._a.y),Math.abs(this._a.z),Math.abs(this._b.x),Math.abs(this._b.y),Math.abs(this._b.z));
        guard=this.paddingM+1024*Number.EPSILON*(1+magnitude);const plane=this._direction.x*s[k]+this._direction.y*s[k+1]+this._direction.z*s[k+2];
        if(plane < -guard){r.status='separated';r.reason='support-plane';r.separationLowerM=-plane-guard;r.translationDirection.copy(this._direction).negate();return r;}
        if(plane+guard<r.penetrationUpperM){r.penetrationUpperM=Math.max(0,plane+guard);r.translationDirection.copy(this._direction).negate();}
      }
      // Re-evaluate the final guard before making any strict interior claim.
      guard=this.paddingM+1024*Number.EPSILON*(1+magnitude);
      if(!this._fullDimension(3,guard)||!this._fullDimension(6,guard)){r.reason='unqualified-solid-dimension';return r;}
      for(let i=0;i<23;i++)for(let j=i+1;j<24;j++)for(let k=j+1;k<25;k++)for(let l=k+1;l<26;l++){
        if(r.tetrahedra>=this.maxTetrahedra){r.reason='tetrahedron-budget';return r;}r.tetrahedra++;
        const lower=this._tetrahedron(i,j,k,l,guard);if(!(lower>0))continue;
        r.commonPointA.set(0,0,0);r.commonPointB.set(0,0,0);
        for(let n=0;n<4;n++){const at=this._ids[n]*9,weight=this._weights[n];r.commonPointA.x+=weight*s[at+3];r.commonPointA.y+=weight*s[at+4];r.commonPointA.z+=weight*s[at+5];r.commonPointB.x+=weight*s[at+6];r.commonPointB.y+=weight*s[at+7];r.commonPointB.z+=weight*s[at+8];}
        r.witnessResidualM=r.commonPointA.distanceTo(r.commonPointB);if(r.witnessResidualM>guard){r.reason='witness-arithmetic';return r;}
        if(lower>r.penetrationUpperM){r.status='invalid';r.reason='inconsistent-penetration-bounds';return r;}
        r.penetrationLowerM=lower;r.status='overlap';r.reason='strict-origin-tetrahedron';return r;
      }
      r.reason='no-strict-origin-tetrahedron';return r;
    }catch{r.status='invalid';r.reason='support-threw-or-invalid';return r;}
  }
}
