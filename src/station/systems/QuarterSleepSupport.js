import * as T from 'three';
import {softPackGeometry,zipperPullGeometry} from '../interior/SoftStowage.js';
import {pouchRestraint} from './PouchRestraint.js';
import {portedPlate} from './PortedPlate.js';

let cached;
/** Authored retained bedding/support at rest, not an occupied sleeping bag or a certified crew restraint. */
export function quarterSleepSupport(){
 if(cached)return cached;
 const parts=[],add=(name,geometry,material,position=[0,0,0],rotation=null,color=null)=>{const part={name,geometry,material,position,rotation,color};parts.push(part);return part;},
  box=(name,p,size,material='metal')=>add(name,new T.BoxGeometry(...size),material,p),sheet=.0012;
 // Formed perimeter channels replace a ten-millimetre full-area plate; the webbing provides the load path.
 for(const y of [-.36,.36]){
  const ports=y>0?[.34,.74].flatMap(x=>[-.020,.020].map(dx=>({x:x+dx,y:0,r:.0022}))):[];
  add('Formed sleep-frame back web',portedPlate(1.96,.036,sheet,ports,{radius:.0004,curveSegments:8}),'metal',[0,y,-.9914]);
  for(const side of [-1,1])box('Returned sleep-frame channel edge',[0,y+side*.0174,-.9814],[1.96,sheet,.0188]);
  for(const x of [-.84,.84]){
   for(const side of [-1,1]){
    box('Thin-wall support standoff side',[x+side*(.060-sheet)/2,y,-1.03575],[sheet,.045,.0715]);
    box('Thin-wall support standoff return',[x,y+side*(.045-sheet)/2,-1.03575],[.060-2*sheet,sheet,.0715]);
   }
   box('Compliant frame mounting pad',[x,y,-.996],[.055,.04,.008],'rubber');
  }
 }
 for(const side of [-1,1]){
  const x=side*.962;box('Sleep-frame end web',[x,0,-.9914],[.036,.684,sheet]);
  for(const s of [-1,1])box('Returned sleep-frame end edge',[x+s*.0174,0,-.9814],[sheet,.684,.0188]);
 }
 const body=softPackGeometry(1.90,.63,.12);add('Closed packed bedding rest shape',body,'clothFine',[0,0,-.922],null,0x506f91);
 const rotated=body.clone().applyMatrix4(new T.Matrix4().makeRotationX(-Math.PI/2));
 for(const x of [-.55,.52]){
  // Rotate the bedding front into the tape generator's support plane; anchors lie on the formed flange.
  const geometry=pouchRestraint(rotated,x,.12,.63,{width:.035,thickness:.0015,anchorY:-.05,anchorZ:.36}).clone().applyMatrix4(new T.Matrix4().makeRotationX(Math.PI/2));
  add('Tension tape on actual bedding envelope',geometry,'cloth',[0,0,-.922],null,0x9eaaa5);
  for(const y of [-.36,.36]){
   const ports=[{x:-.023,y:0,r:.0022},{x:.023,y:0,r:.0022}];
   add('Bored frame flange under restraint clamp',portedPlate(.070,.036,sheet,ports,{radius:.002,curveSegments:6}),'metal',[x,y,-.9726]);
   add('Bored restraint end clamp',portedPlate(.060,.050,.0015,ports,{radius:.002,curveSegments:6}),'metal',[x,y,-.97125]);
   for(const dx of [-.023,.023]){
    add('Captive restraint clamp screw',new T.CylinderGeometry(.0019,.0019,.010,8),'metal',[x+dx,y,-.9735],[Math.PI/2,0,0]);
    add('Restraint screw head on actual clamp',new T.CylinderGeometry(.0035,.0035,.003,12),'metal',[x+dx,y,-.969],[Math.PI/2,0,0]);
   }
  }
 }
 rotated.dispose();
 // The seam follows the actual folded front, rather than hovering as a straight rectangular outline.
 const path=body.userData.softStowage.closure,Y=new T.Vector3(0,1,0),a=new T.Vector3(),b=new T.Vector3(),q=new T.Quaternion();
 for(let i=1;i<path.length;i++){
  a.fromArray(path[i-1]);b.fromArray(path[i]);const direction=b.clone().sub(a),length=direction.length();q.setFromUnitVectors(Y,direction.normalize());
  const geometry=new T.CylinderGeometry(.0006,.0006,length,6);geometry.applyQuaternion(q);add('Sewn bedding closure edge',geometry,'clothFine',a.add(b).multiplyScalar(.5).add(new T.Vector3(0,0,-.922)).toArray(),null,0x9eaaa5);
 }
 const [sx,sy,sz]=body.userData.softStowage.slider;box('Retained bedding zipper slider',[sx,sy,sz-.922],[.010,.013,.003],'rubber');
 add('Closed bedding zipper pull',zipperPullGeometry(),'metal',[sx,sy-.014,sz-.922+.0019]);
 cached=parts;return parts;
}
