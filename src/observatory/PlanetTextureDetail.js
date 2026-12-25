import * as T from 'three';

export const PLANET_DETAIL_MAPS=Object.freeze({mercury:'mercury_4096.jpg',venus:'venus_clouds_4096.jpg',mars:'mars_4096.jpg'});
const D=Math.PI/180;
/** Perspective diameter of the finite body; no change to its physical angular size. */
export function planetDiscPixels(radius,distance,fovDegrees,height){
 if(!(radius>0&&distance>radius&&fovDegrees>0&&fovDegrees<180&&height>0))return 0;
 const s=radius/distance;return height*s/Math.sqrt(1-s*s)/Math.tan(fovDegrees*D/2);
}

/** Owns the seven base maps and at most one bound detail map. Pending images are
 * never assigned to another body. A late base/error cannot blank a ready image.
 * Source maps are NASA-derived Solar System Scope adaptations, not new mission
 * observations; this LOD does not invent finer surface structure. */
export class PlanetTextureDetail{
 constructor({assetUrl,loader=new T.TextureLoader(),maxAnisotropy=1,clock=()=>performance.now(),loadPixels=600,releasePixels=400,retryMs=10000}={}){
  this.assetUrl=assetUrl;this.loader=loader;this.maxAnisotropy=Math.max(1,Math.min(4,maxAnisotropy));this.clock=clock;this.loadPixels=loadPixels;this.releasePixels=releasePixels;this.retryMs=retryMs;
  this.entries=new Map();this.resident=null;this.pending=null;this.wanted=null;this.disposed=false;this._epoch=0;this._released=new WeakSet();
 }
 _release(texture){if(texture&&!this._released.has(texture)){this._released.add(texture);texture.dispose();}}
 _settings(texture){texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.RepeatWrapping;texture.wrapT=T.ClampToEdgeWrapping;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.anisotropy=this.maxAnisotropy;texture.needsUpdate=true;}
 _bind(entry,texture){entry.material.map=texture;entry.material.needsUpdate=true;}
 register(name,material,file){
  if(this.disposed||this.entries.has(name))throw Error('Planet map registration must be unique and live');
  const entry={name,material,base:null,baseRequest:null,retryAt:0,detailFile:PLANET_DETAIL_MAPS[name]||null};this.entries.set(name,entry);
  const request={texture:null};entry.baseRequest=request;
  request.texture=this.loader.load(this.assetUrl(`textures/planets/${file}`),texture=>{
   if(this.disposed){this._release(texture);return;}
   this._settings(texture);entry.base=texture;if(this.resident?.entry!==entry)this._bind(entry,texture);
  },undefined,()=>{this._release(request.texture);});return entry;
 }
 supports(name){return !!this.entries.get(name)?.detailFile;}
 _retire(){const r=this.resident;if(!r)return;this._bind(r.entry,r.entry.base);this._release(r.texture);this.resident=null;}
 request(name,pixels){
  if(this.disposed)return;
  const entry=this.entries.get(name),keep=this.resident?.entry===entry||this.pending?.entry===entry;
  const wanted=entry?.detailFile&&Number.isFinite(pixels)&&pixels>=(keep?this.releasePixels:this.loadPixels)?entry:null;
  if(this.wanted!==wanted){this.wanted=wanted;this._epoch++;this.pending=null;}
  if(!wanted){this._retire();return;}
  if(this.resident?.entry===wanted||this.pending||this.clock()<wanted.retryAt)return;
  const request={entry:wanted,epoch:this._epoch,texture:null};this.pending=request;
  request.texture=this.loader.load(this.assetUrl(`textures/planets/${wanted.detailFile}`),texture=>{
   if(this.disposed||this.pending!==request||this.wanted!==wanted||request.epoch!==this._epoch){this._release(texture);return;}
   this._settings(texture);this._retire();this.resident={entry:wanted,texture};this._bind(wanted,texture);this.pending=null;wanted.retryAt=0;
  },undefined,()=>{
   this._release(request.texture);if(this.pending!==request||this.disposed)return;
   this.pending=null;wanted.retryAt=this.clock()+this.retryMs;
  });
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this._epoch++;this._retire();
  for(const entry of this.entries.values()){this._bind(entry,null);this._release(entry.base);this._release(entry.baseRequest.texture);}
  this._release(this.pending?.texture);this.pending=null;this.wanted=null;
 }
}
