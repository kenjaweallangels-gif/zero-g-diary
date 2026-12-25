import * as T from 'three';

/** Authored flared thermal/trim liner, not a qualified pressure-window design.
 * The closed returned sheet seats in the actual polygonal front opening. Its
 * half-spaces follow the same facets and stop at the existing inner glazing. */
export function flaredWindowWell(Z,M,depth,innerRadius,outerRadius){
 const W=Z.W,thickness=.0015,length=depth-.02,segments=W.seg(28,8),factor=Math.min(1.25,W.detail),faceInner=outerRadius-thickness,
  slope=(faceInner-innerRadius)/length,c=Math.cos(Math.PI/segments),sector=2*Math.PI/segments,
  axis=M.clone().multiply(new T.Matrix4().makeRotationX(Math.PI/2));
 // Separate profile edges keep a returned sheet's opposing faces from sharing normals.
 const foldedProfile=(material,profile,color)=>{for(let j=1;j<profile.length;j++)W.lathe(material,axis,[profile[j-1],profile[j]],segments/factor,color);};
 foldedProfile('paint',[[innerRadius,0],[innerRadius+thickness,0],[outerRadius,length],[faceInner,length],[innerRadius,0]],0xaeb5b5);
 // A returned, closed glazing seat joins the liner at its two actual cone radii.
 // Capture the whole actual glazing polygon, including mismatched facet counts at low detail.
 const r0=innerRadius+slope*.0585,r1=innerRadius+slope*.0615,glassRadius=(innerRadius-.04)*Math.cos(Math.PI/W.seg(32,6));
 foldedProfile('metal',[[glassRadius,.0585],[r0,.0585],[r1,.0615],[glassRadius,.0615],[glassRadius,.0585]],0x8c9697);
 const planes=[],origin=new T.Vector3().setFromMatrixPosition(M);
 const add=(x,y,z,offset)=>{const n=new T.Vector3(x,y,z),scale=n.length();n.divideScalar(scale).transformDirection(M);planes.push({normal:n.toArray(),offset:offset/scale+n.dot(origin)});};
 add(0,0,-1,-.06);add(0,0,1,depth+.85);
 for(let i=0;i<segments;i++){
  const a=(i+.5)*sector,x=Math.cos(a),y=Math.sin(a);
  add(x,y,-slope*c,innerRadius*c);
  // Continue the throat into the aisle without widening through the front rim.
  add(x,y,0,faceInner*c);
 }
 Z.volumes.push({type:'convex',planes,passage:true});
 return{segments,faceInner,openingRadius:a=>{const relative=((a%(2*Math.PI)+2*Math.PI)%(2*Math.PI))%sector-sector/2;return outerRadius*c/Math.cos(relative);}};
}
