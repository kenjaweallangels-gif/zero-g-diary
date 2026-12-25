import * as T from 'three';
import {sorbentRetainingBandGeometry} from './SorbentCanisterShell.js';

/** Match the actual band rear facets over the full saddle width, and meet the
 * real backplate. This is contact geometry, not a clamp/preload/friction model. */
export function buildSorbentRetainingAssembly(B,g,x,y){
 const band=B.mesh(g,sorbentRetainingBandGeometry(),B.mats.metal,'Split sorbent retaining band');band.position.set(x,y,-.12);
 const plate=g.userData.backplate;if(!plate)throw new Error('Sorbent saddle needs its actual backplate');plate.updateMatrix();plate.geometry.computeBoundingBox();const rear=plate.geometry.boundingBox.clone().applyMatrix4(plate.matrix).max.z+.12,position=band.geometry.attributes.position,points=new Map();
 for(let i=0;i<position.count;i++){const px=position.getX(i),pz=position.getZ(i);if(pz< -1e-6&&Math.abs(Math.hypot(px,pz)-.162)<1e-7)points.set(px+','+pz,[px,pz]);}
 const face=[...points.values()].sort((a,b)=>a[0]-b[0]),edge=x=>{for(let i=1;i<face.length;i++)if(face[i-1][0]<=x&&face[i][0]>=x){const a=face[i-1],b=face[i];return[x,a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])];}throw new Error('Saddle edge exceeds actual band facets');},front=[edge(-.04),...face.filter(p=>p[0]>-.04&&p[0]<.04),edge(.04)],outline=[[-.04,rear],[.04,rear],...front.slice().reverse()],shape=new T.Shape(outline.map(p=>new T.Vector2(...p)));shape.closePath();
 const geometry=new T.ExtrudeGeometry(shape,{depth:.045,steps:1,bevelEnabled:false});geometry.translate(0,0,-.0225);const saddle=B.mesh(g,geometry,B.mats.metal,'Canister saddle to mounting plate');saddle.position.set(x,y,-.12);saddle.rotation.x=Math.PI/2;
 saddle.geometry.userData.sorbentSaddle={frontProfileM:front.map(p=>[...p]),actualPlateFrontZ:rear-.12,bandContactHeightM:.025,preloadAndFrictionQualified:false};return{band,saddle};
}
