import * as T from 'three';

// Authored future hardware, metres; not a copy or qualification of a flight switch.
// The concave finger face follows the NASA HIDH control class. Internal contacts,
// spring forces and button travel remain outside this static installation model.
export const GALLEY_COMMAND=Object.freeze({bodyRadius:.030,portRadius:.0305,capRadius:.025,
 stemRadius:.006,guideRadius:.00625,frontGauge:.0015,capCentreZ:.0085});

const lathe=(B,g,p,profile,material,name)=>{
 const geometry=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),64);
 geometry.normalizeNormals();
 const mesh=B.mesh(g,geometry,material,name);mesh.position.set(...p);mesh.rotation.x=Math.PI/2;return mesh;
};

export function galleyCommandCapGeometry(){
 const face=r=>.0048+.0012*(1-Math.cos(Math.PI*r/.0235))/2;
 const radii=[0,.003,.006,.0095,.013,.0165,.02,.0235];
 // A closed thin cap includes its central actuator stem and an open underside cavity.
 const profile=[[0,-.0205],[.006,-.0205],[.006,face(.006)-.0015]];
 for(const r of radii)if(r>.006)profile.push([r,face(r)-.0015]);
 profile.push([.0235,-.006],[.025,-.006],[.025,.0045]);
 for(let i=1;i<=5;i++){const a=i*Math.PI/10;profile.push([.0235+.0015*Math.cos(a),.0045+.0015*Math.sin(a)]);}
 for(let i=radii.length-2;i>=0;i--){const r=radii[i];profile.push([r,face(r)]);}
 const geometry=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),64);
 geometry.normalizeNormals();
 geometry.userData.commandCap={profile,frontGauge:.0015,stemRadius:.006,dishDepth:.0012,edgeRadius:.0015};return geometry;
}

/** Surface datum p is the real mounting panel front, not the cap centre. */
export function buildSealedGalleyCommand(B,g,p,name){
 const M=B.mats;
 const body=lathe(B,g,p,[[.00625,-.020],[.030,-.020],[.030,.002],[.026,.002],[.026,-.017],[.00625,-.017],[.00625,-.020]],M.dark,'Hollow command body with bored rear support');
 const guide=lathe(B,g,p,[[.00625,-.017],[.009,-.017],[.009,.002],[.00625,.002],[.00625,-.017]],M.steel,'Command stem guide seated on actual rear support');
 const seal=lathe(B,g,p,[[.0313,0],[.0342,0],[.035,.0008],[.035,.0012],[.0342,.002],[.0313,.002],[.0305,.0012],[.0305,.0008],[.0313,0]],M.rubber,'Rounded command gasket seated on actual mounting panel');
 const bezel=lathe(B,g,p,[[.027,.002],[.032,.002],[.033,.003],[.033,.006],[.032,.007],[.027,.007],[.027,.002]],M.metal,'Chamfered command bezel clear of moving cap');
 const head=B.mesh(g,galleyCommandCapGeometry(),M.button,name);head.position.set(p[0],p[1],p[2]+GALLEY_COMMAND.capCentreZ);head.rotation.x=Math.PI/2;head.userData.noBatch=true;
 return{head,body,guide,seal,bezel,datum:[...p],portRadius:GALLEY_COMMAND.portRadius};
}
