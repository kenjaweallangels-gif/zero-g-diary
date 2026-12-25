import * as T from 'three';
import {BODY_DATA} from '../core/Ephemeris.js';

/** Thin particle sheet in Saturn's equator, using the existing credited radial map.
 * Geometry/occultation and oblate-body shadow rays are explicit. Scattering/penumbra
 * are bounded display approximations, not a spectral or particle-dynamics solver. */
export function createSaturnRings(ctx,planet,{loadTexture=true}={}){
 const body=BODY_DATA.saturn,inner=body.rings.inner/body.radius,outer=body.rings.outer/body.radius,
  geometry=new T.RingGeometry(inner,outer,512,1),p=geometry.attributes.position,uv=geometry.attributes.uv;
 geometry.rotateX(-Math.PI/2);
 for(let i=0;i<p.count;i++)uv.setXY(i,(Math.hypot(p.getX(i),p.getZ(i))-inner)/(outer-inner),.5);
 const U={uRingProfile:{value:null},uRingReady:{value:0},uRingSunRay:{value:new T.Vector3(1,1,0).normalize()},uRingObserver:{value:new T.Vector3()},uRingSunMu:{value:.5},uRingSunAngle:{value:.0005},uRingRadii:{value:new T.Vector2(inner,outer)}};
 const material=new T.MeshBasicMaterial({color:0xffffff,transparent:true,side:T.DoubleSide,depthWrite:false});
 material.onBeforeCompile=s=>{
  Object.assign(s.uniforms,U);
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRingPoint;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRingPoint=position;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vRingPoint;uniform vec3 uRingSunRay,uRingObserver;uniform float uRingSunMu,uRingSunAngle;`)
   .replace('#include <map_fragment>',`#include <map_fragment>
    // Far-proxy depth quantization cannot reliably separate a globe and its rear ring.
    // Test the actual oblate-body ray in inverse-scaled unit-sphere coordinates instead.
    vec3 toObserver=normalize(uRingObserver-vRingPoint);
    float closest=-dot(vRingPoint,toObserver);
    if(closest>0.&&length(vRingPoint+closest*toObserver)<1.)discard;
    float along=dot(vRingPoint,uRingSunRay),clearance=length(vRingPoint+max(0.,-along)*uRingSunRay);
    float penumbra=max(.0001,length(vRingPoint)*uRingSunAngle);
    float sunlight=along<0.?smoothstep(1.-penumbra,1.+penumbra,clearance):1.;
    float scatter=.25+.75*sqrt(clamp(uRingSunMu,0.,1.));
    diffuseColor.rgb*=scatter*mix(.025,1.,sunlight);`);
 };
 material.customProgramCacheKey=()=> 'saturn-equatorial-particle-sheet-v1';
 const mesh=new T.Mesh(geometry,material);mesh.name='Saturn equatorial rings';mesh.visible=!loadTexture;planet.add(mesh);
 const oldCompile=planet.material.onBeforeCompile,oldKey=planet.material.customProgramCacheKey;
 planet.material.onBeforeCompile=s=>{
  oldCompile.call(planet.material,s);Object.assign(s.uniforms,U);
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRingBodyPoint;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRingBodyPoint=position;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vRingBodyPoint;uniform sampler2D uRingProfile;uniform float uRingReady,uRingSunMu;
   uniform vec3 uRingSunRay;uniform vec2 uRingRadii;`)
   .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
    if(uRingReady>.5&&abs(uRingSunRay.y)>.000001){
     float t=-vRingBodyPoint.y/uRingSunRay.y;
     if(t>0.){
      vec3 hit=vRingBodyPoint+t*uRingSunRay;float r=length(hit.xz),u=(r-uRingRadii.x)/(uRingRadii.y-uRingRadii.x);
      if(u>0.&&u<1.){float opacity=texture2D(uRingProfile,vec2(u,.5)).a;
       float transmission=pow(max(.0001,1.-opacity),1./max(.03,uRingSunMu));
       reflectedLight.directDiffuse*=transmission;reflectedLight.directSpecular*=transmission;
      }
     }
    }`);
 };
 planet.material.customProgramCacheKey=()=> 'saturn-oblate-globe-ring-shadow-v1';planet.material.needsUpdate=true;
 const sun=new T.Vector3(),view=new T.Vector3(),inverse=new T.Quaternion();let disposed=false;
 const result={mesh,material,geometry,uniforms:U,openingDegrees:0,
  update(ephemeris,universe,camera){
   sun.copy(ephemeris.bodies.sun.geo).sub(ephemeris.bodies.saturn.geo);const distance=sun.length();
   universe.eciDirToRender(sun,sun);inverse.copy(planet.quaternion).invert();sun.applyQuaternion(inverse).normalize();
   U.uRingSunMu.value=Math.abs(sun.y);U.uRingSunAngle.value=Math.asin(Math.min(.1,BODY_DATA.sun.radius/Math.max(distance,1)));
   U.uRingSunRay.value.copy(sun).setY(sun.y*body.radius/body.polarRadius).normalize();
   view.copy(camera.position).sub(planet.position).applyQuaternion(inverse);U.uRingObserver.value.copy(view).divide(planet.scale);
   view.normalize();result.openingDegrees=Math.asin(Math.min(1,Math.abs(view.y)))*180/Math.PI;
  },
  dispose(){disposed=true;mesh.removeFromParent();geometry.dispose();material.map?.dispose();material.dispose();planet.material.onBeforeCompile=oldCompile;planet.material.customProgramCacheKey=oldKey;planet.material.needsUpdate=true;}
 };
 if(loadTexture)new T.TextureLoader().load(ctx.assetUrl('textures/planets/saturn_ring_2048x64.png'),texture=>{
  if(disposed){texture.dispose();return;}texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.ClampToEdgeWrapping;texture.wrapT=T.ClampToEdgeWrapping;
  material.map=texture;material.needsUpdate=true;U.uRingProfile.value=texture;U.uRingReady.value=1;mesh.visible=true;
 },undefined,error=>console.warn('Saturn ring texture',error));
 return result;
}

export const TELESCOPE_MIN_FOV=.003;
/** Fit the actual apparent planet/ring diameter; zoom never changes a body's physical size. */
export function planetFramingFov(body,distanceKm){
 const radius=body.rings?.outer||body.radius,diameter=2*Math.asin(Math.min(1,radius/Math.max(radius,distanceKm)))*180/Math.PI;
 return Math.min(2,Math.max(TELESCOPE_MIN_FOV,diameter/.45));
}
