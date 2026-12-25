import * as T from 'three';

export const MAX_SOLAR_BOXES=48;
export const SOLAR_BOX_GLSL=/* glsl */`
uniform mat4 uSolarWorldToStation;
uniform int uSolarBoxCount;
uniform vec4 uSolarBoxC[${MAX_SOLAR_BOXES}];
uniform vec4 uSolarBoxX[${MAX_SOLAR_BOXES}];
uniform vec4 uSolarBoxY[${MAX_SOLAR_BOXES}];
uniform vec4 uSolarBoxZ[${MAX_SOLAR_BOXES}];
bool solarSlab(float p,float d,float h,inout float lo,inout float hi){
  if(abs(d)<1e-8)return abs(p)<=h;
  float a=(-h-p)/d,b=(h-p)/d;
  lo=max(lo,min(a,b));hi=min(hi,max(a,b));return hi>lo;
}
bool interiorSolarBoxesOcclude(vec3 worldPoint,vec3 worldDirection,float maxDistance){
  vec3 origin=(uSolarWorldToStation*vec4(worldPoint,1.0)).xyz;
  vec3 direction=mat3(uSolarWorldToStation)*worldDirection;
  for(int i=0;i<${MAX_SOLAR_BOXES};i++){
    if(i>=uSolarBoxCount)break;
    vec3 p=origin-uSolarBoxC[i].xyz;
    vec3 x=uSolarBoxX[i].xyz,y=uSolarBoxY[i].xyz,z=uSolarBoxZ[i].xyz;
    float lo=0.0005,hi=maxDistance-0.0005;
    if(solarSlab(dot(p,x),dot(direction,x),uSolarBoxX[i].w,lo,hi)
      &&solarSlab(dot(p,y),dot(direction,y),uSolarBoxY[i].w,lo,hi)
      &&solarSlab(dot(p,z),dot(direction,z),uSolarBoxZ[i].w,lo,hi))return true;
  }
  return false;
}
`;

/** Explicit static opaque boxes in station metres. No equipment selection or
 * silent overflow; other rooms retain their original sunlight shader. */
export class InteriorSolarOcclusion {
  constructor(solids){
    if(solids.length>MAX_SOLAR_BOXES)throw new RangeError('Solar box capacity exceeded');
    const arrays=()=>({value:Array.from({length:MAX_SOLAR_BOXES},()=>new T.Vector4())});
    const U=this.uniforms={uSolarWorldToStation:{value:new T.Matrix4()},uSolarBoxCount:{value:solids.length},
      uSolarBoxC:arrays(),uSolarBoxX:arrays(),uSolarBoxY:arrays(),uSolarBoxZ:arrays()};
    const axis=new T.Vector3();
    for(let i=0;i<solids.length;i++){
      const c=solids[i];
      if(c.type!=='box'||!c.center||!c.halfSize||!c.quaternion)throw new TypeError('Static solar occluder must be an oriented box');
      U.uSolarBoxC.value[i].set(c.center.x,c.center.y,c.center.z,0);
      for(let j=0;j<3;j++){
        axis.set(j===0?1:0,j===1?1:0,j===2?1:0).applyQuaternion(c.quaternion);
        [U.uSolarBoxX,U.uSolarBoxY,U.uSolarBoxZ][j].value[i].set(axis.x,axis.y,axis.z,c.halfSize.getComponent(j));
      }
    }
  }
  bind(set){
    Object.assign(set.U,this.uniforms);
    for(const material of Object.values(set)){
      if(!material?.isMeshStandardMaterial||material.userData.solarBoxes)continue;
      const compile=material.onBeforeCompile,key=material.customProgramCacheKey,U=this.uniforms;
      material.onBeforeCompile=function(shader,renderer){
        compile.call(this,shader,renderer);Object.assign(shader.uniforms,U);
        shader.fragmentShader='#define INTERIOR_SOLAR_BOXES\n'+SOLAR_BOX_GLSL+shader.fragmentShader;
      };
      material.customProgramCacheKey=function(){return key.call(this)+'|staticSolarBoxes'+MAX_SOLAR_BOXES;};
      material.userData.solarBoxes=true;material.needsUpdate=true;
    }
  }
  update(stationWorld){this.uniforms.uSolarWorldToStation.value.copy(stationWorld).invert();}
}
