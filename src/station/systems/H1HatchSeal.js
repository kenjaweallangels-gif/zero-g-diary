import {Mesh,MeshStandardMaterial,BufferGeometry,Float32BufferAttribute,Box3,Sphere,Vector3} from 'three';
import {H1_HATCH as H} from './H1HatchModel.js';
import {H1_SEAL_INTERFACE as S} from './H1HatchInterface.js';
import {ROUND_HATCH_LEAF as L} from '../interior/RoundHatchSupport.js';

/** Geometric captured seal: fixed gland floor and moving rear plane bound an
 * area-preserving ellipse. No elastic forces, leakage or pressure authority. */
export function createH1HatchSeal(model){
 const n=S.facets,m=S.sectionSegments,r=S.cordRadius,scale=1/Math.cos(Math.PI/n),positions=new Float32Array(n*m*3),normals=new Float32Array(positions.length),indices=[],stations=[];
 const sectionCos=new Float64Array(m),sectionSin=new Float64Array(m);for(let j=0;j<m;j++){sectionCos[j]=Math.cos(j*2*Math.PI/m);sectionSin[j]=Math.sin(j*2*Math.PI/m);}
 for(let i=0;i<n;i++){const phi=-Math.PI/2+(i+.5)*2*Math.PI/n;stations.push({cos:Math.cos(phi),sin:Math.sin(phi),halfHeight:r});for(let j=0;j<m;j++){const a=i*m+j,b=((i+1)%n)*m+j,c=((i+1)%n)*m+(j+1)%m,d=i*m+(j+1)%m;indices.push(a,b,d,b,c,d);}}
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));geometry.setIndex(indices);
 const bound=(S.meanApothem+r/.7)*scale+1e-6;geometry.boundingBox=new Box3(new Vector3(-bound,-bound,S.grooveFloor-1e-6),new Vector3(bound,bound,S.grooveFloor+2*r+1e-6));geometry.boundingSphere=new Sphere(new Vector3(0,0,S.grooveFloor+r),Math.hypot(bound,r));
 const material=new MeshStandardMaterial({color:0x282e30,roughness:.86,metalness:0}),mesh=new Mesh(geometry,material);mesh.name='H1 captured face seal';mesh.userData.noCollide=true;mesh.userData.noBatch=true;
 const metrics={minSqueeze:0,maxSqueeze:0,contactSections:0,sections:n,pressureQualified:false},index=geometry.index.array;let previous=NaN,disposed=false;
 // Bound the whole ellipse support, not a sampled last-contact section. For
 //0..pi/2 the lower gap bound is L*sin(angle)+(D-2r)*cos(angle).
 // Above pi/2 it is L*sin(angle)+D*cos(angle), positive through this stroke.
 const freeLever=H.reach-(S.meanApothem+r)*scale,planeDistance=H.hingeZ+H.leafOffsetZ-S.grooveFloor-L.depth/2;
 const freeAngleRad=Math.atan2(Math.max(0,2*r-planeDistance),freeLever)+1e-7;
 if(!(freeLever>0&&freeAngleRad<Math.PI/2&&freeLever*Math.sin(H.maximumAngle)+planeDistance*Math.cos(H.maximumAngle)>0))throw new RangeError('H1 seal stroke needs a valid free-contact bound');
 const residual=(b,limit,cs,transverse)=>limit-cs*b-Math.hypot(transverse/b,cs*b);
 function update(){
  const angle=model.angle.position;if(angle===previous)return;if(angle>=freeAngleRad&&previous>=freeAngleRad){previous=angle;return;}previous=angle;const sn=Math.sin(angle),cs=Math.cos(angle);metrics.minSqueeze=1;metrics.maxSqueeze=0;metrics.contactSections=0;
  for(let i=0;i<n;i++){
   const s=stations[i],x=S.meanApothem*scale*s.cos,limit=sn*(H.reach-x)+cs*(H.hingeZ+H.leafOffsetZ-S.grooveFloor)-L.depth/2,transverse=sn*s.cos*scale*r*r;let b=r;
   if(residual(r,limit,cs,transverse)<0){let low=r*.7,high=r;for(let k=0;k<32;k++){const mid=(low+high)/2;if(residual(mid,limit,cs,transverse)>=0)low=mid;else high=mid;}b=(low+high)/2;metrics.contactSections++;}
   s.halfHeight=b;const a=r*r/b,squeeze=1-b/r;metrics.minSqueeze=Math.min(metrics.minSqueeze,squeeze);metrics.maxSqueeze=Math.max(metrics.maxSqueeze,squeeze);
   for(let j=0;j<m;j++){const radius=(S.meanApothem+a*sectionCos[j])*scale,k=3*(i*m+j);positions[k]=radius*s.cos;positions[k+1]=radius*s.sin;positions[k+2]=S.grooveFloor+b+b*sectionSin[j];}
  }
  geometry.attributes.position.array.set(positions);geometry.attributes.position.needsUpdate=true;normals.fill(0);
  for(let i=0;i<index.length;i+=3){const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3,ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2],vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(let j=0;j<3;j++){const k=index[i+j]*3;normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz;}}
  for(let i=0;i<normals.length;i+=3){const length=Math.hypot(normals[i],normals[i+1],normals[i+2]);if(length>0){normals[i]/=length;normals[i+1]/=length;normals[i+2]/=length;}}geometry.attributes.normal.array.set(normals);geometry.attributes.normal.needsUpdate=true;
 }
 update();return{mesh,material,stations,metrics,freeAngleRad,update,dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();geometry.dispose();material.dispose();}};
}
