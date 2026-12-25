import {Vector3,Quaternion,Curve,CurvePath,LineCurve3,BufferGeometry,Float32BufferAttribute,CylinderGeometry,TorusGeometry,Shape,Path,ExtrudeGeometry} from 'three';
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const SEGMENTS=64,SIDES=12,RADIUS=.003;
class HarnessBend extends Curve{
 constructor(a,center,normal,angle){super();this.center=center;this.radial=a.clone().sub(center);this.normal=normal;this.angle=angle;}
 getPoint(t,out=V()){return out.copy(this.radial).applyAxisAngle(this.normal,this.angle*t).add(this.center);}
 getTangent(t,out=V()){return out.copy(this.radial).applyAxisAngle(this.normal,this.angle*t).crossVectors(this.normal,out).normalize();}
}

/** Authored, fixed 6mm cabin harnesses. NASA-STD-8739.4A informs supported
 * routing/strain relief only: these are not certified electrical assemblies.
 * No wall penetration, dynamic cable, connector state or force model is implied. */
export function createPilotCabinHarness(solids,wallPlanes){
 const added=[],harnesses=[];
 const capsule=(name,a,b,radius,detail)=>{const s={type:'capsule',name,a,b,radius,detail};added.push(s);return s;};
 for(const sign of [-1,1]){
  const id=sign<0?'pilot':'companion',grip=solids.find(s=>s.name===id+':hand-controller'),console=solids.find(s=>s.name===id+':console');
  const start=V(grip.center.x+sign*.043,-.079,-1.37),out=V(sign,0,0),end=V(sign*.13,-.106,-.049).applyQuaternion(console.quaternion).add(console.center),rear=V(0,0,-1).applyQuaternion(console.quaternion);
  const from=start.clone().addScaledVector(out,.036),to=end.clone().addScaledVector(rear,.040);
  capsule(id+':cable-plug:grip',start,from,.0055,{role:'plug',end:'grip',mount:grip.name,axis:out,radius:.0055,bootRadius:.003});
  capsule(id+':cable-plug:console',end,to,.011,{role:'plug',end:'console',mount:console.name,axis:rear,radius:.010,bootRadius:.003});
  const corners=[from,V(sign*1.36,-.079,-1.37),V(sign*1.30,-.20,-1.51),V(sign*1.15,-.20,-1.86),V(sign*1.00,to.y+.10*rear.y,to.z+.10*rear.z),to.clone().addScaledVector(rear,.10),to];
  // Trim each corner into a tangent-continuous circular fillet. Explicit
  // straight end sections align the jacket with both connector backshells.
  const path=new CurvePath(),fillets=[];let previous=corners[0];
  for(let i=1;i<corners.length-1;i++){
   const p=corners[i],before=corners[i-1],after=corners[i+1],trim=Math.min(.09,p.distanceTo(before)*.45,p.distanceTo(after)*.45),a=p.clone().lerp(before,trim/p.distanceTo(before)),b=p.clone().lerp(after,trim/p.distanceTo(after));
   const incoming=p.clone().sub(before).normalize(),outgoing=after.clone().sub(p).normalize(),normal=incoming.clone().cross(outgoing).normalize(),angle=incoming.angleTo(outgoing),radius=trim/Math.tan(angle/2),center=a.clone().addScaledVector(normal.clone().cross(incoming),radius);
   path.add(new LineCurve3(previous,a));path.add(new HarnessBend(a,center,normal,angle));fillets.push({a,b,center,normal,angle,radiusM:radius});previous=b;
  }path.add(new LineCurve3(previous,corners.at(-1)));
  const frames=path.computeFrenetFrames(SEGMENTS,false),points=[],rings=[];
  for(let i=0;i<=SEGMENTS;i++){
   const p=path.getPointAt(i/SEGMENTS);points.push(p);const ring=[];
   for(let j=0;j<SIDES;j++){const angle=j/SIDES*Math.PI*2;ring.push(p.clone().addScaledVector(frames.normals[i],RADIUS*Math.cos(angle)).addScaledVector(frames.binormals[i],RADIUS*Math.sin(angle)));}rings.push(ring);
  }
  for(let i=0;i<SEGMENTS;i++)capsule(`${id}:cable-jacket:${i}`,points[i],points[i+1],RADIUS+1e-7,{role:'jacket',rings:[rings[i],rings[i+1]],capStart:i===0,capEnd:i===SEGMENTS-1});
  const clamps=[];
  // Clamp straight portions of the outer route to the actual lower wall plane.
  // Feet stop at its inner material face; no fictitious penetration or floating
  // cable band supplies the support.
  for(const [segment,u] of [[2,.35],[2,.65],[3,.55]]){
   const desired=corners[segment].clone().lerp(corners[segment+1],u);let index=1;
   for(let i=2;i<points.length-1;i++)if(points[i].distanceToSquared(desired)<points[index].distanceToSquared(desired))index=i;
   const p=points[index].clone(),tangent=frames.tangents[index].clone();let plane=wallPlanes[0];
   for(const candidate of wallPlanes.slice(0,-2))if(p.dot(candidate.normal)-candidate.offset>p.dot(plane.normal)-plane.offset)plane=candidate;
   const normal=plane.normal.clone(),wall=p.clone().addScaledVector(normal,plane.offset-p.dot(normal)),ringNormal=normal.clone().addScaledVector(tangent,-normal.dot(tangent)).normalize(),stem=p.clone().addScaledVector(ringNormal,.005),footFront=wall.clone().addScaledVector(normal,-.003);
   const name=`${id}:cable-clamp:${clamps.length}`,axis=tangent.clone();
   capsule(name+':ring',p.clone().addScaledVector(axis,-.002),p.clone().addScaledVector(axis,.002),.0061,{role:'clamp-ring',center:p,axis});
   capsule(name+':stem',stem,footFront,.003,{role:'clamp-stem'});
   const foot={type:'box',name:name+':foot',center:wall.clone().addScaledVector(normal,-.0015),halfSize:V(.012,.012,.0015),quaternion:new Quaternion().setFromUnitVectors(V(0,0,1),normal),detail:{role:'clamp-foot'}};added.push(foot);
   clamps.push({name,center:p,wall,normal,foot:foot.name,stem:name+':stem',ring:name+':ring',plane:{normal:normal.clone(),offset:plane.offset}});
  }
  harnesses.push({id,from,to,gripMount:start,consoleMount:end,points,fillets,clamps,radiusM:RADIUS,radialSegments:SIDES,segments:SEGMENTS,lengthM:path.getLength(),electricalModel:false});
 }
 return{solids:added,harnesses};
}

/** Feed the existing shared material batches; no extra draw or live update. */
export function addPilotCabinHarnessPart(source,add){
 const d=source.detail,name=source.name;
 const cylinder=(suffix,a,b,r0,r1,key='frame',sides=16)=>{const axis=b.clone().sub(a),q=new Quaternion().setFromUnitVectors(V(0,1,0),axis.clone().normalize());add(name+suffix,new CylinderGeometry(r1,r0,axis.length(),sides),key,source,a.clone().add(b).multiplyScalar(.5),q);};
 if(d.role==='jacket'){
  const positions=[],normals=[],uv=[],[a,b]=d.rings,n=a.length;
  const vertex=(p,center,u,v,capNormal=null)=>{positions.push(p.x,p.y,p.z);const normal=capNormal||p.clone().sub(center).normalize();normals.push(normal.x,normal.y,normal.z);uv.push(u,v);};
  for(let i=0;i<n;i++){const j=(i+1)%n;vertex(a[i],source.a,i/n,0);vertex(a[j],source.a,(i+1)/n,0);vertex(b[i],source.b,i/n,1);vertex(a[j],source.a,(i+1)/n,0);vertex(b[j],source.b,(i+1)/n,1);vertex(b[i],source.b,i/n,1);}
  const axis=source.b.clone().sub(source.a).normalize();
  for(const[start,ring,center]of[[d.capStart,a,source.a],[d.capEnd,b,source.b]])if(start){const front=ring===a,normal=axis.clone().multiplyScalar(front?-1:1);for(let i=0;i<n;i++){const j=(i+1)%n;vertex(center,center,.5,.5,normal);vertex(ring[front?j:i],center,0,0,normal);vertex(ring[front?i:j],center,1,0,normal);}}
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('normal',new Float32BufferAttribute(normals,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));add(name+':closed-jacket',g,'polymer',source);
 }else if(d.role==='plug'){
  const axis=source.b.clone().sub(source.a),joint=source.a.clone().addScaledVector(axis,.58);
  cylinder(':coupling',source.a,joint,d.radius,d.radius);cylinder(':strain-relief',joint,source.b,d.radius*.8,d.bootRadius,'polymer');
  const q=new Quaternion().setFromUnitVectors(V(0,0,1),d.axis);
  for(const u of [.18,.42])add(name+':locking-rib',new TorusGeometry(d.radius-.0006,.0006,6,20),'frame',source,source.a.clone().addScaledVector(axis,u),q);
  // Distinct light identification sleeves: one at pilot, two at reserve.
  for(let i=0;i<(name.startsWith('pilot:')?1:2);i++)cylinder(':id-sleeve',source.a.clone().addScaledVector(axis,.70+i*.10),source.a.clone().addScaledVector(axis,.74+i*.10),d.radius*.8-(d.radius*.8-d.bootRadius)*(.14+i*.10)/.42,d.radius*.8-(d.radius*.8-d.bootRadius)*(.12+i*.10)/.42,'thread');
 }else if(d.role==='clamp-ring'){
  const q=new Quaternion().setFromUnitVectors(V(0,0,1),d.axis);add(name+':strap',new TorusGeometry(.0043,.0015,8,16),'frame',source,d.center,q);
 }else if(d.role==='clamp-stem')cylinder(':support',source.a,source.b,.003,.003);
 else if(d.role==='clamp-foot'){
  const shape=new Shape();shape.moveTo(-.012,-.012);shape.lineTo(.012,-.012);shape.lineTo(.012,.012);shape.lineTo(-.012,.012);shape.closePath();
  for(const x of[-.008,.008]){const hole=new Path();hole.absarc(x,0,.0025,0,Math.PI*2,true);shape.holes.push(hole);}
  add(name+':wall-pad',new ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false,curveSegments:6,steps:1}),'frame',source,V(0,0,-.0015));
  // Flush captive inserts fill actual pad bores. Hidden wall threads/loads
  // are unmodelled; the complete visible assembly ends at the inner wall.
  const q=new Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2);
  for(const x of[-.008,.008])add(name+':captive-insert',new CylinderGeometry(.0025,.0025,.003,12),'polymer',source,V(x,0,0),q);
 }
}
