import {Vector3} from 'three';
import {EARTH_RADIUS_KM as R} from '../core/constants.js';

/** One fixed-resolution, bounded terrain owner. Coordinates: existing Earth mesh (+Y north,
 * -Z east), km, spherical MSL. Render and radial collision use the same local Float32 vertices.
 * It is not an ellipsoidal geoid conversion, a globe streamer, CCD or a landing contact solver. */
export class SurfaceGrid {
  constructor(manifest, heights) {
    const n=manifest.gridSize;
    if(n!==385||manifest.tileSpan!==3||!(heights instanceof Float32Array)||heights.length!==n*n||!heights.every(h=>Number.isFinite(h)&&h>=0&&h<9000))throw new RangeError('Invalid bounded DEM grid');
    this.manifest=manifest;this.size=n;this.heights=heights;
    this.anchor=new Vector3();this.direction(manifest.centreDeg[0],manifest.centreDeg[1],this.anchor).multiplyScalar(R);
    this.positions=new Float32Array(n*n*3);this.uv=new Float32Array(n*n*2);this.indices=new Uint32Array((n-1)*(n-1)*6);
    this.maxSlope=0;
    const tileCount=2**manifest.tileZoom,v=new Vector3();let q=0;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const u=(manifest.tileX+manifest.tileSpan*i/(n-1))/tileCount,merc=(manifest.tileY+manifest.tileSpan*j/(n-1))/tileCount;
      const lon=u*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*merc)))*180/Math.PI,k=j*n+i;
      this.direction(lat,lon,v).multiplyScalar(R+heights[k]*.001).sub(this.anchor).toArray(this.positions,k*3);
      this.uv[k*2]=u;this.uv[k*2+1]=(lat+90)/180;
      if(i<n-1&&j<n-1){const a=k,b=k+1,c=k+n,d=c+1;this.indices.set([a,c,b,b,c,d],q);q+=6;}
    }
    const p=this.positions;
    for(let i=0;i<this.indices.length;i+=3){
      const a=this.indices[i]*3,b=this.indices[i+1]*3,c=this.indices[i+2]*3;
      const ex=p[b]-p[a],ey=p[b+1]-p[a+1],ez=p[b+2]-p[a+2],fx=p[c]-p[a],fy=p[c+1]-p[a+1],fz=p[c+2]-p[a+2];
      const nx=ey*fz-ez*fy,ny=ez*fx-ex*fz,nz=ex*fy-ey*fx,x=p[a]+this.anchor.x,y=p[a+1]+this.anchor.y,z=p[a+2]+this.anchor.z;
      const cosine=(nx*x+ny*y+nz*z)/Math.hypot(nx,ny,nz)/Math.hypot(x,y,z);
      this.maxSlope=Math.max(this.maxSlope,Math.sqrt(Math.max(0,1/(cosine*cosine)-1)));
    }
  }
  direction(lat,lon,out){const a=lat*Math.PI/180,b=lon*Math.PI/180,c=Math.cos(a);return out.set(c*Math.cos(b),Math.sin(a),-c*Math.sin(b));}
  /** Height query writes a caller-owned result. Unsupported/missing data never implies ground clearance. */
  sampleDirection(direction,out){
    const length=direction.length();out.ready=false;out.radiusKm=NaN;out.heightM=NaN;out.water=false;out.edgeKm=0;
    if(!(length>0))return out;
    const dx=direction.x/length,dy=direction.y/length,dz=direction.z/length,lat=Math.asin(Math.max(-1,Math.min(1,dy))),lon=Math.atan2(-dz,dx),m=this.manifest,n=this.size;
    const tileCount=2**m.tileZoom,gx=((lon/(2*Math.PI)+.5)*tileCount-m.tileX)/m.tileSpan*(n-1),gy=((.5-Math.asinh(Math.tan(lat))/(2*Math.PI))*tileCount-m.tileY)/m.tileSpan*(n-1);
    if(gx<0||gy<0||gx>n-1||gy>n-1)return out;
    const i=Math.min(n-2,Math.floor(gx)),j=Math.min(n-2,Math.floor(gy)),p=this.positions,a=this.anchor;
    let hit=NaN;
    // Angular cell edges are not straight Cartesian edges. Test the neighbouring cells too.
    for(let y=Math.max(0,j-1);y<=Math.min(n-2,j+1);y++)for(let x=Math.max(0,i-1);x<=Math.min(n-2,i+1);x++)for(let triangle=0;triangle<2;triangle++){
      const k=y*n+x,ia=(triangle?k+1:k)*3,ib=(k+n)*3,ic=(triangle?k+n+1:k+1)*3;
      const ax=p[ia],ay=p[ia+1],az=p[ia+2],ex=p[ib]-ax,ey=p[ib+1]-ay,ez=p[ib+2]-az,fx=p[ic]-ax,fy=p[ic+1]-ay,fz=p[ic+2]-az;
      const nx=ey*fz-ez*fy,ny=ez*fx-ex*fz,nz=ex*fy-ey*fx,den=nx*dx+ny*dy+nz*dz;
      if(Math.abs(den)<1e-20)continue;
      const radius=(nx*(ax+a.x)+ny*(ay+a.y)+nz*(az+a.z))/den;
      const px=dx*radius-a.x-ax,py=dy*radius-a.y-ay,pz=dz*radius-a.z-az;
      const ee=ex*ex+ey*ey+ez*ez,ef=ex*fx+ey*fy+ez*fz,ff=fx*fx+fy*fy+fz*fz,pe=px*ex+py*ey+pz*ez,pf=px*fx+py*fy+pz*fz,det=ee*ff-ef*ef;
      const u=(pe*ff-pf*ef)/det,v=(pf*ee-pe*ef)/det;
      if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7&&radius>R-1){hit=radius;break;}
    }
    if(!Number.isFinite(hit))return out;
    out.ready=true;out.radiusKm=Math.max(R,hit);out.heightM=(out.radiusKm-R)*1000;out.water=out.heightM<.01;
    const spacing=2*Math.PI*R*Math.cos(lat)/tileCount*m.tileSpan/(n-1);
    out.edgeKm=Math.min(gx,gy,n-1-gx,n-1-gy)*spacing;return out;
  }
}
