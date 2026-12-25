import * as T from 'three';

const FACETS=40,PORT=.021,NECK=.024,THICKNESS=.0025;
function capsule(r){const p=[[0,-.365-r]];for(let i=1;i<=8;i++){const a=-Math.PI/2+i*Math.PI/16;p.push([r*Math.cos(a),-.365+r*Math.sin(a)]);}p.push([r,.365]);for(let i=1;i<=8;i++){const a=i*Math.PI/16;p.push([r*Math.cos(a),.365+r*Math.sin(a)]);}return p;}
function cutTop(p,r){const a=p.at(-2),b=p.at(-1);return[r,a[1]+(b[1]-a[1])*(a[0]-r)/(a[0]-b[0])];}

/** Fixed-facet material surface; zero-area pole triangles/axis strips are never
 * emitted. Independent triangle normals keep thin opposing material faces valid. */
function closedProfile(profile){
 const positions=[],normals=[],uv=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3(),point=(p,i)=>new T.Vector3(p[0]*Math.sin(i/FACETS*Math.PI*2),p[1],p[0]*Math.cos(i/FACETS*Math.PI*2));
 for(let i=0;i<FACETS;i++)for(let j=0;j<profile.length-1;j++){
  const p=point(profile[j],i),q=point(profile[j],i+1),r=point(profile[j+1],i),s=point(profile[j+1],i+1);
  for(const tri of[[p,q,r],[s,r,q]]){[a,b,c].forEach((v,k)=>v.copy(tri[k]));n.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a));if(n.lengthSq()<1e-24)continue;n.normalize();for(const v of tri){positions.push(v.x,v.y,v.z);normals.push(n.x,n.y,n.z);uv.push(Math.atan2(v.x,v.z)/(2*Math.PI)+.5,(v.y+.515)/1.03);}}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));return g;
}

/** Same outer faceted capsule except its real upper bore; proposed2.5mm hollow
 * shell. No sorbent medium, pressure/material/thermal/hold-up qualification. The
 * lower closed port/valve interfaces are intentionally not qualified here. */
export function sorbentCanisterShell({lowerPort=false}={}){
 const outer=capsule(.15),inner=capsule(.15-THICKNESS),outerNeck=cutTop(outer,NECK),outerPort=cutTop(outer,PORT),innerPort=cutTop(inner,PORT),profile=lowerPort?[[PORT,-outerPort[1]],[NECK,-outerNeck[1]],...outer.slice(1,-1),outerNeck,outerPort,innerPort,...inner.slice(1,-1).reverse(),[PORT,-innerPort[1]],[PORT,-outerPort[1]]]:[...outer.slice(0,-1),outerNeck,outerPort,innerPort,...inner.slice(0,-1).reverse(),outer[0]],geometry=closedProfile(profile);
 geometry.userData.sorbentCanisterShell={facets:FACETS,nominalWallM:THICKNESS,portRadiusM:PORT,outerProfileM:profile.slice(0,outer.length+(lowerPort?2:1)),innerProfileM:lowerPort?[[PORT,-innerPort[1]],...inner.slice(1,-1),innerPort]:inner.slice(0,-1).concat([innerPort]),pressureAndHoldUpQualified:false,lowerPortQualified:false};if(lowerPort)geometry.userData.sorbentCanisterShell.lowerGeometryPort=true;return geometry;
}

/** Bottom neck face follows the actual retained faceted cap face. Opposing
 * shared faces touch without embedding either material into the other. */
export function sorbentUpperCoupling(){
 const outer=capsule(.15),port=cutTop(outer,PORT),neck=cutTop(outer,NECK),geometry=closedProfile([[PORT,port[1]-.53],[NECK,neck[1]-.53],[NECK,.04],[PORT,.04],[PORT,port[1]-.53]]);
 geometry.userData.sorbentUpperCoupling={facets:FACETS,innerRadiusM:PORT,outerRadiusM:NECK,lowerSeatProfileM:[port,neck],matchedCapQualified:false};return geometry;
}

/** Matching radial facets establish a nominal face contact, not strap preload. */
export function sorbentRetainingBandGeometry(){return closedProfile([[.15,-.0125],[.162,-.0125],[.162,.0125],[.15,.0125],[.15,-.0125]]);}

/** Matched lower cap seat and a proposed26-to48mm reducer; no seal acceptance. */
export function sorbentLowerNeckGeometry(){
 const outer=capsule(.15),portY=-.06-cutTop(outer,PORT)[1],neckY=-.06-cutTop(outer,NECK)[1];return closedProfile([[.0105,-.67],[.013,-.67],[NECK,neckY],[PORT,portY],[.0105,-.67]]);
}
