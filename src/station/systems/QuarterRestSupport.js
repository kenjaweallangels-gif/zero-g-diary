import * as T from 'three';
import {portedPlate} from './PortedPlate.js';
import {socketHead} from './SocketHead.js';
import {QUARTER_BEDDING_Z} from '../MeridianQuartersLayout.js';

/** Authored hollow coated grip on the existing sleep-frame return. This is a
 * hand support for a short break, not an occupied sleeping bag/body restraint.
 * Tube mesh and conservative capsule chain share the same extrusion centres. */
export function quarterRestSupport(B,parent){
 // Match the static bed placement, rather than silently attaching to its legacy prototype frame.
 const mounted=new T.Group();mounted.position.z=QUARTER_BEDDING_Z;parent.add(mounted);parent=mounted;
 const y=.36,z=-.816,r=.014,path=new T.CurvePath(),v=(x,z)=>new T.Vector3(x,y,z);
 path.add(new T.LineCurve3(v(.34,-.970),v(.34,-.850)));
 path.add(new T.QuadraticBezierCurve3(v(.34,-.850),v(.34,z),v(.374,z)));
 path.add(new T.LineCurve3(v(.374,z),v(.706,z)));
 path.add(new T.QuadraticBezierCurve3(v(.706,z),v(.74,z),v(.74,-.850)));
 path.add(new T.LineCurve3(v(.74,-.850),v(.74,-.970)));
 const shape=new T.Shape();shape.absarc(0,0,r,0,Math.PI*2,false);const hole=new T.Path();hole.absarc(0,0,.011,0,Math.PI*2,true);shape.holes.push(hole);
 const grip=B.mesh(parent,new T.ExtrudeGeometry(shape,{steps:64,extrudePath:path,bevelEnabled:false,curveSegments:12}),B.mats.yellow,'Retained private rest hand support');grip.userData.noBatch=true;
 const points=path.getSpacedPoints(64),compact=[],a=new T.Vector3(),b=new T.Vector3();
 for(const p of points){const n=compact.length;if(n>1){a.subVectors(compact[n-1],compact[n-2]);b.subVectors(p,compact[n-1]);if(a.cross(b).lengthSq()<1e-20){compact[n-1]=p;continue;}}compact.push(p);}
 const solids=[];for(let i=1;i<compact.length;i++)solids.push({type:'capsule',name:'rest support tube',a:compact[i-1],b:compact[i],radius:r});
 for(const x of [.34,.74]){
  B.mesh(parent,portedPlate(.050,.040,.002,[{x:-.020,y:0,r:.0022},{x:.020,y:0,r:.0022}],{radius:.002,curveSegments:8}),B.mats.metal,'Bored rest-support mounting foot').position.set(x,y,-.971);
  for(const dx of [-.020,.020]){
   B.cylinder(parent,[x+dx,y,-.981],.002,.030,B.mats.steel,'Retained rest-support frame screw','z');
   B.mesh(parent,socketHead(.0035,.004,{driveRadius:.0014,driveDepth:.0025}),B.mats.steel,'Captive rest-support hex head').position.set(x+dx,y,-.970);
   const profile=[[.0021,-.0015],[.0045,-.0015],[.0045,.0015],[.0021,.0015],[.0021,-.0015]].map(v=>new T.Vector2(...v));
   const seat=B.mesh(parent,new T.LatheGeometry(profile,Math.max(32,16/(globalThis.__THREE_DETAIL??1))),B.mats.steel,'Bored retained rest-support screw seat');seat.rotation.x=Math.PI/2;seat.position.set(x+dx,y,-.9935);
  }
  solids.push({type:'box',name:'rest support mounting foot',center:new T.Vector3(x,y,-.980),halfSize:new T.Vector3(.025,.020,.017),quaternion:new T.Quaternion()});
 }
 for(const p of compact)p.z+=QUARTER_BEDDING_Z;for(const c of solids)if(c.type==='box')c.center.z+=QUARTER_BEDDING_Z;
 return{grip,solids,rail:{a:v(.38,z+QUARTER_BEDDING_Z),b:v(.70,z+QUARTER_BEDDING_Z),radius:r,privateRest:true}};
}
