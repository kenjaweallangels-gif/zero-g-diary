import * as T from 'three';
import {imageFootprint} from './DsoFootprint.js';
import {fieldOffsets} from './DsoProjection.js';
import {SKY_IMAGE_FILTER_GLSL} from './SkyImageFilter.js';

const D=Math.PI/180;
export function createArchiveMaterial(){
 const material=new T.MeshBasicMaterial({transparent:true,blending:T.AdditiveBlending,depthTest:true,depthWrite:false,toneMapped:false});
 material.userData.skyImageSize={value:new T.Vector2(1,1)};
 material.userData.skyNative={map:{value:null},size:{value:new T.Vector2(1,1)},fromBase:{value:new T.Matrix3()},blend:{value:0}};
 material.onBeforeCompile=shader=>{
  shader.uniforms.uSkyImageSize=material.userData.skyImageSize;
  const n=material.userData.skyNative;Object.assign(shader.uniforms,{uNativeMap:n.map,uNativeSize:n.size,uNativeFromBase:n.fromBase,uNativeBlend:n.blend});
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',`#include <map_pars_fragment>
uniform vec2 uSkyImageSize,uNativeSize;uniform sampler2D uNativeMap;uniform mat3 uNativeFromBase;uniform float uNativeBlend;
${SKY_IMAGE_FILTER_GLSL}
vec4 skyNativeMix(vec4 low,vec2 uv){
 if(uNativeBlend<=0.)return low;
 vec3 h=uNativeFromBase*vec3(uv,1.);vec2 p=h.xy/max(h.z,1.e-8);
 vec4 high=skyImageSample(uNativeMap,p,uNativeSize);
 float edge=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
 float weight=uNativeBlend*smoothstep(0.,.06,edge)*step(1.e-8,h.z);
 return vec4(mix(low.rgb,high.rgb,weight),low.a);
}`)
   .replace('#include <map_fragment>',T.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )','skyImageSample( map, vMapUv, uSkyImageSize )').replace('diffuseColor *= sampledDiffuseColor;','diffuseColor *= skyNativeMix(sampledDiffuseColor,vMapUv);'));
 };
 material.customProgramCacheKey=()=> 'sky-photo-native-patch-v2';return material;
}
/** Archive material owns both its full-resolution map and its one small support mask. */
export function setArchiveImage(material,texture,record){
 material.userData.skyNative.blend.value=0;material.userData.skyNative.map.value=texture;
 texture.colorSpace=T.SRGBColorSpace;material.map?.dispose();material.alphaMap?.dispose();material.map=texture;
 material.userData.skyImageSize.value.set(texture.image.width,texture.image.height);
 const f=record.footprint;material.alphaMap=f?new T.DataTexture(f.texels,f.width,f.height):null;
 if(f){const mask=material.alphaMap;mask.flipY=true;mask.generateMipmaps=true;mask.minFilter=T.LinearMipmapLinearFilter;mask.magFilter=T.LinearFilter;mask.needsUpdate=true;}
 material.opacity=0;material.needsUpdate=true;
}
/** Attributed photographic DSO atlas in the digital instrument, never claimed live optical photons.
 * All registered directions exist during manual scanning; one high-resolution selected image can replace a tile.
 * One2048-square atlas, up to256 fields and one draw call. Near-IR fallback fields
 * use one explicit survey channel, avoiding additive overlap between different bands. */
export class DeepSkySurvey{
 constructor(ctx){
  this.ctx=ctx;this.records=[];this.byId=new Map();this.errors=[];this.ready=false;
  this._channel=0;this._channelCount=1;this._channelWeights=new Float64Array(512);this._channelWeights[0]=1;
  this._channelTexels=new Float32Array(512*4);this._channelTexels[0]=1;
  this.channelTexture=new T.DataTexture(this._channelTexels,512,1,T.RGBAFormat,T.FloatType);this.channelTexture.minFilter=this.channelTexture.magFilter=T.NearestFilter;this.channelTexture.needsUpdate=true;
  this.material=new T.ShaderMaterial({name:'Attributed digital deep-sky survey',transparent:true,blending:T.AdditiveBlending,depthTest:true,depthWrite:false,toneMapped:false,
   uniforms:{uAtlas:{value:null},uAtlasSize:{value:new T.Vector2(2048,2048)},uHighres:{value:-1},uHighresMix:{value:1},uChannels:{value:this.channelTexture}},
   vertexShader:'attribute float aImage,aChannel;varying float vImage,vChannel;varying vec2 vUv;void main(){vImage=aImage;vChannel=aChannel;vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.999999;}',
   fragmentShader:`uniform sampler2D uAtlas,uChannels;uniform vec2 uAtlasSize;uniform float uHighres,uHighresMix;varying float vImage,vChannel;varying vec2 vUv;
    ${SKY_IMAGE_FILTER_GLSL}
    void main(){float weight=texture2D(uChannels,vec2((vChannel+.5)/512.,.5)).r*(abs(vImage-uHighres)<.1?1.-uHighresMix:1.);vec4 c=skyImageSample(uAtlas,vUv,uAtlasSize);if(c.a*weight<=0.)discard;gl_FragColor=vec4(c.rgb,c.a*weight);
     #include <colorspace_fragment>
    }` });
  this.mesh=new T.Mesh(new T.BufferGeometry(),this.material);this.mesh.name='Digital DSO sky atlas';this.mesh.renderOrder=-15;this.mesh.frustumCulled=false;this.mesh.visible=false;ctx.farScene.add(this.mesh);
 }
 async load(images){
  if(images.length>256)throw new RangeError('Digital sky atlas capacity exceeded');
  this._channelCount=images.length+1;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;const c=canvas.getContext('2d');
  const columns=images.length>64?16:8,tile=2048/columns,padding=tile/32,inner=tile-2*padding;
  const pos=[],uv=[],ids=[],channels=[],indices=[],north=new T.Vector3(),east=new T.Vector3(),point=new T.Vector3(),loader=new T.ImageLoader();
  for(let index=0;index<images.length;index++){
   const source=images[index],ra=source.ra*D,dec=source.dec*D,direction=new T.Vector3(Math.cos(dec)*Math.cos(ra),Math.cos(dec)*Math.sin(ra),Math.sin(dec)),record={...source,index,direction};
   this.records.push(record);this.byId.set(record.id,record);
   east.set(-Math.sin(ra),Math.cos(ra),0);north.set(-Math.sin(dec)*Math.cos(ra),-Math.sin(dec)*Math.sin(ra),Math.cos(dec));
   const extent=2*Math.tan(source.size_arcmin/60*D/2),col=index%columns,row=Math.floor(index/columns),base=pos.length/3;
   const offsets=fieldOffsets(source);if(offsets)record.fieldRadiusRad=Math.atan(Math.max(...offsets.map(([e,n])=>Math.hypot(e,n))));let corner=0;
   for(const [x,y]of [[0,0],[1,0],[1,1],[0,1]]){
    const offset=offsets?.[corner++];point.copy(direction).addScaledVector(east,offset?offset[0]:(.5-x)*extent).addScaledVector(north,offset?offset[1]:(y-.5)*extent);pos.push(point.x,point.y,point.z);ids.push(index);channels.push(source.survey==='2MASS-J'?index+1:0);
    uv.push((col*tile+padding+x*inner)/2048,1-(row*tile+padding+(1-y)*inner)/2048);
   }
   indices.push(base,base+1,base+2,base,base+2,base+3);
   try{
    const image=await loader.loadAsync(this.ctx.assetUrl(`textures/dso/${source.surveyFile||source.file}`));record.footprint=imageFootprint(image);
    const x=col*tile+padding,y=row*tile+padding;c.save();c.beginPath();c.rect(x,y,inner,inner);c.clip();c.drawImage(image,x,y,inner,inner);
    c.globalCompositeOperation='destination-in';c.drawImage(record.footprint.canvas,x,y,inner,inner);c.restore();
   }catch(error){this.errors.push({id:source.id,error:String(error)});}
  }
  const geo=this.mesh.geometry;geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('aImage',new T.Float32BufferAttribute(ids,1));geo.setAttribute('aChannel',new T.Float32BufferAttribute(channels,1));geo.setIndex(indices);
  this.texture=new T.CanvasTexture(canvas);this.texture.colorSpace=T.SRGBColorSpace;this.texture.minFilter=T.LinearMipmapLinearFilter;this.texture.magFilter=T.LinearFilter;this.material.uniforms.uAtlas.value=this.texture;this.ready=true;
 }
 setField(id){
  const record=this.byId.get(id);this._channel=record?.survey==='2MASS-J'?record.index+1:0;
 }
 update(dt){
  // Keep the actual mixture when the user changes direction halfway through a fade.
  // A double-precision convex filter is rate-independent; the tiny GPU table is reused.
  const alpha=-Math.expm1(-Math.min(.1,Math.max(0,dt||0))/.22);let changed=false;
  for(let i=0;i<this._channelCount;i++){
   const value=this._channelWeights[i]+((i===this._channel?1:0)-this._channelWeights[i])*alpha;
   this._channelWeights[i]=value;const old=this._channelTexels[i*4];this._channelTexels[i*4]=value;if(old!==this._channelTexels[i*4])changed=true;
  }
  if(changed)this.channelTexture.needsUpdate=true;
 }
 channelWeight(record){
  if(!record)return 0;
  return this._channelWeights[record.survey==='2MASS-J'?record.index+1:0];
 }
 /** ECI ray and angular footprint. No catalogue selection is needed to discover a photographed object. */
 closest(direction,fovDegrees,isVisible=null){
  let best=null,score=-1;
  for(let i=0;i<this.records.length;i++){
   const r=this.records[i],dot=r.direction.dot(direction),radius=Math.min(Math.PI/2,fovDegrees*.45*D+(r.fieldRadiusRad??r.size_arcmin/120*D));
   if(dot>Math.cos(radius)&&dot>score&&(!isVisible||isVisible(r))){best=r;score=dot;}
  }return best;
 }
 prepare(camera,enabled,highresId,highresMix=1){
  this.mesh.visible=!!enabled&&this.ready;if(!this.mesh.visible)return;
  camera.getWorldPosition(this.mesh.position);this.mesh.quaternion.copy(this.ctx.universe.frame.quat);
  this.mesh.scale.setScalar(Math.min(camera.far*.75,Math.max(1.1e6,camera.near*4)));
  this.material.uniforms.uHighres.value=this.byId.get(highresId)?.index??-1;this.material.uniforms.uHighresMix.value=highresMix;this.mesh.updateMatrixWorld(true);
 }
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.material.dispose();this.texture?.dispose();this.channelTexture.dispose();}
}
