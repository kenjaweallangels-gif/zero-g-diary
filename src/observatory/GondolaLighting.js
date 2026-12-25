import { Matrix4, Quaternion, Vector3 } from 'three';
import { MaterialEnvironmentFrame } from '../core/MaterialEnvironmentFrame.js';
import { windowUniforms } from '../station/interior/Materials.js';
import { GONDOLA_LAYOUT as L } from '../station/ObservatoryGondolaLayout.js';
import { OBSERVATION_WINDOW_GLSL, PRESSURE_PANEL_GRID } from './SphericalPressureShell.js';

/** Same panel indices as the actual returned pressure shell. The inner-sphere exit is a
 * bounded approximation to faceted glazing near the coamings; opaque panels transmit no Sun. */
export const CABIN_SUN_GLSL=/* glsl */`
uniform mat4 uCabinWorldToLocal;
uniform vec3 uCabinSunLocal;
float interiorSun() {
  vec3 p=(uCabinWorldToLocal*vec4(vIntW,1.0)).xyz;
  // Shared frame finishes can have small external fasteners beyond the pressure skin.
  if(dot(p,p)>${((L.sphereRadius+.03)**2).toFixed(6)})return 1.0;
  float radius=${(L.sphereRadius-L.shellThickness).toFixed(6)};
  float b=dot(p,uCabinSunLocal),discriminant=b*b+radius*radius-dot(p,p);
  if(discriminant<=0.0)return 0.0;
  vec3 hit=p+(-b+sqrt(discriminant))*uCabinSunLocal;
  if(hit.z<${L.tubeJoinZ.toFixed(6)}||hit.y<${(-4.705).toFixed(6)})return 0.0;
  float theta=acos(clamp(hit.y/radius,-1.0,1.0));
  float phi=atan(hit.z,hit.x);if(phi<0.0)phi+=6.28318530718;
  int j=int(floor(theta/${Math.acos(-4.705/L.sphereRadius).toFixed(12)}*${PRESSURE_PANEL_GRID.latitude.toFixed(1)}));
  int k=int(floor(phi/6.28318530718*${PRESSURE_PANEL_GRID.azimuth.toFixed(1)}));
  return (${OBSERVATION_WINDOW_GLSL})?.84:0.0;
}
`;

export class GondolaLighting {
  constructor(ctx,cabin,interiorMaterials) {
    this.ctx=ctx;this.cabin=cabin;this._inverse=new Quaternion();
    this.uniforms={uCabinWorldToLocal:{value:new Matrix4()},uCabinSunLocal:{value:new Vector3()}};
    this.environmentFrame=new MaterialEnvironmentFrame(cabin.group,null,'observatory-gondola');
    const set={U:{...windowUniforms(ctx.orbit.local.sunDir),...interiorMaterials.lightOcclusion},environmentFrame:this.environmentFrame};
    const seen=new Set();cabin.group.traverse(object=>{
      const materials=object.material?(Array.isArray(object.material)?object.material:[object.material]):[];
      for(const material of materials){
        if(!material.isMeshStandardMaterial||!material.userData.cabinReflection||seen.has(material))continue;seen.add(material);
        interiorMaterials.bindAssemblyMaterial(material,set);
        const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
        material.onBeforeCompile=(shader,renderer)=>{
          previous.call(material,shader,renderer);Object.assign(shader.uniforms,this.uniforms);
          shader.fragmentShader=shader.fragmentShader.replace(/float interiorSun\(\) \{[\s\S]*?\n\}/,CABIN_SUN_GLSL);
        };
        material.customProgramCacheKey=()=>key+'|gondola-panel-sun-v1';material.envMapIntensity=.12;material.needsUpdate=true;
      }
    });
    // The primary mirror's rear-cell covers are siblings of the pressure cabin,
    // with an explicit cabin PMREM but their retained legacy direct-light model.
    // Bind only the reflected surroundings; do not drag them with the chair/receiver.
    ctx.observatory?.external?.moving?.traverse(object=>{
      for(const material of [].concat(object.material||[]))if(material.isMeshStandardMaterial&&material.envMap===interiorMaterials.env){
        this.environmentFrame.bind(material);material.needsUpdate=true;
      }
    });this.update();
  }
  update() {
    const ctx=this.ctx,g=ctx.observatory.gondola;
    this.environmentFrame.update();
    ctx.stationRoot.updateWorldMatrix(true,false);
    this.uniforms.uCabinWorldToLocal.value.copy(ctx.stationRoot.matrixWorld).multiply(g.matrix).invert();
    this.uniforms.uCabinSunLocal.value.copy(ctx.orbit.local.sunDir).applyQuaternion(this._inverse.copy(g.quaternion).invert()).normalize();
  }
}
