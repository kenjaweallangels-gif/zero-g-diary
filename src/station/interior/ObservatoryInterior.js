import * as THREE from 'three';
import { OBSERVATORY_LAYOUT as O } from '../ObservatoryLayout.js';
import { ZoneBuilder, ff } from './Zone.js';
import { circle } from './Mesh.js';
import { handrail, lightPanel, sign, COL } from './Kit.js';
import {AFT_TRANSFER as A} from '../AftTransferLayout.js';
const V=(x,y,z)=>new THREE.Vector3(x,y,z),X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1);
export function buildObservatoryInterior(I){
  const B=new ZoneBuilder(I,O.zone,'Кормовой тоннель · обсерватория',new THREE.Matrix4(),{lite:I.lite,detail:I.detail,seed:173});
  const mid=(O.startX+O.endX)/2,len=O.startX-O.endX;
  for(const [start,end]of [[O.startX,A.x1],[A.x0,O.endX]])B.W.frame2D('paint',ff(V((start+end)/2,0,0),X,Z),circle(O.linerOuterRadius,64),circle(O.innerRadius,64),start-end,0xa9b8bb);
  B.cyl(V(O.startX+1.0,0,0),V(O.endX-.35,0,0),O.innerRadius-.02).passage=true;
  B.portal('ringHub',V(O.startX+.1,0,0),.94);
  B.portal('aftTransfer',V(A.x1,0,0),.94);B.portal('aftTransfer',V(A.x0,0,0),.94);
  for(const [start,end]of [[O.startX,A.x1],[A.x0,O.endX]])for(let x=start-.4;x>end+.25;x-=4.8){
    const railZ=Math.sqrt(O.innerRadius**2-.05**2);
    for(const side of [-1,1])handrail(B.K,V(x,.05,side*railZ),V(Math.max(x-3.7,end+.25),.05,side*railZ),V(0,0,-side),COL.rail,.04);
    const F=ff(V(x,.89,0),V(0,-1,0),X);lightPanel(B.K,F,.60,.16,[2.4,2.5,2.6]);B.light(x,.65,0);
  }
  sign(B.K,ff(V(O.endX+1.2,0,.91),V(0,0,-1),V(-1,0,0)),'ОБСЕРВАТОРИЯ · H — ПЕРЕХОД',1.45,.12,{ph:48});
  B.exposure=1.0;return B;
}
