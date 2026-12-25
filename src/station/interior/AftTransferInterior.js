import * as T from 'three';
import {AFT_TRANSFER as D} from '../AftTransferLayout.js';
import {MeshWriter,radialPair,roundRectRadius,offset} from './Mesh.js';
import {ZoneBuilder,ff} from './Zone.js';
import {handrail,lightPanel,sign,COL,CBM} from './Kit.js';
import {immutablePrismShape} from '../../core/ImmutablePrismShape.js';
const V=(...v)=>new T.Vector3(...v),X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1);
const outlines=(hx,hy,inner)=>{const a=Math.atan2(hy,hx);return radialPair(t=>roundRectRadius(hx,hy,0,t),inner,64,0,[a,Math.PI-a,Math.PI+a,Math.PI*2-a]);};

/** One closed pressure-panel definition is used for exterior and interior faces. */
export function aftTransferPanels(detail=1){
 const W=new MeshWriter(detail),radial=(hx,hy,r)=>outlines(hx,hy,()=>r);
 for(const x of [D.x0,D.x1]){
  const [o,i]=radial(D.halfZ,D.halfY,D.axialBore);
  W.frame2D('paint',ff(V(x,0,0),X,Z),o,i,D.skin,0xd1d5d2);
 }
 for(const s of [-1,1])W.box('paint',ff(V(D.x,s*(D.halfY+D.skin/2),0),V(0,s,0),X),D.x1-D.x0,D.halfZ*2,D.skin,0xd1d5d2);
 W.box('paint',ff(V(D.x,0,-D.halfZ-D.skin/2),Z,X),D.x1-D.x0,D.halfY*2,D.skin,0xd1d5d2);
 const [o,i]=outlines((D.x1-D.x0)/2,D.halfY,a=>roundRectRadius(CBM.w/2,CBM.w/2,CBM.r,a));
 // CBM clear opening uses its actual rounded square, rather than a blocked decorative hatch.
 W.frame2D('paint',ff(V(D.x,0,D.halfZ),Z,X),o,i,D.skin,0xd1d5d2);
 return W.build();
}
export function aftAirlockFrontCap(){
 const W=new MeshWriter(1),[o,i]=radialPair(()=>2.05,a=>roundRectRadius(CBM.w/2,CBM.w/2,CBM.r,a),64);
 W.frame2D('paint',ff(V(D.x,0,D.halfZ+.04),Z,X),o,i,.08,0xd1d5d2);
 return [...W.build().values()][0];
}
/** Convex wedges follow the same finite panel outlines; no solid box across a real opening. */
export function aftTransferColliders(){
 const result=[],radial=outlines;
 const panel=(F,o,i)=>{
  const center=new T.Vector3().setFromMatrixPosition(F),quaternion=new T.Quaternion().setFromRotationMatrix(F);
  for(let k=0;k<o.length;k++){
   const j=(k+1)%o.length,vs=[i[k],o[k],o[j],i[j]],points=vs.flat(),planes=[];
   for(let n=0;n<4;n++){const a=vs[n],b=vs[(n+1)%4],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);planes.push(dy/len,-dx/len,(dy*a[0]-dx*a[1])/len);}
   result.push({type:'prism',center:center.clone(),quaternion:quaternion.clone(),shape:immutablePrismShape({points,planes,halfDepth:D.skin/2}),name:'aft transfer bored pressure panel'});
  }
 };
 for(const x of [D.x0,D.x1])panel(ff(V(x,0,0),X,Z),...radial(D.halfZ,D.halfY,()=>D.axialBore));
 panel(ff(V(D.x,0,D.halfZ),Z,X),...radial((D.x1-D.x0)/2,D.halfY,a=>roundRectRadius(CBM.w/2,CBM.w/2,CBM.r,a)));
 panel(ff(V(D.x,0,D.halfZ+.04),Z,X),...radialPair(()=>2.05,a=>roundRectRadius(CBM.w/2,CBM.w/2,CBM.r,a),64));
 for(const s of [-1,1])result.push({type:'box',center:V(D.x,s*(D.halfY+D.skin/2),0),halfSize:V((D.x1-D.x0)/2,D.skin/2,D.halfZ),quaternion:new T.Quaternion(),name:'aft transfer pressure wall'});
 result.push({type:'box',center:V(D.x,0,-D.halfZ-D.skin/2),halfSize:V((D.x1-D.x0)/2,D.halfY,D.skin/2),quaternion:new T.Quaternion(),name:'aft transfer pressure wall'});
 return result;
}
export function buildAftTransferInterior(I){
 const B=new ZoneBuilder(I,'aftTransfer','Кормовой узел · подготовка и переход',new T.Matrix4(),{lite:I.lite,detail:I.detail,seed:174});
 for(const g of aftTransferPanels(I.detail).values()){B.W.geometry('paint',new T.Matrix4(),g);g.dispose();}
 B.box(D.x,0,0,(D.x1-D.x0-D.skin)/2,D.halfY,D.halfZ-D.skin/2);
 for(const x of [D.x0,D.x1]){B.cyl(V(x-.8,0,0),V(x+.8,0,0),D.axialBore).passage=true;B.portal('observatory',V(x,0,0),D.axialBore);}
 B.box(D.x,0,D.halfZ,CBM.w/2,CBM.w/2,.8).passage=true;
 B.portal('aftAirlockE',V(D.x,0,D.halfZ+.05),.72);
 B.carveBox(new T.Matrix4().makeTranslation(D.x,0,0),(D.x1-D.x0)/2+.1,D.halfY+.1,D.halfZ+.1);
 for(const s of [-1,1]){
  handrail(B.K,V(D.x0+.18,s*D.halfY,-1.1),V(D.x1-.18,s*D.halfY,-1.1),V(0,-s,0),COL.rail,.04);
  lightPanel(B.K,ff(V(D.x,s*(D.halfY-.02),.6),V(0,-s,0),X),1.3,.18);
 }
 B.light(D.x,1.25,.7);B.light(D.x,-1.25,-.7);
 sign(B.K,ff(V(D.x,1.13,D.halfZ-.055),V(0,0,-1),V(-1,0,0)),'ШЛЮЗ ВКД-2',1.05,.13,{ph:48});
 return B;
}
