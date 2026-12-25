import {Group,Mesh,MeshStandardMaterial,BufferGeometry,Float32BufferAttribute,Box3,Sphere,Vector3} from 'three';
import {PILOT_CABIN_DIMENSIONS as C} from './PilotCabinLayout.js';
import {PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
import {PILOT_HATCH_SEAL_INTERFACE as S} from './PilotCabinShell.js';

/** Captured face O-ring in the actual neck groove. This is a geometric contact
 * approximation, not a pressure/leakage, elastic force or departure authority.
 * Each sampled section preserves its elliptical area; three-dimensional strain,
 * compound, thermal expansion and vacuum qualification remain separate work. */
export function createPilotHatchSeal(model){
  if(!model?.leaf||!Number.isFinite(model.leaf.position))throw new TypeError('A pilot hatch mechanism is required');
  const group=new Group();group.name='PilotHatchCapturedFaceSeal';group.position.z=C.neckFrontZ;
  const n=C.facets,m=S.sectionSegments,cosFacet=Math.cos(Math.PI/n),scale=1/cosFacet,r=S.cordRadiusM;
  const positions=new Float32Array(n*m*3),indices=[],sectionCos=new Float64Array(m),sectionSin=new Float64Array(m),stations=[];
  for(let j=0;j<m;j++){sectionCos[j]=Math.cos(j*2*Math.PI/m);sectionSin[j]=Math.sin(j*2*Math.PI/m);}
  for(let i=0;i<n;i++){
    const phi=(i+.5)*2*Math.PI/n;stations.push({cos:Math.cos(phi),sin:Math.sin(phi),halfHeight:r});
    for(let j=0;j<m;j++){const a=i*m+j,b=((i+1)%n)*m+j,c=((i+1)%n)*m+(j+1)%m,d=i*m+(j+1)%m;indices.push(a,b,d,b,c,d);}
  }
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(new Float32Array(positions.length),3));geometry.setIndex(indices);
  const normals=geometry.attributes.normal.array,index=geometry.index.array,bound=(S.meanApothemM+r/.7)*scale+1e-6;
  geometry.boundingBox=new Box3(new Vector3(-bound,-bound,S.grooveDepthM-2*r-1e-6),new Vector3(bound,bound,S.grooveDepthM+1e-6));
  geometry.boundingSphere=new Sphere(new Vector3(0,0,S.grooveDepthM-r),Math.hypot(bound,r));
  const material=new MeshStandardMaterial({color:0x282e30,roughness:.86,metalness:0});
  const mesh=new Mesh(geometry,material);mesh.name='captured-face-o-ring';group.add(mesh);
  const metrics={minSqueeze:0,maxSqueeze:0,contactSections:0,sections:n,pressureQualified:false};let previous=NaN,disposed=false;
  const planeGap=(b,limit,cs,transverse)=>limit-cs*b-Math.hypot(transverse/b,cs*b);
  function update(){
    const angle=model.leaf.position;if(angle===previous)return;previous=angle;
    const sn=Math.sin(angle),cs=Math.cos(angle),floor=C.neckFrontZ+S.grooveDepthM;
    metrics.minSqueeze=1;metrics.maxSqueeze=0;metrics.contactSections=0;
    for(let i=0;i<n;i++){
      const station=stations[i],x=S.meanApothemM*scale*station.cos;
      // Signed distance numerator of the rear leaf plane. The ellipse is
      // tangent to both this plane and the gland floor, without cutting metal.
      const limit=sn*(H.hingeXM-x)+cs*(floor-H.pivotZM)-H.thicknessM/2;
      const transverse=sn*station.cos*scale*r*r;
      let b=r;
      if(planeGap(r,limit,cs,transverse)<0){
        let low=r*.7,high=r;
        // Bounded search only during the small contact part of the stroke.
        // No arrays, vectors or new geometry are created while updating.
        for(let k=0;k<32;k++){const mid=(low+high)/2;if(planeGap(mid,limit,cs,transverse)>=0)low=mid;else high=mid;}b=(low+high)/2;metrics.contactSections++;
      }
      station.halfHeight=b;const a=r*r/b,squeeze=1-b/r;
      metrics.minSqueeze=Math.min(metrics.minSqueeze,squeeze);metrics.maxSqueeze=Math.max(metrics.maxSqueeze,squeeze);
      for(let j=0;j<m;j++){
        const radius=(S.meanApothemM+a*sectionCos[j])*scale,k=3*(i*m+j);
        positions[k]=radius*station.cos;positions[k+1]=radius*station.sin;positions[k+2]=S.grooveDepthM-b+b*sectionSin[j];
      }
    }
    geometry.attributes.position.array.set(positions);geometry.attributes.position.needsUpdate=true;
    // Accumulate the actual triangle normals in owned buffers. The general
    // three.js recomputation allocates temporary vectors on each invocation.
    normals.fill(0);
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3;
      const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2],vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      for(let j=0;j<3;j++){const k=index[i+j]*3;normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz;}
    }
    for(let i=0;i<normals.length;i+=3){const length=Math.hypot(normals[i],normals[i+1],normals[i+2]);if(length>0){normals[i]/=length;normals[i+1]/=length;normals[i+2]/=length;}}
    geometry.attributes.normal.needsUpdate=true;
  }
  update();
  return {group,mesh,stations,metrics,update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();geometry.dispose();material.dispose();}};
}
