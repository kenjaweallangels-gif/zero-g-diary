import * as THREE from 'three';
import { OBSERVATORY_LAYOUT as O } from '../ObservatoryLayout.js';
import { LAYOUT as L } from './Layout.js';
import { latheAt, tubeAB, torusAt, Colliders } from './Builder.js';
import {AFT_TRANSFER as A} from '../AftTransferLayout.js';
import {aftTransferPanels,aftTransferColliders} from '../interior/AftTransferInterior.js';
const V=(x,y,z)=>new THREE.Vector3(x,y,z),axis=V(1,0,0);

/** A real axial pressure passage continues through the hollow truss beyond the habitat hub. */
export function buildObservatoryModule(ctx,station,b,rails){
  const mid=(O.startX+O.endX)/2,half=(O.startX-O.endX)/2;
  const colliders=[];
  for(const [start,end]of [[O.startX,A.x1],[A.x0,O.endX]]){
    const m=(start+end)/2,h=(start-end)/2;
    b.add('hullWhiteAged',latheAt(V(m,0,0),axis,[[O.outerRadius,-h],[O.outerRadius,h],[O.linerOuterRadius,h],[O.linerOuterRadius,-h],[O.outerRadius,-h]],72));
    for(let k=0;k<64;k++){const a=k*Math.PI/32;colliders.push(Colliders.capsule(V(start,1.045*Math.cos(a),1.045*Math.sin(a)),V(end,1.045*Math.cos(a),1.045*Math.sin(a)),.04,'observatory axial pressure tunnel'));}
  }
  for(const g of aftTransferPanels().values()){g.deleteAttribute('color');b.add('hullWhiteAged',g);}
  colliders.push(...aftTransferColliders());
  // Closed load bands and longerons meet the node skin; the axial bores stay clear.
  for(const x of [A.x0,A.x1]){
    const ps=[V(x,-1.8,-2.74),V(x,1.8,-2.74),V(x,1.8,2.74),V(x,-1.8,2.74)];
    for(let k=0;k<4;k++)b.add('metalBare',tubeAB(ps[k],ps[(k+1)%4],.065,10));
  }
  for(const sy of [-1,1])for(const sz of [-1,1])b.add('metalBare',tubeAB(V(A.x0,sy*1.8,sz*2.74),V(A.x1,sy*1.8,sz*2.74),.065,10));
  for(let x=O.startX-2.5;x>O.endX;x-=5.5){
    if(x>A.x0-.12&&x<A.x1+.12)continue;
    b.add('metalBare',torusAt(V(x,0,0),axis,1.10,.04,8,64),false);
    if(x>=L.spineStart)for(const sy of [-1,1])for(const sz of [-1,1])b.add('metalBare',tubeAB(V(x,sy*.78,sz*.78),V(x,sy*2.25,sz*2.25),.055,10));
  }
  // Four closed longitudinal struts transfer the terminal cradle load into the last truss bay.
  const flangeX=O.endX+.6;
  // Stationary race carries the existing azimuth-following flange (outer radius 1.32 m).
  // This authored bearing is a load-path model, not a certified magnetic/structural design.
  b.add('metalBare',latheAt(V(flangeX,0,0),axis,[[1.36,-.16],[1.52,-.16],[1.52,.16],[1.36,.16],[1.36,-.16]],64));
  for(let k=0;k<24;k++){const a=k*Math.PI/12;
    b.add('metalMachined',new THREE.SphereGeometry(.022,8,6).translate(flangeX,1.34*Math.cos(a),1.34*Math.sin(a)),false);
    const next=a+Math.PI/12;
    colliders.push(Colliders.capsule(V(flangeX,1.44*Math.cos(a),1.44*Math.sin(a)),V(flangeX,1.44*Math.cos(next),1.44*Math.sin(next)),.17,'observatory stationary bearing race'));
  }
  for(const sy of [-1,1])for(const sz of [-1,1]){
    const a=V(L.spineStart,sy*2.25,sz*2.25),z=V(flangeX,sy*.99,sz*.99),d=z.clone().sub(a).normalize();
    b.add('metalBare',tubeAB(a,z,.12,12));
    for(const [p,sign] of [[a,1],[z,-1]])b.add('metalDark',tubeAB(p,p.clone().addScaledVector(d,sign*.32),.165,12));
    colliders.push(Colliders.capsule(a,z,.165,'observatory cradle load strut'));
    // Captured external harness, with clamps connected to the load tube every 1.4 m.
    if(sy>0){const n=V(0,sy,sz).normalize(),offset=n.clone().multiplyScalar(.18);
      const start=a.clone().add(offset),end=z.clone().addScaledVector(n,.12);
      const curve=new THREE.CatmullRomCurve3([V(L.spineStart+1.5,.3,sz*2.45),V(L.spineStart+1.1,1.2,sz*2.45),start,end]);
      b.add('cable',new THREE.TubeGeometry(curve,48,.035,8,false),false);
      for(let t=.08;t<.99;t+=.11){const p=curve.getPoint(t),nearest=a.clone().addScaledVector(d,THREE.MathUtils.clamp(p.clone().sub(a).dot(d),0,a.distanceTo(z)));
        b.add('metalDark',tubeAB(nearest,p,.035,8),false);
      }
    }
  }
  // Service handholds are welded to the pressure-shell bands, outside the clear IVA bore.
  for(const [start,end]of [[O.startX,A.x1],[A.x0,O.endX]])rails.addLine(V(start-.2,0,-O.outerRadius),V(end+.2,0,-O.outerRadius),V(0,0,-1),.9,.3);
  for(const c of colliders)if(!c.name.startsWith('aft transfer'))c.gondolaAssembly=true;
  return {colliders,center:V(mid,0,0),axis,innerRadius:O.innerRadius,zone:O.zone};
}
