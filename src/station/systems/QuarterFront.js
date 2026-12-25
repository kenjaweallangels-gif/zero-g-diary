import * as T from 'three';
import {QUARTER as Q} from '../MeridianQuartersLayout.js';

function rounded(path,w,h,r){const x=w/2,y=h/2;path.moveTo(-x+r,-y);path.lineTo(x-r,-y);path.quadraticCurveTo(x,-y,x,-y+r);path.lineTo(x,y-r);path.quadraticCurveTo(x,y,x-r,y);path.lineTo(-x+r,y);path.quadraticCurveTo(-x,y,-x,y-r);path.lineTo(-x,-y+r);path.quadraticCurveTo(-x,-y,-x+r,-y);return path;}
let front;
/** Closed acoustic/composite front, real doorway and separate through ventilation ports. */
export function quarterFrontGeometry(){
 if(front)return front;const shape=rounded(new T.Shape(),Q.width,Q.height,.02);
 shape.holes.push(rounded(new T.Path(),Q.openingWidth,Q.openingHeight,Q.openingCornerRadius));
 for(const [x,y]of [[-Q.airX,Q.airY],[Q.airX,-Q.airY]]){const hole=new T.Path();hole.absarc(x,y,Q.airPortRadius,0,Math.PI*2,true);shape.holes.push(hole);}
 front=new T.ExtrudeGeometry(shape,{depth:Q.skin,bevelEnabled:false,curveSegments:Q.openingCornerSegments});front.translate(0,0,-Q.skin/2);return front;
}
