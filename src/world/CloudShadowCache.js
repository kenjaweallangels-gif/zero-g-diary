import * as THREE from 'three';
import {raySurfaceFootprint} from './ObservationFootprint.js';
import {ATMOSPHERE_GLSL} from './shaders/AtmosphereChunk.js';
import {WEATHER_GLSL} from './shaders/WeatherChunk.js';
import {CLOUD_DENSITY_GLSL} from './shaders/CloudVolumeChunk.js';
import {CLOUD_SHADOW_FIELD_GLSL} from './shaders/CloudShadowChunk.js';
const R=6371,KM_PER_U=2*Math.PI*R,KM_PER_V=Math.PI*R;

/** Bounded geographic shadow field, with exact per-fragment fallback outside coverage/resolution.
 * Refreshes are in simulation time; paused camera/optical moves can still request a new window.
 * No history reprojection or per-frame texture/geometry allocation. */
export class CloudShadowCache {
 constructor(ctx,defines,weatherUniforms){
  this.ctx=ctx;this.enabled=ctx.params?.get('cloudshadowcache')!=='0';this.updatedAt=-Infinity;this.updates=0;this.ready=false;this.interval=1;
  const SIZE=({ultra:2048,high:1536,medium:1024,low:512})[ctx.quality?.preset]||1024;
  this._wx=new THREE.Vector4(NaN,NaN,NaN,NaN);this._extinction=NaN;
  this._offJump=ctx.events?.on?.('time:jump',()=>{this.ready=false;this.uniforms.uCloudShadowReady.value=0;});
  this.rt=new THREE.WebGLRenderTarget(SIZE,SIZE,{format:THREE.RedFormat,type:THREE.UnsignedByteType,depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  this.rt.texture.name='Geographic cloud sunlight opacity';this.rt.texture.generateMipmaps=false;
  this.uniforms={tCloudShadow:{value:this.rt.texture},uCloudShadowWindow:{value:new THREE.Vector4(0,0,1,1)},uCloudShadowReady:{value:0},uCloudShadowSize:{value:SIZE}};
  this.window=new THREE.Vector4();this.origin=new THREE.Vector3();this.direction=new THREE.Vector3();this.inverse=new THREE.Quaternion();this.hit={lat:0,lon:0,rangeKm:0,tileId:0};
  this.viewport=new THREE.Vector4();this.scissor=new THREE.Vector4();this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  this.material=new THREE.ShaderMaterial({name:'Shared geographic cloud shadow integral',defines:{...defines,SAMPLES:1,MODE:0},uniforms:{...weatherUniforms,uCloudShadowWindow:this.uniforms.uCloudShadowWindow},depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 vUv;uniform vec4 uCloudShadowWindow;${ATMOSPHERE_GLSL}\n${WEATHER_GLSL}\n${CLOUD_DENSITY_GLSL}\n${CLOUD_SHADOW_FIELD_GLSL}
   void main(){vec4 w=uCloudShadowWindow;vec2 q=gl_FragCoord.xy/${SIZE.toFixed(1)};vec2 uv=vec2(fract(w.x+q.x*w.z),w.y+q.y*w.w);float latitude=(uv.y-.5)*PI,phi=uv.x*2.*PI,cl=cos(latitude);vec3 p=vec3(-cos(phi)*cl,sin(latitude),sin(phi)*cl);vec2 dx=vec2(w.z/${SIZE.toFixed(1)},0),dy=vec2(0,w.w/${SIZE.toFixed(1)});float footprint=max(w.z*2.*PI*R_GROUND*abs(cl),w.w*PI*R_GROUND)/${SIZE.toFixed(1)};gFpKm=footprint;gl_FragColor=vec4(cloudShadowField(p*R_GROUND,uv,dx,dy,footprint),0,0,1);}`});
  this.mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);this.mesh.userData.noCollide=true;this.scene.add(this.mesh);
  this._restore=()=>{this.ready=false;this.uniforms.uCloudShadowReady.value=0;};ctx.renderer.domElement?.addEventListener?.('webglcontextrestored',this._restore);
 }
 _fit(camera){
  const ctx=this.ctx;camera.updateMatrixWorld(true);camera.getWorldPosition(this.origin);this.inverse.copy(ctx.orbit.earthQuat).invert();
  let count=0,ref=0,minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
   this.direction.set(x,y,.5).unproject(camera).sub(this.origin).normalize();
   if(!raySurfaceFootprint(this.origin,this.direction,ctx.orbit.earthCenterFar,this.inverse,R,this.hit))continue;
   let u=.5+this.hit.lon/360;const v=.5+this.hit.lat/180;if(!count)ref=u;u+=Math.round(ref-u);count++;
   minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);
  }
  if(!count)return false;
  const v=(minV+maxV)/2,cosLat=Math.max(.08,Math.cos((v-.5)*Math.PI));
  // Guard bands reduce refits while moving; missing frustum coverage always uses the exact shader.
  const spanU=Math.min(1,Math.max(16/(KM_PER_U*cosLat),(maxU-minU)*1.35)),spanV=Math.min(1,Math.max(16/KM_PER_V,(maxV-minV)*1.35));
  const centreU=(minU+maxU)/2,loV=Math.max(0,Math.min(1-spanV,v-spanV/2));
  this.window.set(centreU-spanU/2,loV,spanU,spanV);return true;
 }
 _sourceChanged(){return !this._wx.equals(this.material.uniforms.uWx.value)||this._extinction!==this.material.uniforms.uCloudExtinction.value;}
 invalidateOld(sim){if(this._sourceChanged())this.ready=false;if(!this.ready||Math.abs(sim-this.updatedAt)>=this.interval)this.uniforms.uCloudShadowReady.value=0;}
 prepare(camera,visibleRect=null){
  const U=this.uniforms,ctx=this.ctx,renderer=ctx.renderer;
  U.uCloudShadowReady.value=0;
  // This pass belongs to the frame boundary, never inside an optical/post-processing render target.
  if(!this.enabled||renderer.getRenderTarget()||!camera.layers.mask||visibleRect&&visibleRect.z*visibleRect.w<.2)return false;
  // At fast time warp a field expires every frame; the visible-pixel integral avoids a redundant atlas draw.
  if(!ctx.time.paused&&ctx.time.rate>10)return false;
  const distance=camera.position.distanceTo(ctx.orbit.earthCenterFar);
  if(distance>R*6)return false; // A tiny distant planet is cheaper with the exact pixel shader.
  if(!this._fit(camera))return false;
  const old=U.uCloudShadowWindow.value,w=this.window;
  const shift=Math.round(old.x+old.z/2-w.x-w.z/2);w.x+=shift;
  const fit=this.ready&&Math.abs(w.x+w.z/2-old.x-old.z/2)<old.z*.08&&Math.abs(w.y+w.w/2-old.y-old.w/2)<old.w*.08&&w.z<=old.z*1.1&&w.w<=old.w*1.1;
  const scaleOK=this.ready&&w.z>=old.z*.65&&w.w>=old.w*.65;
  this.interval=Math.min(w.z*KM_PER_U,w.w*KM_PER_V)<100?.125:1;
  if(fit&&scaleOK&&!this._sourceChanged()&&Math.abs(ctx.time.sim-this.updatedAt)<this.interval){U.uCloudShadowReady.value=1;return false;}
  const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),auto=renderer.autoClear,scissorTest=renderer.getScissorTest();renderer.getViewport(this.viewport);renderer.getScissor(this.scissor);
  old.copy(w);
  try{
   renderer.autoClear=false;renderer.setRenderTarget(this.rt);renderer.setScissorTest(false);renderer.render(this.scene,this.camera);
   this.updatedAt=ctx.time.sim;this.updates++;this.ready=true;this._wx.copy(this.material.uniforms.uWx.value);this._extinction=this.material.uniforms.uCloudExtinction.value;U.uCloudShadowReady.value=1;
  }finally{renderer.setRenderTarget(target,face,mip);renderer.setViewport(this.viewport);renderer.setScissor(this.scissor);renderer.setScissorTest(scissorTest);renderer.autoClear=auto;}
  return true;
 }
 dispose(){this._offJump?.();this.ctx.renderer.domElement?.removeEventListener?.('webglcontextrestored',this._restore);this.rt.dispose();this.material.dispose();this.mesh.geometry.dispose();}
}
