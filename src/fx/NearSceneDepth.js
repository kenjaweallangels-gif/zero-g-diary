import * as THREE from 'three';

/** Analytic solid Earth depth in the metre scene. Celestial colour remains in
 * the km scene; clearing its depth must not make foreground geometry X-ray it.
 * One depth-only draw per slice, no ray-marched atmosphere or terrain claim. */
export class NearSceneDepth {
  constructor() {
    this.uniforms = { centerViewKm:{value:new THREE.Vector3()}, radiusKm:{value:6371}, powerKm2:{value:0}, tanHalf:{value:1}, aspect:{value:1}, clipNear:{value:0.015}, clipFar:{value:6000} };
    this.material = new THREE.ShaderMaterial({uniforms:this.uniforms, colorWrite:false, depthWrite:true, depthTest:true, depthFunc:THREE.AlwaysDepth,
      vertexShader:`varying vec2 ndc; void main(){ndc=position.xy;gl_Position=vec4(position.xy,0.0,1.0);}`,
      fragmentShader:`precision highp float;
        varying vec2 ndc;
        uniform vec3 centerViewKm;
        uniform float radiusKm,powerKm2,tanHalf,aspect,clipNear,clipFar;
        void main(){
          vec3 ray=normalize(vec3(ndc.x*tanHalf*aspect,ndc.y*tanHalf,-1.0));
          float depthM=0.0;
          if(powerKm2>=0.0){
            float b=dot(centerViewKm,ray);
            if(b<=0.0)discard;
            float perpendicular=length(cross(centerViewKm,ray));
            float discriminant=(radiusKm-perpendicular)*(radiusKm+perpendicular);
            if(discriminant<0.0)discard;
            // Rationalized entry avoids b-sqrt cancellation near the surface.
            float entryKm=powerKm2/(b+sqrt(max(0.0,discriminant)));
            depthM=-ray.z*entryKm*1000.0;
          }
          if(depthM>clipFar)discard;
          gl_FragDepth=depthM<=clipNear?0.0:(clipFar/(clipFar-clipNear))*(1.0-clipNear/depthM);
          gl_FragColor=vec4(0.0);
        }`});
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    this.mesh = new THREE.Mesh(this.geometry,this.material);this.mesh.frustumCulled=false;
    this.scene=new THREE.Scene();this.scene.add(this.mesh);this.camera=new THREE.Camera();
    this.inverseView=new THREE.Quaternion();
  }
  render(renderer,camera,sphere){
    if(!sphere)return;
    const u=this.uniforms;
    camera.getWorldQuaternion(this.inverseView).invert();
    u.centerViewKm.value.copy(sphere.centerKm).applyQuaternion(this.inverseView);
    u.radiusKm.value=sphere.radiusKm;u.powerKm2.value=sphere.powerKm2;
    u.tanHalf.value=Math.tan(THREE.MathUtils.degToRad(camera.fov)*.5)/camera.zoom;
    u.aspect.value=camera.aspect;u.clipNear.value=camera.near;u.clipFar.value=camera.far;
    renderer.render(this.scene,this.camera);
  }
  dispose(){this.geometry.dispose();this.material.dispose();}
}

/** Fitted distant station slice, then ordinary close body slice. A fresh solid
 * Earth mask in BOTH slices preserves partial horizon occultation and near-body
 * depth, without changing geometry scale or sacrificing the helmet near plane.
 * Distant coverage is bounded to the declared station/traffic envelope. */
export function renderNearSliced(renderer,scene,camera,split,mask,sphere,renderOnce){
  const near=camera.near,far=camera.far,bg=scene.background,auto=renderer.autoClear;
  try{
    renderer.autoClear=false;scene.background=null;
    if(split){
      camera.near=split.near;camera.far=split.far;camera.updateProjectionMatrix();
      renderer.clearDepth();mask.render(renderer,camera,sphere);renderOnce();
      camera.near=near;camera.far=far;camera.updateProjectionMatrix();
    }
    renderer.clearDepth();mask.render(renderer,camera,sphere);renderOnce();
  }finally{
    scene.background=bg;renderer.autoClear=auto;
    if(camera.near!==near||camera.far!==far){camera.near=near;camera.far=far;camera.updateProjectionMatrix();}
  }
}
