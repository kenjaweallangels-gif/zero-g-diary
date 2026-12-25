import {Group,Mesh,Vector2,MeshStandardMaterial} from 'three';
import * as T from 'three';
import {PILOT_HATCH_DIMENSIONS as H} from './PilotCabinHatch.js';
const CylinderGeometry=T.ExactCylinderGeometry||T.CylinderGeometry,LatheGeometry=T.ExactLatheGeometry||T.LatheGeometry;
export const PILOT_HATCH_LEAF_CONSTRUCTION=Object.freeze({skinM:.002,rimInsetM:.018});

/** Actual moving leaf only: fixed hinge supports, handles, seals and dog catches
 * are still separate hardware work. It shares the mechanism's body-frame pose;
 * it does not operate the model or pretend to implement pressure/boarding. */
export function createPilotHatchLeafView(model){
  if(!model?.collider||!model?.rotation?.isQuaternion)throw new TypeError('A pilot hatch model is required');
  const group=new Group();group.name='PilotHatchMovingLeaf';group.position.copy(model.pivot);
  // Hollow60mm envelope: two2mm skins and an18mm radial perimeter frame.
  // Internal load reinforcement and the material/mass ledger remain unfinished;
  // a solid60mm disc must not masquerade as a mass-qualified spacecraft hatch.
  const {skinM,rimInsetM}=PILOT_HATCH_LEAF_CONSTRUCTION,rimInner=H.radiusM-rimInsetM,halfCore=H.thicknessM/2-skinM;
  const geometries=[];
  const material=new MeshStandardMaterial({color:0x9fa9aa,metalness:.28,roughness:.58});
  for(const side of [-1,1]){
    const geometry=new CylinderGeometry(H.radiusM,H.radiusM,skinM,64,1,false);geometry.rotateX(Math.PI/2);geometry.translate(0,0,side*(H.thicknessM-skinM)/2);geometries.push(geometry);
    const leaf=new Mesh(geometry,material);leaf.name=`pilot-hatch-skin:${side}`;leaf.position.x=-H.hingeXM;group.add(leaf);
  }
  const profile=[[rimInner,-halfCore],[H.radiusM,-halfCore],[H.radiusM,halfCore],[rimInner,halfCore],[rimInner,-halfCore]].map(p=>new Vector2(...p));
  const frameGeometry=new LatheGeometry(profile,64);frameGeometry.rotateX(Math.PI/2);geometries.push(frameGeometry);
  const frame=new Mesh(frameGeometry,material);frame.name='pilot-hatch-hollow-perimeter-frame';frame.position.x=-H.hingeXM;group.add(frame);
  group.userData.construction={skinM,rimInnerM:rimInner,outerRadiusM:H.radiusM,envelopeThicknessM:H.thicknessM,loadQualified:false};
  const update=()=>{group.quaternion.copy(model.rotation);group.updateMatrix();};update();
  let disposed=false;
  return {group,update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();geometries.forEach(g=>g.dispose());material.dispose();}};
}
