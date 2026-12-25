import * as T from 'three';
import {portedPlate} from './PortedPlate.js';

/** Proposed closed3mm sheet junctions with a common empty lumen. These are
 * authored routing hardware, not qualified pressure vessels, seals or welds. */
export function airSheetJunction(B,g,x,{y,z,half:h,wall:t,bore:r},right,prefix,left=true){
 const M=B.mats,s=2*h,inner=s-2*t,offset=h-t/2;
 for(const side of[-1,1]){
  const m=B.mesh(g,portedPlate(s,s,t,(side<0?left:right)?[{x:0,y:0,r}]:[],{radius:0}),M.paint,`${prefix} junction X wall`);m.position.set(x+side*offset,y,z);m.rotation.y=Math.PI/2;
  B.box(g,[x,y+side*offset,z],[inner,t,s],M.paint,`${prefix} junction closed Y wall`);
  const front=B.mesh(g,portedPlate(inner,inner,t,side>0?[{x:0,y:0,r}]:[],{radius:0}),M.paint,`${prefix} junction Z wall`);front.position.set(x,y,z+side*offset);
 }
}

/** Pads meet the real retained plate rear face; rails meet the component bottom.
 * No embedded blocks. Fasteners/preload/material and force response remain open. */
export function airBranchSupport(B,g,bays,x,half,{y,z},prefix){
 const M=B.mats,bay=bays.find(b=>Math.abs(b.position.x-x)<.4);
 if(!bay?.userData.backplate)throw new Error('Sorbent feed support needs its actual mounting backplate');
 bay.updateMatrix();const plate=bay.userData.backplate;plate.updateMatrix();plate.geometry.computeBoundingBox();const bounds=plate.geometry.boundingBox.clone().applyMatrix4(bay.matrix.clone().multiply(plate.matrix)),rear=bounds.min.z,back=rear-.003,bottom=y-half;
 if(x-.06<bounds.min.x||x+.06>bounds.max.x||!(back>z))throw new Error('Sorbent feed support exceeds its retained mounting face');
 B.box(g,[x,bottom-.05,rear-.0015],[.12,.1,.003],M.metal,`${prefix} support pad on retained backplate`);
 B.box(g,[x,bottom-.0015,(back+z)/2],[.12,.003,back-z],M.metal,`${prefix} support rail to component bottom`);
}

