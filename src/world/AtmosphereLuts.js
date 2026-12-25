// Earth optical display profile, kilometres. No aerodynamic/thermal density claim.
// Geometry parameterization: Bruneton2017; isotropic higher-order closure follows
// the production-sky approach discussed by Hillaire2020. Independently authored.
export const ATMOSPHERE_LUT=Object.freeze({radiusKm:6371,topKm:6471,rayleighHeightKm:8,mieHeightKm:1.2,columnsWidth:512,columnsHeight:256,multipleWidth:64,multipleHeight:32,sunRadiusRad:.00465,groundAlbedo:.1,path:'data/atmosphere/earth-v1/'});
export const OPTICAL_BETA_R=Object.freeze([.0058,.0135,.0331]),OPTICAL_BETA_M=.003,OPTICAL_EXT_M=.00333,OPTICAL_EXT_O3=Object.freeze([.00065,.001881,.000085]);
const R=6371,TOP=6471,H=Math.sqrt((TOP-R)*(TOP+R)),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function opticalDensity(h,out){out[0]=Math.exp(-Math.max(0,h)/8);out[1]=Math.exp(-Math.max(0,h)/1.2);out[2]=Math.max(0,1-Math.abs(h-25)/15);return out;}
export function columnCoordinates(r,mu,out){const rho=Math.sqrt(Math.max(0,(r-R)*(r+R))),d=Math.max(0,-r*mu+Math.sqrt(Math.max(0,r*r*(mu*mu-1)+TOP*TOP))),lo=TOP-r;out[0]=clamp((d-lo)/(rho+H-lo));out[1]=clamp(rho/H);return out;}
export function columnRay(x,y,out){const rho=y*H,r=Math.sqrt(rho*rho+R*R),d=(TOP-r)+x*(rho+H-(TOP-r));out[0]=r;out[1]=d>1e-9?clamp((H*H-rho*rho-d*d)/(2*r*d),-1,1):1;return out;}
const GN=[-.9602898564975363,-.7966664774136267,-.525532409916329,-.1834346424956498,.1834346424956498,.525532409916329,.7966664774136267,.9602898564975363],GW=[.1012285362903763,.2223810344533745,.3137066458778873,.362683783378362,.362683783378362,.3137066458778873,.2223810344533745,.1012285362903763];
/** Independent density quadrature split at the tangent and every profile knot.
 * Eight Gaussian nodes per smooth shell interval resolve the1.2km aerosol layer. */
export function integrateOpticalColumn(r,mu,out){
 out.fill(0);const b=r*mu,impact2=Math.max(0,r*r-b*b),end=-b+Math.sqrt(Math.max(0,TOP*TOP-impact2)),cuts=[0,end],density=[0,0,0];if(-b>0&&-b<end)cuts.push(-b);
 for(const h of [0,.5,1,2,4,8,10,15,20,25,30,40,60,80,100]){const d=(R+h)**2-impact2;if(d<0)continue;const q=Math.sqrt(d);for(const t of [-b-q,-b+q])if(t>1e-9&&t<end-1e-9)cuts.push(t);}
 cuts.sort((a,b)=>a-b);for(let j=1;j<cuts.length;j++){const half=(cuts[j]-cuts[j-1])*.5,mid=(cuts[j]+cuts[j-1])*.5;for(let k=0;k<8;k++){const t=mid+half*GN[k],height=Math.sqrt((t+b)**2+impact2)-R;opticalDensity(height,density);for(let c=0;c<3;c++)out[c]+=half*GW[k]*density[c];}}return out;
}
export function sampleOpticalTable(data,width,height,x,y,out){const fx=clamp(x)*(width-1),fy=clamp(y)*(height-1),ix=Math.min(width-2,Math.floor(fx)),iy=Math.min(height-2,Math.floor(fy)),a=fx-ix,b=fy-iy;for(let c=0;c<3;c++){const i=(iy*width+ix)*4+c;out[c]=(data[i]*(1-a)+data[i+4]*a)*(1-b)+(data[i+width*4]*(1-a)+data[i+width*4+4]*a)*b;}return out;}
export function solarDiscVisibility(r,mu){const horizon=-Math.sqrt(Math.max(0,1-(R/r)**2)),x=clamp((mu-horizon)/(ATMOSPHERE_LUT.sunRadiusRad*R/r),-1,1);return(Math.acos(-x)+x*Math.sqrt(Math.max(0,1-x*x)))/Math.PI;}
export function buildOpticalColumnTable(){const c=ATMOSPHERE_LUT,data=new Float32Array(c.columnsWidth*c.columnsHeight*4),ray=[0,0],column=[0,0,0];for(let y=0;y<c.columnsHeight;y++)for(let x=0;x<c.columnsWidth;x++){columnRay(x/(c.columnsWidth-1),y/(c.columnsHeight-1),ray);integrateOpticalColumn(ray[0],ray[1],column);data.set(column,(y*c.columnsWidth+x)*4);}return data;}
export function opticalPathPosition(s,d,tangent){if(tangent<=0)return d*s*s;if(tangent>=d)return d*(1-(1-s)**2);return s<.5?tangent*(1-(1-2*s)**2):tangent+(d-tangent)*(2*s-1)**2;}
/** Offline angular mean of single-scattered light and unit isotropic response.
 * Lmean/(1-F) sums an ISOTROPIC higher-order closure, not a full spectral/3D
 * scattering solution. Ground is an authored Lambert albedo, no terrain input. */
export function angularQuadrature(count){const nodes=[],weights=[];for(let i=0;i<count;i++){let x=Math.cos(Math.PI*(i+.75)/(count+.5)),derivative;for(let k=0;k<20;k++){let p=1,previous=0;for(let j=1;j<=count;j++){const next=((2*j-1)*x*p-(j-1)*previous)/j;previous=p;p=next;}derivative=count*(x*p-previous)/(x*x-1);const step=p/derivative;x-=step;if(Math.abs(step)<1e-15)break;}nodes.push(x);weights.push(2/((1-x*x)*derivative*derivative));}return{nodes,weights};}
export function buildMultipleScatteringTable(columns,{pathSamples=64,azimuthSamples=16,polarSamples=16}={}){
 const cfg=ATMOSPHERE_LUT,data=new Float32Array(cfg.multipleWidth*cfg.multipleHeight*4),uv=[0,0],column=[0,0,0],rho=[0,0,0],tr=[0,0,0],mean=[0,0,0],response=[0,0,0],T=[0,0,0],single=[0,0,0],unit=[0,0,0];let maximumResponse=0;
 const angular=angularQuadrature(polarSamples);
 const sunlight=(r,mu,out)=>{const visibility=solarDiscVisibility(r,mu),horizon=-Math.sqrt(Math.max(0,1-(R/r)**2));columnCoordinates(r,Math.max(mu,horizon),uv);sampleOpticalTable(columns,cfg.columnsWidth,cfg.columnsHeight,uv[0],uv[1],column);for(let c=0;c<3;c++)out[c]=visibility*Math.exp(-OPTICAL_BETA_R[c]*column[0]-OPTICAL_EXT_M*column[1]-OPTICAL_EXT_O3[c]*column[2]);};
 for(let y=0;y<cfg.multipleHeight;y++)for(let x=0;x<cfg.multipleWidth;x++){
  const r=R+100*(y/(cfg.multipleHeight-1))**2,muSun=-.5+1.5*x/(cfg.multipleWidth-1),sunX=Math.sqrt(1-muSun*muSun);mean.fill(0);response.fill(0);
  for(let g=0;g<polarSamples;g++)for(let a=0;a<azimuthSamples;a++){
   const mu=angular.nodes[g],sin=Math.sqrt(1-mu*mu),phi=2*Math.PI*(a+.5)/azimuthSamples,dx=sin*Math.cos(phi),dz=mu,b=r*mu,disc=b*b-(r-R)*(r+R),ground=mu<0&&disc>=0,end=ground?-b-Math.sqrt(disc):-b+Math.sqrt(b*b+(TOP-r)*(TOP+r)),tangent=clamp(-b,0,end),cos=dx*sunX+dz*muSun,pR=3*(1+cos*cos)/(16*Math.PI),gg=.76**2,pM=3*(1-gg)*(1+cos*cos)/(8*Math.PI*(2+gg)*(1+gg-2*.76*cos)**1.5);T.fill(1);single.fill(0);unit.fill(0);let t0=0;
   for(let j=1;j<=pathSamples;j++){const t1=opticalPathPosition(j/pathSamples,end,tangent),mid=(t0+t1)*.5,px=dx*mid,pz=r+dz*mid,rr=Math.sqrt(px*px+(sin*Math.sin(phi)*mid)**2+pz*pz),length=t1-t0;opticalDensity(rr-R,rho);sunlight(rr,(px*sunX+pz*muSun)/rr,tr);
    for(let c=0;c<3;c++){const scatter=OPTICAL_BETA_R[c]*rho[0]+OPTICAL_BETA_M*rho[1],ext=OPTICAL_BETA_R[c]*rho[0]+OPTICAL_EXT_M*rho[1]+OPTICAL_EXT_O3[c]*rho[2],tau=ext*length,trans=Math.exp(-tau),weight=tau>1e-8?-Math.expm1(-tau)/tau:1;single[c]+=T[c]*weight*length*(OPTICAL_BETA_R[c]*rho[0]*pR+OPTICAL_BETA_M*rho[1]*pM)*tr[c];unit[c]+=T[c]*weight*length*scatter;T[c]*=trans;}t0=t1;
   }
   if(ground){const gx=dx*end,gz=r+dz*end,normalSun=(gx*sunX+gz*muSun)/R;sunlight(R,normalSun,tr);for(let c=0;c<3;c++){single[c]+=T[c]*cfg.groundAlbedo*Math.max(0,normalSun)*tr[c]/Math.PI;unit[c]+=T[c]*cfg.groundAlbedo;}}
   const w=angular.weights[g]/(2*azimuthSamples);for(let c=0;c<3;c++){mean[c]+=w*single[c];response[c]+=w*unit[c];}
  }
  for(let c=0;c<3;c++){if(!(response[c]>=0&&response[c]<.999&&Number.isFinite(mean[c])&&mean[c]>=0))throw Error('Invalid isotropic closure');maximumResponse=Math.max(maximumResponse,response[c]);data[(y*cfg.multipleWidth+x)*4+c]=mean[c]/(1-response[c]);}
 }return{data,maximumResponse,pathSamples,azimuthSamples,polarSamples};
}
