import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Bounded geometric PSF approximation, in angular units; not a wave-optics or spectral renderer. */
const shader={
  uniforms:{tDiffuse:{value:null},uResolution:{value:new THREE.Vector2(640,360)},uRadius:{value:0},uTransmission:{value:1},uTint:{value:new THREE.Vector3(1,1,1)},uBlocked:{value:0}},
  vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`uniform sampler2D tDiffuse;uniform vec2 uResolution;uniform float uRadius,uTransmission,uBlocked;uniform vec3 uTint;varying vec2 vUv;
  void main(){if(uBlocked>.5){gl_FragColor=vec4(.0001,.0002,.0002,1.);return;}
    vec2 stepUv=vec2(uRadius)/max(uResolution,vec2(1.));vec3 colour=texture2D(tDiffuse,vUv).rgb*.2;
    for(int i=0;i<8;i++){float a=float(i)*.7853981634;vec2 d=vec2(cos(a),sin(a))*stepUv;colour+=texture2D(tDiffuse,clamp(vUv+d,vec2(.001),vec2(.999))).rgb*.1;}
    gl_FragColor=vec4(max(colour,vec3(0.))*uTint*uTransmission,1.);
  }`
};

export class OpticalResponse {
  constructor() {
    this.pass=new ShaderPass(shader);this.pass.enabled=false;
    this.material=this.pass.material.clone();this.material.uniforms=THREE.UniformsUtils.clone(this.pass.uniforms);this.material.depthTest=false;this.material.depthWrite=false;this._uniforms=[this.pass.uniforms,this.material.uniforms];
    this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material));
    this.displayBuffer=new THREE.WebGLRenderTarget(640,360,{type:THREE.HalfFloatType,depthBuffer:false});
    this.output=new OutputPass();
  }
  update(optics,fov,width,height) {
    const radius=THREE.MathUtils.clamp(optics.blurArcsec/Math.max(.001,fov*3600)*height,0,45);
    for(const uniforms of this._uniforms) {
      uniforms.uResolution.value.set(width,height);uniforms.uRadius.value=radius;
      uniforms.uTransmission.value=THREE.MathUtils.clamp(optics.displayGain,0,40);
      uniforms.uTint.value.fromArray(optics.tint);uniforms.uBlocked.value=optics.blocked?1:0;
    }
  }
  apply(renderer,texture,target,display=false) {
    this.material.uniforms.tDiffuse.value=texture;
    if(display&&(this.displayBuffer.width!==target.width||this.displayBuffer.height!==target.height))this.displayBuffer.setSize(target.width,target.height);
    renderer.setRenderTarget(display?this.displayBuffer:target);renderer.clear();renderer.render(this.scene,this.camera);
    // Live screens remain scene-linear; PNG/WebM use the same single ACES/exposure/sRGB output as the eye.
    if(display)this.output.render(renderer,target,this.displayBuffer);
  }
}
