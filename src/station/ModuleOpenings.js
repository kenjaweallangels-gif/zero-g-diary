import {Vector3} from 'three';

/** The exterior module frame owns its port positions. Interior wells, glazing masks
 * and later physical shell cuts consume these same records instead of copied coordinates. */
export function moduleWindowPorts(hull,specs){
 return Object.freeze(specs.map((spec,index)=>{
  const {t,theta}=spec,r=spec.r??.32;
  if(![t,theta,r].every(Number.isFinite)||r<=0||r>=hull.r||Math.abs(t)+r>=hull.len/2)throw Error('Invalid module window port');
  return Object.freeze({id:`${hull.name}:window:${index}`,type:'disc',t,theta,r,c:hull.point(t,theta,hull.r),n:hull.normal(theta)});
 }));
}

/** Curved longitudinal strip boundaries, kept separate from radial round bores. */
export function moduleWindowStrips(hull,specs){
 return Object.freeze(specs.map((s,index)=>{
  const {centre,halfLength,halfWidth}=s,n=new Vector3(...s.normal);
  if(![centre,halfLength,halfWidth,...n.toArray()].every(Number.isFinite)||halfLength<=0||halfWidth<=0||halfWidth>=hull.r||Math.abs(centre)+halfLength>=hull.len/2||Math.abs(n.dot(hull.dir))>1e-9||Math.abs(n.length()-1)>1e-9)throw Error('Invalid module strip aperture');
  const theta=hull.thetaFor(n);
  return Object.freeze({id:`${hull.name}:strip:${index}`,type:'strip',centre,halfLength,halfWidth,from:centre-halfLength,to:centre+halfLength,theta,halfAngle:halfWidth/hull.r,n,a:hull.point(centre-halfLength,theta,hull.r),b:hull.point(centre+halfLength,theta,hull.r)});
 }));
}


/** Keep an authored circumferential weld land outside the retained window boss.
 * Reposition the complete decorative weld/rivet row, never hide a partial solid.
 * This is layout clearance, not a structural welding design. */
export function moduleSeamOffset(hull,requested){
 let t=requested;
 for(let pass=0;pass<=hull.windowPorts.length;pass++){
  let changed=false;
  for(const w of hull.windowPorts){const clear=w.r+.16;if(Math.abs(t-w.t)<clear-1e-10){t=w.t+(t<w.t?-clear:clear);changed=true;}}
  if(!changed){if(Math.abs(t)>hull.len/2-.5)throw Error('No clear module seam position');return t;}
 }
 throw Error('No nonoverlapping module seam position');
}

/** A full wrapped blanket/collar cannot remain over a newly bored skin.
 * Match the renderer's clipped blanket intervals, including its edge closure bands. */
export function assertModuleWindowLayerClearance(hull,blankets){
 for(const w of hull.windowPorts){
  const boss=w.r+.1;
  if(Math.abs(w.t)+boss>=hull.len/2-.7)throw Error('Uncut end collar overlaps module window');
  for(const s of blankets){
   if(!Number.isFinite(s.from)||!Number.isFinite(s.to))throw Error('Invalid module blanket interval');
   const from=Math.max(s.from,-hull.len/2+.74),to=Math.min(s.to,hull.len/2-.74);
   if(to-from<.2)continue;
   if(w.t+boss>from-.05&&w.t-boss<to+.05)throw Error('Uncut blanket overlaps module window');
  }
 }
}

/** Unrolled panel rectangles minus window boss bays. Keep every positive-area
 * remainder; deleting whole intersecting panels would discard unaffected skin.
 * Bays are authored external trim clearance, not pressure/impact qualification. */
export function moduleShieldPieces(hull,panel,radius){
 if(![panel.a0,panel.a1,panel.t0,panel.t1,radius].every(Number.isFinite)||panel.a1<=panel.a0||panel.t1<=panel.t0||radius<=hull.r)throw Error('Invalid module shield rectangle');
 let pieces=[{...panel}];const centre=(panel.a0+panel.a1)/2;
 for(const w of hull.windowPorts){
  const theta=centre+Math.atan2(Math.sin(w.theta-centre),Math.cos(w.theta-centre)),half=w.r+.16;
  const cut={a0:theta-half/radius,a1:theta+half/radius,t0:w.t-half,t1:w.t+half};
  pieces=pieces.flatMap(p=>{
   const a0=Math.max(p.a0,cut.a0),a1=Math.min(p.a1,cut.a1),t0=Math.max(p.t0,cut.t0),t1=Math.min(p.t1,cut.t1);
   if(a1-a0<=1e-10||t1-t0<=1e-10)return[p];
   return[{a0:p.a0,a1:a0,t0:p.t0,t1:p.t1},{a0:a1,a1:p.a1,t0:p.t0,t1:p.t1},{a0,a1,t0:p.t0,t1:t0},{a0,a1,t0:t1,t1:p.t1}].filter(q=>q.a1-q.a0>1e-10&&q.t1-q.t0>1e-10);
  });
 }
 return pieces;
}
