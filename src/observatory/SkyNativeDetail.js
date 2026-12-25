import * as T from 'three';
import {registeredSkyFieldTransform} from './SkyFieldRegistration.js';
const D=Math.PI/180;

/** Native photographic texels per display pixel at the centre of a square plate.
 * This is a sampling budget, not the telescope's optical resolving power. */
export function skyPlateSampling(record,texture,fov,height){
 if(!record||!texture?.image||!(fov>0&&fov<180&&height>0&&record.size_arcmin>0)||record.avm)return Infinity;
 return texture.image.height*Math.tan(fov*D/2)/Math.tan(record.size_arcmin*D/120)/height;
}

/** One optional native patch, owned separately from the unchanged broad archive map.
 * Requests never block rendering; stale callbacks dispose instead of rebinding another
 * target. Failed/absent data leaves the old plate intact. No per-frame matrix allocation. */
export class SkyNativeDetail{
 constructor({material,assetUrl,loader=new T.TextureLoader(),clock=()=>performance.now(),retryMs=5000}={}){
  this.material=material;this.assetUrl=assetUrl;this.loader=loader;this.clock=clock;this.retryMs=retryMs;this.resident=null;this.pending=null;this.wanted=null;this.blend=0;this.enabled=false;this.disposed=false;this._epoch=0;this._retryId=null;this._retryAt=0;this._released=new WeakSet();
 }
 _release(t){if(t&&!this._released.has(t)){this._released.add(t);t.dispose();}}
 _unbind(){const u=this.material.userData.skyNative;u.blend.value=0;u.map.value=this.material.map;this.blend=0;}
 clear(){this._epoch++;this.wanted=null;this.enabled=false;this._unbind();this._release(this.resident?.texture);this.resident=null;}
 request(record,{fov,height,enabled=true}={}){
  if(this.disposed)return;
  if(!enabled){this.enabled=false;this.material.userData.skyNative.blend.value=0;return;}
  const keep=this.wanted===record,sampling=skyPlateSampling(record,this.material.map,fov,height),want=enabled&&record?.nativeDetail&&sampling<(keep?2:1.5)?record:null;
  this.enabled=!!want;
  if(this.wanted!==want){this._epoch++;this.wanted=want;this._unbind();if(this.resident?.record!==want){this._release(this.resident?.texture);this.resident=null;}}
  if(!want||this.resident?.record===want||this.pending||(this._retryId===want.id&&this.clock()<this._retryAt))return;
  const request={record:want,epoch:this._epoch,texture:null};this.pending=request;
  request.texture=this.loader.load(this.assetUrl(`textures/dso/${want.nativeDetail.file}`),texture=>{
   if(this.disposed||this.pending!==request||this.wanted!==want||this._epoch!==request.epoch){this._release(texture);if(this.pending===request)this.pending=null;return;}
   if(texture.image.width!==want.nativeDetail.pixels[0]||texture.image.height!==want.nativeDetail.pixels[1]){this._release(texture);this.pending=null;this._retryId=want.id;this._retryAt=this.clock()+this.retryMs;return;}
   texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
   const u=this.material.userData.skyNative;u.map.value=texture;u.size.value.set(texture.image.width,texture.image.height);u.fromBase.value.copy(registeredSkyFieldTransform(want,want.nativeDetail.plate));
   this.resident={record:want,texture};this.pending=null;this._retryId=null;this.blend=0;
  },undefined,()=>{this._release(request.texture);if(this.pending!==request||this.disposed)return;this.pending=null;this._retryId=want.id;this._retryAt=this.clock()+this.retryMs;});
 }
 update(dt){
  if(this.disposed)return;
  if(this.enabled&&this.resident?.record===this.wanted&&Number.isFinite(dt)&&dt>0)this.blend+=(1-this.blend)*-Math.expm1(-dt/.2);
  this.material.userData.skyNative.blend.value=this.enabled&&this.resident?.record===this.wanted?this.blend:0;
 }
 dispose(){if(this.disposed)return;this.clear();this.disposed=true;}
}
