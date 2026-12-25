import {Vector3} from 'three';
import {MU_EARTH} from '../core/Orbit.js';
const finite3=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

/** Retained geometric conic for instruments, NOT a future force propagation.
 * Full ellipse, or open branch explicitly clipped at maxRadiusKm. Inputs and
 * live physics are untouched. Reuses points and all construction workspaces. */
export class OsculatingOrbitPath{
  constructor({segments=128}={}){
    if(!Number.isInteger(segments)||segments<16||segments>512)throw new RangeError('Orbit plot requires16..512 segments');
    this.segments=segments;this._h=new Vector3();this._e=new Vector3();this._p=new Vector3();this._q=new Vector3();
    this.result={valid:false,closed:false,clipped:false,count:0,points:new Float64Array((segments+1)*3),maxRadiusKm:NaN};
  }
  write(r,v,options){
    const mu=options?.mu??MU_EARTH,maxRadiusKm=options?.maxRadiusKm??100000;
    const s=this.result;s.valid=false;s.closed=false;s.clipped=false;s.count=0;s.maxRadiusKm=NaN;s.points.fill(NaN);
    if(!finite3(r)||!finite3(v)||!Number.isFinite(mu)||mu<=0||!Number.isFinite(maxRadiusKm)||maxRadiusKm<=0)return s;
    const radius=r.length(),v2=v.lengthSq(),h=this._h.crossVectors(r,v),h2=h.lengthSq();
    if(!(radius>0&&h2>1e-24)||!Number.isFinite(radius)||!Number.isFinite(v2)||!Number.isFinite(h2))return s;
    const e=this._e.copy(r).multiplyScalar(v2-mu/radius).addScaledVector(v,-r.dot(v)).multiplyScalar(1/mu),eccentricity=e.length(),p=h2/mu,peri=p/(1+eccentricity);
    if(!Number.isFinite(eccentricity)||!Number.isFinite(p)||!(peri>0)||maxRadiusKm<radius||maxRadiusKm<=peri)return s;
    h.normalize();this._p.copy(eccentricity>1e-9?e:r).normalize();this._q.crossVectors(h,this._p).normalize();
    const energy=v2/2-mu/radius,parabolic=Math.abs(energy)<=64*Number.EPSILON*mu/radius&&Math.abs(eccentricity-1)<1e-12,closed=eccentricity<1&&!parabolic,apo=closed?p/(1-eccentricity):Infinity;
    let start=0,end=2*Math.PI;
    if(!closed||apo>maxRadiusKm){const cosine=Math.max(-1,Math.min(1,(p/maxRadiusKm-1)/eccentricity)),limit=Math.acos(cosine);if(!(limit>0&&limit<Math.PI))return s;start=-limit;end=limit;s.clipped=true;}
    for(let i=0;i<=this.segments;i++){
      const nu=start+(end-start)*i/this.segments,cos=Math.cos(nu),sin=Math.sin(nu),den=1+eccentricity*cos,d=p/den,x=d*cos,y=d*sin;
      if(!(den>0)||!Number.isFinite(d)||d>maxRadiusKm*(1+1e-10)){s.points.fill(NaN);return s;}
      s.points[i*3]=this._p.x*x+this._q.x*y;s.points[i*3+1]=this._p.y*x+this._q.y*y;s.points[i*3+2]=this._p.z*x+this._q.z*y;
    }
    s.count=this.segments+1;s.closed=closed&&!s.clipped;s.maxRadiusKm=Math.min(apo,maxRadiusKm);s.valid=true;return s;
  }
}
