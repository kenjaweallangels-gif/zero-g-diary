import * as THREE from 'three';

export const MAX_LIGHT_BOXES = 8;
export function lightOcclusionUniforms() {
  return { uIntBoxCount: { value: 0 }, uIntOcclusion: { value: 1 }, uIntLampDirection: { value: new THREE.Vector4(0,0,0,0) },
    uIntCylinderC:{value:new THREE.Vector4()},uIntCylinderX:{value:new THREE.Vector4()},uIntCylinderY:{value:new THREE.Vector4()},uIntCylinderZ:{value:new THREE.Vector4()},
    uIntRoomC:{value:new THREE.Vector4(0,0,0,0)},uIntRoomX:{value:new THREE.Vector4()},uIntRoomY:{value:new THREE.Vector4()},uIntRoomZ:{value:new THREE.Vector4()},uIntRoomFront:{value:new THREE.Vector4()},uIntRoomSkin:{value:0},uIntRoomCorner:{value:new THREE.Vector2()},
    uIntBoxC: { value: Array.from({length:MAX_LIGHT_BOXES},()=>new THREE.Vector4()) },
    uIntBoxX: { value: Array.from({length:MAX_LIGHT_BOXES},()=>new THREE.Vector4()) },
    uIntBoxY: { value: Array.from({length:MAX_LIGHT_BOXES},()=>new THREE.Vector4()) },
    uIntBoxZ: { value: Array.from({length:MAX_LIGHT_BOXES},()=>new THREE.Vector4()) } };
}

export const LIGHT_OCCLUSION_GLSL = /* glsl */`
uniform int uIntBoxCount;
uniform float uIntOcclusion;
uniform vec4 uIntLampDirection;
uniform vec4 uIntRoomC;
uniform vec4 uIntRoomX;
uniform vec4 uIntRoomY;
uniform vec4 uIntRoomZ;
uniform vec4 uIntRoomFront;
uniform float uIntRoomSkin;
uniform vec2 uIntRoomCorner;
uniform vec4 uIntBoxC[${MAX_LIGHT_BOXES}];
uniform vec4 uIntBoxX[${MAX_LIGHT_BOXES}];
uniform vec4 uIntBoxY[${MAX_LIGHT_BOXES}];
uniform vec4 uIntBoxZ[${MAX_LIGHT_BOXES}];
#ifdef INTERIOR_CYLINDER_SHADOW
uniform vec4 uIntCylinderC;
uniform vec4 uIntCylinderX;
uniform vec4 uIntCylinderY;
uniform vec4 uIntCylinderZ;
#endif
bool interiorSlab(float p, float d, float h, inout float lo, inout float hi) {
  if (abs(d)<1e-8) return abs(p)<=h;
  float a=(-h-p)/d, b=(h-p)/d;
  lo=max(lo,min(a,b)); hi=min(hi,max(a,b)); return hi>lo;
}
#ifdef INTERIOR_CYLINDER_SHADOW
bool interiorCylinder(vec3 p,vec3 d,vec3 h,inout float lo,inout float hi){
  if(!interiorSlab(p.z,d.z,h.z,lo,hi))return false;
  float a=dot(d.xy,d.xy),b=dot(p.xy,d.xy),c=dot(p.xy,p.xy)-h.x*h.x;
  if(a<1e-16)return c<=0.0&&hi>lo;
  float discriminant=b*b-a*c;
  if(discriminant<=0.0)return false;
  float root=sqrt(discriminant);
  lo=max(lo,(-b-root)/a);hi=min(hi,(-b+root)/a);return hi>lo;
}
#endif
bool interiorRoomAperture(vec2 p){
  vec2 inset=uIntRoomFront.zw-abs(p);
  if(any(lessThan(inset,vec2(0.0))))return false;
  float radius=uIntRoomCorner.x;
  if(radius<=0.0||max(inset.x,inset.y)>=radius)return true;
  // Match the authored quadratic corner and its actual straight tessellation segments.
  float n=uIntRoomCorner.y,x=inset.x/radius,k=min(floor(sqrt(x)*n),n-1.0),a=k/n,b=(k+1.0)/n;
  float edge=mix((1.0-a)*(1.0-a),(1.0-b)*(1.0-b),(x-a*a)/(b*b-a*a));
  return inset.y/radius>=edge;
}
float interiorPointVisibility(vec3 lampView) {
  bool noEquipment=uIntBoxCount==0;
  #ifdef INTERIOR_SOLAR_BOXES
  noEquipment=noEquipment&&uSolarBoxCount==0;
  #endif
  #ifdef INTERIOR_CYLINDER_SHADOW
  noEquipment=noEquipment&&uIntCylinderC.w<0.5;
  #endif
  if(uIntLampDirection.w<0.5&&(uIntOcclusion<0.5||(noEquipment&&uIntRoomC.w<0.5)))return 1.0;
  // Light uniforms use view coordinates; built-in matrices track the final render camera, not the
  // earlier StationInterior.update camera pose. Boxes and vIntW remain in the render world frame.
  vec3 lampWorld=cameraPosition+vec3(dot(viewMatrix[0].xyz,lampView),dot(viewMatrix[1].xyz,lampView),dot(viewMatrix[2].xyz,lampView));
  vec3 origin=vIntW, delta=lampWorld-origin;
  float distanceToLamp=length(delta);
  if (distanceToLamp<0.004) return 1.0;
  // A flat reading panel emits into its forward hemisphere, with a cosine distribution.
  // This is independent of the shadow A/B switch; other compartments keep their point model.
  float emission=uIntLampDirection.w>0.5?max(dot(-delta/distanceToLamp,uIntLampDirection.xyz),0.0):1.0;
  if(emission<=0.0)return 0.0;
  if(uIntOcclusion<0.5)return emission;
  #ifdef INTERIOR_SOLAR_BOXES
  if(interiorSolarBoxesOcclude(vIntW,delta/distanceToLamp,distanceToLamp))return 0.0;
  #endif
  if(uIntRoomC.w>0.5){
    vec3 rp=origin-uIntRoomC.xyz,rq=lampWorld-uIntRoomC.xyz;
    vec3 p=vec3(dot(rp,uIntRoomX.xyz),dot(rp,uIntRoomY.xyz),dot(rp,uIntRoomZ.xyz));
    vec3 q=vec3(dot(rq,uIntRoomX.xyz),dot(rq,uIntRoomY.xyz),dot(rq,uIntRoomZ.xyz));
    vec3 h=vec3(uIntRoomX.w,uIntRoomY.w,uIntRoomZ.w),d=p-q;
    float lo=0.0,hi=1.0,bias=0.002/distanceToLamp;
    // The source lies inside this convex opaque room. Exit is permitted only at its crew opening.
    if(interiorSlab(q.x,d.x,h.x,lo,hi)&&interiorSlab(q.y,d.y,h.y,lo,hi)&&interiorSlab(q.z,d.z,h.z,lo,hi)){
      if(hi<1.0-bias&&(d.z<=0.0||(h.z-q.z)/d.z>hi))return 0.0;
    }
    // Each front skin is a thick pierced slab, not an infinitely thin opening.
    // The whole ray interval through it must remain inside the convex rounded aperture.
    if(abs(d.z)>1e-8)for(int k=0;k<2;k++){
      float plane=k==0?uIntRoomFront.x:uIntRoomFront.y,a=(plane-q.z)/d.z,b=(plane+uIntRoomSkin-q.z)/d.z;
      float enter=max(min(a,b),bias),leave=min(max(a,b),1.0-bias);
      if(leave>enter&&!interiorRoomAperture((q+d*enter).xy))return 0.0;
      if(leave>enter&&!interiorRoomAperture((q+d*leave).xy))return 0.0;
    }
  }
  float bias=0.002/distanceToLamp;
  #ifdef INTERIOR_CYLINDER_SHADOW
  // One selected cartridge, outside the box loop. Unrelated boxes keep their
  // original branch-free slab path instead of paying a shape test eight times.
  if(uIntCylinderC.w>0.5){
    vec3 rel=origin-uIntCylinderC.xyz;
    vec3 p=vec3(dot(rel,uIntCylinderX.xyz),dot(rel,uIntCylinderY.xyz),dot(rel,uIntCylinderZ.xyz));
    vec3 h=vec3(uIntCylinderX.w,uIntCylinderY.w,uIntCylinderZ.w);
    bool inside=dot(p.xy,p.xy)<(h.x-0.002)*(h.x-0.002)&&abs(p.z)<h.z-0.002;
    if(!inside){
      vec3 d=vec3(dot(delta,uIntCylinderX.xyz),dot(delta,uIntCylinderY.xyz),dot(delta,uIntCylinderZ.xyz));
      float lo=bias,hi=1.0-bias;if(interiorCylinder(p,d,h,lo,hi))return 0.0;
    }
  }
  #endif
  if(uIntBoxCount==0)return emission;
  for (int j=0;j<${MAX_LIGHT_BOXES};j++) {
    if(j>=uIntBoxCount)break;
    vec3 rel=origin-uIntBoxC[j].xyz;
    vec3 p=vec3(dot(rel,uIntBoxX[j].xyz),dot(rel,uIntBoxY[j].xyz),dot(rel,uIntBoxZ[j].xyz));
    vec3 h=vec3(uIntBoxX[j].w,uIntBoxY[j].w,uIntBoxZ[j].w);
    // Ignore numerical surface penetration, not a ray travelling through the whole box.
    if(all(lessThan(abs(p),h-vec3(0.002))))continue;
    vec3 d=vec3(dot(delta,uIntBoxX[j].xyz),dot(delta,uIntBoxY[j].xyz),dot(delta,uIntBoxZ[j].xyz));
    float lo=bias,hi=1.0-bias;
    if(interiorSlab(p.x,d.x,h.x,lo,hi)&&interiorSlab(p.y,d.y,h.y,lo,hi)&&interiorSlab(p.z,d.z,h.z,lo,hi))return 0.0;
  }
  return emission;
}
`;

/** Bounded equipment shadows and optional rectangular room/portal, not general hull tracing or GI. Render-world coordinates
 * avoid a stale camera pose when Player updates after the station; ring/floating transforms stay explicit. */
export class InteriorLightOcclusion {
  constructor(U=lightOcclusionUniforms()) {
    this.uniforms=U;this.enabled=true;this.count=0;
    this._scores=new Float64Array(MAX_LIGHT_BOXES);this._solids=Array(MAX_LIGHT_BOXES).fill(null);
    this._zones=Array(MAX_LIGHT_BOXES).fill(null);this._frame=new THREE.Matrix4();
    this._c=new THREE.Vector3();this._axis=new THREE.Vector3();
    this._lamp=new THREE.Vector3();this._selectionFrame=new THREE.Matrix4();this._lightPoints=[];
    this._emission=new THREE.Vector3();this._hasEmission=false;
    this._activeZone=null;this._shell=null;this._shellInverse=new THREE.Quaternion();
    this._dynamicZone={frame:'station',solids:[]};
  }
  _offer(zone, I) {
    const frame=zone.frame==='ring'?I.ringMat:I.ctx.stationRoot.matrixWorld;
    for(const physical of zone.solids) {
      if(physical.lightProxy===false)continue;
      const c=physical.lightProxy||physical;
      if(c.type!=='box'||!c.halfSize||!c.quaternion)continue;
      if(this._shell&&zone===this._activeZone&&c.lightBoundary)continue;
      this._c.copy(c.center).applyMatrix4(frame);
      let score=Infinity,support=0,reachesBeam=!this._hasEmission;
      if(this._hasEmission)for(let j=0;j<3;j++){
        this._axis.set(j===0?1:0,j===1?1:0,j===2?1:0).applyQuaternion(c.quaternion).transformDirection(frame);
        support+=Math.abs(this._axis.dot(this._emission))*c.halfSize.getComponent(j);
      }
      // Selection must not swim when only the eye moves. Use source lights of the active compartment.
      for(const source of this._lightPoints){
        this._lamp.copy(source).applyMatrix4(this._selectionFrame);score=Math.min(score,this._c.distanceTo(this._lamp));
        if(this._hasEmission&&this._emission.dot(this._c)-this._emission.dot(this._lamp)+support>1e-7)reachesBeam=true;
      }
      // A box entirely behind every source plane cannot block any ray that these panels emit.
      if(!reachesBeam)continue;
      if(!this._lightPoints.length)score=this._c.distanceTo(this._lamp.setFromMatrixPosition(this._selectionFrame));
      score-=c.halfSize.length();
      if(score>10)continue;
      let k=this.count;
      if(k===MAX_LIGHT_BOXES){if(score>=this._scores[k-1])continue;k--;}
      else this.count++;
      while(k>0&&score<this._scores[k-1]){this._scores[k]=this._scores[k-1];this._solids[k]=this._solids[k-1];this._zones[k]=this._zones[k-1];k--;}
      this._scores[k]=score;this._solids[k]=c;this._zones[k]=zone;
    }
  }
  update(I, zone, camera) {
    this.count=0;
    this._activeZone=zone;this._shell=zone?.lampShell||null;
    if(this._shell){
      this._shellInverse.copy(this._shell.quaternion).invert();
      if(!zone.lights?.length)this._shell=null;
      else for(const source of zone.lights){this._c.copy(source).sub(this._shell.center).applyQuaternion(this._shellInverse);const h=this._shell.half;if(Math.abs(this._c.x)>h.x||Math.abs(this._c.y)>h.y||Math.abs(this._c.z)>h.z){this._shell=null;break;}}
    }
    this._hasEmission=!!zone?.lampDirection&&zone.lampDirection.lengthSq()>1e-12&&!!zone.lights?.length;
    if(this._hasEmission)this._emission.copy(zone.lampDirection).transformDirection(zone.frame==='ring'?I.ringMat:I.ctx.stationRoot.matrixWorld);
    const U=this.uniforms;
    U.uIntRoomC.value.w=this._shell?1:0;
    if(this._shell){
      const shell=this._shell,frame=zone.frame==='ring'?I.ringMat:I.ctx.stationRoot.matrixWorld;
      this._c.copy(shell.center).applyMatrix4(frame);U.uIntRoomC.value.set(this._c.x,this._c.y,this._c.z,1);U.uIntRoomFront.value.copy(shell.front);U.uIntRoomSkin.value=shell.skin;U.uIntRoomCorner.value.copy(shell.corner);
      for(let j=0;j<3;j++){this._axis.set(j===0?1:0,j===1?1:0,j===2?1:0).applyQuaternion(shell.quaternion).transformDirection(frame);(j===0?U.uIntRoomX.value:j===1?U.uIntRoomY.value:U.uIntRoomZ.value).set(this._axis.x,this._axis.y,this._axis.z,shell.half.getComponent(j));}
    }
    U.uIntLampDirection.value.set(this._hasEmission?this._emission.x:0,this._hasEmission?this._emission.y:0,this._hasEmission?this._emission.z:0,this._hasEmission?1:0);
    if(this.enabled&&zone){
      this._selectionFrame.copy(zone.frame==='ring'?I.ringMat:I.ctx.stationRoot.matrixWorld);
      this._lightPoints=zone.lights||EMPTY_LIGHTS;
      this._offer(zone,I);
      for(const neighbour of zone.neighbours||[])this._offer(neighbour,I);
      const dynamic=this._dynamicZone.solids;dynamic.length=0;
      for(const c of I.station.colliders)if(c.dynamic&&c.type==='box')dynamic.push(c);
      this._offer(this._dynamicZone,I);
    }
    U.uIntOcclusion.value=this.enabled?1:0;U.uIntCylinderC.value.w=0;let boxes=0;
    for(let i=0;i<this.count;i++){
      const c=this._solids[i],z=this._zones[i];
      this._frame.copy(z.frame==='ring'?I.ringMat:I.ctx.stationRoot.matrixWorld);
      const cylinder=c.lightShape==='cylinder'&&U.uIntCylinderC.value.w===0,index=boxes;
      if(!cylinder)boxes++;
      this._c.copy(c.center).applyMatrix4(this._frame);
      if(cylinder)U.uIntCylinderC.value.set(this._c.x,this._c.y,this._c.z,1);else U.uIntBoxC.value[index].set(this._c.x,this._c.y,this._c.z,0);
      for(let j=0;j<3;j++){
        this._axis.set(j===0?1:0,j===1?1:0,j===2?1:0).applyQuaternion(c.quaternion).transformDirection(this._frame);
        (cylinder?(j===0?U.uIntCylinderX.value:j===1?U.uIntCylinderY.value:U.uIntCylinderZ.value):(j===0?U.uIntBoxX.value[index]:j===1?U.uIntBoxY.value[index]:U.uIntBoxZ.value[index])).set(this._axis.x,this._axis.y,this._axis.z,j===0?c.halfSize.x:j===1?c.halfSize.y:c.halfSize.z);
      }
    }
    U.uIntBoxCount.value=boxes;
  }
}
const EMPTY_LIGHTS=[];

/** Numerical reference for the same segment/OBB rule, used by CPU diagnostics. */
export function segmentBoxOccluded(origin,target,center,axes,half,bias=.002) {
  const len=origin.distanceTo(target);if(len<=bias*2)return false;
  let lo=bias/len,hi=1-bias/len,inside=true;
  const px=origin.x-center.x,py=origin.y-center.y,pz=origin.z-center.z;
  const dx=target.x-origin.x,dy=target.y-origin.y,dz=target.z-origin.z;
  for(let i=0;i<3;i++){
    const a=axes[i],h=half.getComponent(i),p=px*a.x+py*a.y+pz*a.z,d=dx*a.x+dy*a.y+dz*a.z;
    if(Math.abs(p)>=h-bias)inside=false;
    if(Math.abs(d)<1e-8){if(Math.abs(p)>h)return false;continue;}
    const t0=(-h-p)/d,t1=(h-p)/d;lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));
    if(hi<=lo)return false;
  }
  return !inside;
}
