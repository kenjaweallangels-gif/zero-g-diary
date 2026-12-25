import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {formedCover} from './FormedCover.js';
import {portedPlate} from './PortedPlate.js';
import {panelBolt,rectangularRing} from './GalleyPanelMounts.js';

// Surface-mounted LCD hardware, metres. Existing model readings/power are owned by
// GalleyAssembly, not a second instrument simulation. Dimensions/PCB are authored.
export const GALLEY_READOUTS=Object.freeze({
 water:Object.freeze({x:.525,y:.445,panel:.112,width:.73,height:.27}),
 warmer:Object.freeze({x:-.525,y:.46,panel:.09,width:.73,height:.25}),
});

export function readoutPanelBores(spec){
 const h=spec.height+.03,holes=[];
 for(const sx of [-1,1])for(const sy of [-1,1]){
  holes.push({x:spec.x+sx*.370,y:spec.y+sy*(h/2-.01),r:.0018});
  holes.push({x:spec.x+sx*.30,y:spec.y+sy*.07,r:.0018});
 }
 return holes;
}
export function readoutFeedCutout(spec){return{x:spec.x,y:spec.y,width:.024,height:.012,radius:.003};}

function closeLeadEnds(B,mesh){
 const old=mesh.geometry,{position:p,normal:n,uv:u}=old.attributes,radial=old.parameters.radialSegments,segments=old.parameters.tubularSegments,positions=Array.from(p.array),normals=Array.from(n.array),uvs=Array.from(u.array),indices=Array.from(old.index.array),a=new T.Vector3(),b=new T.Vector3(),cross=new T.Vector3();
 for(const end of [0,1]){
  const start=end*segments*(radial+1),centre=new T.Vector3(),tangent=old.parameters.path.getTangent(end).normalize().multiplyScalar(end?1:-1),base=positions.length/3;
  for(let j=0;j<radial;j++)centre.add(new T.Vector3().fromBufferAttribute(p,start+j));centre.multiplyScalar(1/radial);
  for(let j=0;j<radial;j++){a.fromBufferAttribute(p,start+j);positions.push(...a.toArray());normals.push(...tangent.toArray());uvs.push(.5+.5*Math.cos(j*2*Math.PI/radial),.5+.5*Math.sin(j*2*Math.PI/radial));}
  const c=positions.length/3;positions.push(...centre.toArray());normals.push(...tangent.toArray());uvs.push(.5,.5);
  for(let j=0;j<radial;j++){a.fromBufferAttribute(p,start+j).sub(centre);b.fromBufferAttribute(p,start+(j+1)%radial).sub(centre);const pair=[base+j,base+(j+1)%radial];if(cross.crossVectors(a,b).dot(tangent)<0)pair.reverse();indices.push(c,...pair);}
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.userData.closedInsulatedLead=true;B.geometries.delete(old);old.dispose();B.geometries.add(geometry);mesh.geometry=geometry;return mesh;
}

export function buildGalleyReadout(B,g,kind){
 const s=GALLEY_READOUTS[kind],M=B.mats,p=s.panel,w=s.width+.03,h=s.height+.03,front=p+.018,back=p+.002,cellFront=p+.0157,cellBack=cellFront-.002,boardFront=p-.012,boardBack=boardFront-.0016;
 const localHoles=readoutPanelBores(s).filter((_,i)=>i%2===0).map(q=>({x:q.x-s.x,y:q.y-s.y,r:q.r}));
 const frame=B.mesh(g,formedCover(w,h,front-back,{radius:.005,ports:localHoles,cutouts:[{x:0,y:0,width:s.width-.006,height:s.height-.006,radius:.003}]}),M.dark,kind==='water'?'Gasketed live water-state readout bezel':'Live warmer-state bezel');frame.position.set(s.x,s.y,(front+back)/2);
 const gasket=B.mesh(g,rectangularRing(w+.002,h+.002,.002,w-.008,h-.008),M.rubber,'Readout perimeter gasket seated on the real appliance skin');gasket.position.set(s.x,s.y,p+.001);
 const cell=B.box(g,[s.x,s.y,(cellFront+cellBack)/2],[s.width,s.height,.002],M.button,'Retained LCD substrate behind the front lip');
 const lcd=B.label(g,[s.x,s.y,cellFront+.00005],[s.width,s.height],'',{live:true,display:true});
 const mounts=[];
 for(const q of localHoles)mounts.push(panelBolt(B,g,s.x+q.x,s.y+q.y,{front,rear:p-.002,radius:.0015,hole:.0018,spacerBack:p,spacerFront:front-.002,name:`${kind} display rim`}));
 const boardHoles=[-1,1].flatMap(sx=>[-1,1].map(sy=>({x:sx*.30,y:sy*.07,r:.0018}))),board=B.mesh(g,portedPlate(.68,.20,.0016,boardHoles),M.pcb,'LCD and temperature controller circuit carrier');board.position.set(s.x,s.y,(boardFront+boardBack)/2);
 for(const q of boardHoles){
  for(const [a,b,label]of [[boardFront,p-.002,'controller-to-skin sleeve'],[p,cellBack,'skin-to-LCD bonded support sleeve']]){const m=B.band(g,[s.x+q.x,s.y+q.y,(a+b)/2],.0018,.004,b-a,M.metal,label);m.rotation.x=Math.PI/2;}
  const rod=B.cylinder(g,[s.x+q.x,s.y+q.y,(boardBack+cellBack)/2],.0015,cellBack-boardBack,M.steel,'Captured controller/LCD tie stud through actual skin and PCB bores','z');
  const hex=new T.Shape();for(let i=0;i<6;i++){const a=i*Math.PI/3;if(i)hex.lineTo(.003*Math.cos(a),.003*Math.sin(a));else hex.moveTo(.003*Math.cos(a),.003*Math.sin(a));}hex.closePath();
  const head=B.mesh(g,new T.ExtrudeGeometry(hex,{depth:.0015,bevelEnabled:false}),M.steel,'Controller tie stud integral hex head bearing on the rear PCB face');head.position.set(s.x+q.x,s.y+q.y,boardBack-.0015);
 }
 // Three necessary controller functions; generic packages are not claimed as
 // a circuit-level electrical model or a qualified flight PCB layout.
 for(const [dx,dy,sx,sy,sz,label]of [[-.06,0,.018,.018,.003,'Temperature and control processor'],[0,0,.016,.012,.003,'LCD interface controller'],[.06,0,.030,.020,.006,'Isolated low-voltage controller supply']]){
  const chip=B.mesh(g,new RoundedBoxGeometry(sx,sy,sz,2,.0007),M.button,label);chip.position.set(s.x+dx,s.y+dy,boardFront+sz/2);
  for(const side of [-1,1])for(let i=0;i<4;i++)B.box(g,[s.x+dx+side*(sx/2+.001),s.y+dy+(i-1.5)*sy/5,boardFront+.00035],[.002,.001,.0007],M.steel,`${label} tinned carrier lead`);
 }
 const ribbonStart=boardFront+.003,ribbonEnd=cellBack;
 const ribbon=B.box(g,[s.x,s.y,(ribbonStart+ribbonEnd)/2],[.010,.0003,ribbonEnd-ribbonStart],M.rubber,'LCD signal flex through actual rounded skin cutout');
 // Flanges stay outside the skin; the smaller neck clears the real slot wall.
 for(const [z,d,ow,oh,ir]of [[p+.0005,.001,.028,.016,.002],[p-.001,.002,.0234,.0114,.0015],[p-.0025,.001,.028,.016,.002]]){
  const seal=B.mesh(g,rectangularRing(ow,oh,d,.020,.008,{radius:ow<.025?.0027:.004,innerRadius:ir}),M.rubber,'Flex feedthrough grommet flange or neck');seal.position.set(s.x,s.y,z);
 }
 const inputX=s.x+(kind==='water'?1:-1)*.315,inputY=s.y-.085;
 B.box(g,[inputX,inputY,boardBack-.00015],[.006,.006,.0003],M.steel,'Controller input pad bonded to circuit carrier');
 if(kind==='water')closeLeadEnds(B,B.pipe(g,[[.88,.325,.0875],[.88,.335,.0875],[inputX,inputY,.0875],[inputX,inputY,boardBack-.0003]],.0015,M.rubber,'Controller input lead from the retained dispenser power termination'));
 else{
  closeLeadEnds(B,B.pipe(g,[[-.82,.30,-.29],[-.82,.30,.05],[-.82,inputY,.05],[inputX,inputY,.060],[inputX,inputY,boardBack-.0003]],.0015,M.rubber,'Controller input lead from the actual rear power port'));
  for(const z of [-.16,-.04]){
   B.box(g,[-.82,.268,z],[.015,.002,.008],M.metal,'Controller harness clip foot on actual lower skin');
   B.box(g,[-.82,.283,z],[.004,.028,.004],M.metal,'Controller harness clip stem to retaining band');
   const clip=B.band(g,[-.82,.30,z],.0019,.003,.004,M.metal,'Retained internal controller cable band');clip.rotation.x=Math.PI/2;
  }
 }
 return{kind,spec:s,frame,gasket,cell,lcd,board,ribbon,mounts,boardFront,boardBack,cellFront,cellBack,
  frontEnvelope:{center:[s.x,s.y,(back+front+.005)/2],half:[w/2,h/2,(front+.005-back)/2]}};
}
