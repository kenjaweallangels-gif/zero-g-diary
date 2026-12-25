import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {TessellateModifier} from 'three/addons/modifiers/TessellateModifier.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
import {offset,roundRect} from './Mesh.js';
import {portedPlate} from '../systems/PortedPlate.js';

const cache=new Map();
const smooth01=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
let pull;
// Sparse authored gathers terminate inside a loaded panel. The earlier whole-face
// sine relief looked like moulded foam rather than the ESA/NASA packed cloth reference.
function cargoPanelCreases(w,h,phase){
 return [[-.45,.42,-.20,.15,.050,.0050],[.43,.44,.10,.25,.040,.0040],
  [-.44,-.42,-.08,-.27,.055,.0045],[.44,-.41,.19,-.12,.050,.0055],
  [-.45,.10,-.22,-.12,.035,.0030],[.47,-.04,.23,.11,.035,.0035],
  [.10,.48,-.06,.26,.040,.0035],[-.03,-.47,.12,-.18,.040,.0040]].map((c,i)=>{
   const shiftX=.030*Math.sin(phase+i*2.7),shiftY=.025*Math.cos(phase*.7+i*1.9);
   return[c[0]*w,c[1]*h,(c[2]+shiftX)*w,(c[3]+shiftY)*h,c[4]*Math.min(w,h),c[5]*(.8+.2*Math.cos(phase+i))];
  });
}

function cargoPanelIndent(x,y,creases){
 let indent=0;
 for(const [ax,ay,bx,by,width,depth] of creases){
  const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy))),
   distance=Math.hypot(x-ax-t*dx,y-ay-t*dy),taper=smooth01(t/.16)*(1-smooth01((t-.58)/.42));
  indent+=depth*taper*Math.exp(-((distance/width)**2));
 }
 return indent;
}

/** Authored packed-fabric rest shape inside the existing envelope, not a cloth/contents simulation. */
export function softPackGeometry(w,h,d,phase=0,profile='personal'){
 if(![w,h,d].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(phase)||!['personal','cargo'].includes(profile))throw new RangeError('Invalid soft-container envelope/profile');
 const key=[w,h,d,phase,profile].join('|');if(cache.has(key))return cache.get(key);
 const radius=Math.min(.035,d*.25,w*.12,h*.12),base=new RoundedBoxGeometry(w,h,d,2,radius),
  tessellated=new TessellateModifier(Math.max(w,h,d)/(profile==='cargo'?14:3),8).modify(base),p=tessellated.attributes.position,n=tessellated.attributes.normal;
 // Inward folds must stay below the corner reach: thin pouches otherwise fold
 // their rounded triangles through one another despite retaining closed edges.
 const amplitude=Math.min(.012,d*.08,radius*.4),fold=Math.min(.006,d*.04,radius*.2),
  cargoCreases=profile==='cargo'?cargoPanelCreases(w,h,phase):null;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),sx=x*2/w,sy=y*2/h,sz=z*2/d;
  const broad=(sx*sx*sy*sy+sy*sy*sz*sz+sz*sz*sx*sx)/3,
   edge=1-Math.max(Math.abs(sx),Math.abs(sy)),nearSeam=Math.exp(-(Math.max(0,edge)**2)/.06),
   crease=nearSeam*Math.sin(sy*9+sx*3+phase)**2*Math.abs(n.getZ(i));
  // Leave a flat central patch for the sewn label pocket, rather than floating it over a bulge.
  let pocket=Math.abs(n.getZ(i))>.8&&Math.abs(x)<w*.23&&Math.abs(y)<h*.16?0:1;
  let delta=(amplitude*broad+fold*crease)*pocket;
  if(profile==='cargo'){
   // Flatten only the real sewn ID patch. Broad smooth loading and sparse seam
   // gathers replace the rejected periodic pattern; this remains a static rest pose.
   pocket=Math.abs(n.getZ(i))>.8?Math.max(smooth01((Math.abs(x)/w-.21)/.04),smooth01((Math.abs(y)/h-.046)/.035)):1;
   const bandDistance=Math.min(Math.abs(x-w*.26),Math.abs(x+w*.26)),pressed=Math.exp(-((bandDistance/.012)**2)),
    front=Math.abs(n.getZ(i)),side=Math.abs(n.getX(i)),
    loaded=.0014*(.65+.35*Math.cos(sy*1.2+phase))*(.7+.3*sx*sx),
    relief=(loaded+.0028*pressed+cargoPanelIndent(x,y,cargoCreases))*front+
      .0015*(.6+.4*Math.cos(sy*1.5+phase))*side;
   delta=Math.min(radius*.42,relief*pocket);
  }
  p.setXYZ(i,x-n.getX(i)*delta,y-n.getY(i)*delta,z-n.getZ(i)*delta);
 }
 tessellated.deleteAttribute('normal');tessellated.deleteAttribute('uv');const geometry=mergeVertices(tessellated,1e-6);geometry.computeVertexNormals();
 geometry.computeBoundingSphere();const ray=new T.Raycaster(),probe=new T.Mesh(geometry,new T.MeshBasicMaterial()),closure=[],outline=roundRect(w*.90,h*.86,Math.min(.025,w*.07,h*.07),3);
 if(profile==='cargo'){geometry.boundsTree=new MeshBVH(geometry,{indirect:true});probe.raycast=acceleratedRaycast;ray.firstHitOnly=true;}
 const front=(x,y)=>{ray.set(new T.Vector3(x,y,d),new T.Vector3(0,0,-1));const hit=ray.intersectObject(probe)[0];if(!hit)throw new Error('Missing closed fabric front');return hit.point.z;};
 const surfacePoint=(x,y)=>[x,y,front(x,y)+.0006];
 const follow=(a,b,depth=0)=>{
  // A chord across two folded triangles can hover above the fabric even when both ends touch.
  const samples=[.25,.5,.75].map(t=>surfacePoint(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t));
  if(depth<6&&samples.some((p,i)=>Math.abs(p[2]-(a[2]+(b[2]-a[2])*(i+1)/4))>.0003)){follow(a,samples[1],depth+1);follow(samples[1],b,depth+1);}
  else closure.push(a);
 };
 for(let i=0;i<outline.length;i++){
  const a=outline[i],b=outline[(i+1)%outline.length],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.08);
  for(let k=0;k<steps;k++)follow(surfacePoint(a[0]+(b[0]-a[0])*k/steps,a[1]+(b[1]-a[1])*k/steps),surfacePoint(a[0]+(b[0]-a[0])*(k+1)/steps,a[1]+(b[1]-a[1])*(k+1)/steps));
 }
 closure.push([...closure[0]]);
 const slider=[w*.15,h*.43,front(w*.15,h*.43)+.0015];
 probe.material.dispose();geometry.userData.softStowage={envelope:[w,h,d],phase,profile,foldMeters:fold,restShapeOnly:true,closure,slider};base.dispose();tessellated.dispose();cache.set(key,geometry);return geometry;
}

/** Fixed closed zipper: seam, slider and a returned metal pull with a real finger opening.
 * Future-station proportions, not an operable closure or a replica of one flight CTB. */
export function zipperPullGeometry(){return pull||(pull=portedPlate(.012,.026,.0008,[{x:0,y:-.005,r:.003}],{radius:.001,curveSegments:4}));}

/** A closed flat webbing loop, anchored at both ends. Metres; no gravity-dependent sag. */
export function carryHandleGeometry(w,h){
 const p=[],halfSpan=Math.min(w*.18,.09),width=.018,thickness=.0015,lift=.012,loops=[];
 for(let i=0;i<=12;i++){const t=i/12,x=(t*2-1)*halfSpan,y=h/2+.001+lift*Math.sin(Math.PI*t),slope=lift*Math.PI*Math.cos(Math.PI*t)/(2*halfSpan),norm=new T.Vector3(-slope,1,0).normalize();
  loops.push([[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+norm.x*a*thickness/2,y+norm.y*a*thickness/2,b*width/2]));
 }
 const tri=(a,b,c)=>p.push(...a,...b,...c);
 for(let i=0;i<loops.length-1;i++)for(let k=0;k<4;k++){const j=(k+1)%4;tri(loops[i][k],loops[i][j],loops[i+1][j]);tri(loops[i][k],loops[i+1][j],loops[i+1][k]);}
 tri(loops[0][0],loops[0][2],loops[0][1]);tri(loops[0][0],loops[0][3],loops[0][2]);const end=loops.at(-1);tri(end[0],end[1],end[2]);tri(end[0],end[2],end[3]);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));geometry.computeVertexNormals();return geometry;
}

export function registerSoftContainer(K,M,envelope,kind){
 const registry=K.softStowage||(K.softStowage=[]),id='CTB-'+String(registry.length+1).padStart(4,'0'),matrix=K.zoneMatrix?new T.Matrix4().multiplyMatrices(K.zoneMatrix,M):M;
 const record={id,zone:K.zoneId||'local',frame:K.zoneFrame||'zone-local',transform:matrix.toArray(),envelope,kind,contents:null,interaction:'visual stowage; retrieval not implemented'};registry.push(record);return record;
}

/** Shared glyph cells keep genuine object IDs sharp without allocating a full label per bag. */
export function containerLabel(K,M,w,h,d,id){
 const W=K.W,tagW=Math.min(.16,w*.40),tagH=Math.min(.050,h*.20),z=d/2+.0007,
  background=K.T.label(' ',{w:8,h:8,bg:'#e8e5dc'});
 W.box(K.set+'label',offset(M,0,0,z),tagW,tagH,.0014,0xffffff,background,background);
 const glyphW=Math.min(tagH*.35,tagW/(id.length+1)),glyphH=glyphW*48/40;
 for(let i=0;i<id.length;i++){const uv=K.T.label(id[i],{w:40,h:48,size:36,bg:'#e8e5dc',fg:'#22272b',bold:false});W.quad(K.set+'label',offset(M,(i-(id.length-1)/2)*glyphW,0,z+.00085),glyphW,glyphH,0xffffff,uv);}
 return{width:tagW,height:tagH,z};
}
