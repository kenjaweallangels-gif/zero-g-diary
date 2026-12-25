import * as T from 'three';
import {starGeometry,updateStarViewport} from './StarGeometry.js';

/** One lazy XHIP supplement. Magnitude/PSF/exposure calibration is shared with
 * the base field; no fake positions or extra point-source gain is introduced. */
export class TelescopicStars{
 constructor({ctx,group,baseMaterial,fetcher=(...args)=>fetch(...args),clock=()=>performance.now()}={}){
  this.ctx=ctx;this.group=group;this.fetcher=fetcher;this.clock=clock;this.state='idle';this.count=0;this.mesh=null;this.error='';this.retryAt=0;this.enabled=false;this.weight=0;this.blend=0;this.gain=1;this.disposed=false;
  this.exposure={value:0};this.material=new T.ShaderMaterial({name:'Telescopic catalogue stars',uniforms:{...baseMaterial.uniforms,uExposure:this.exposure},defines:{...baseMaterial.defines},vertexShader:baseMaterial.vertexShader,fragmentShader:baseMaterial.fragmentShader,transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false});
  this.material.onBeforeRender=updateStarViewport;
 }
 setView(enabled,fov,baseReady=true){
  this.enabled=!!enabled&&!this.ctx.quality?.lite;const t=Math.max(0,Math.min(1,(12-fov)/8));this.weight=t*t*(3-2*t);
  if(this.enabled&&this.weight>0&&baseReady&&typeof this.ctx.assetUrl==='function'&&!this.disposed&&this.state!=='ready'&&this.state!=='loading'&&this.clock()>=this.retryAt)this.load();
  this._apply();
 }
 setGain(value){this.gain=value;this._apply();}
 _apply(){this.exposure.value=this.enabled?this.gain*this.weight*this.blend:0;if(this.mesh)this.mesh.visible=this.exposure.value>0;}
 update(dt){if(this.state==='ready'&&Number.isFinite(dt)&&dt>0)this.blend+=(1-this.blend)*-Math.expm1(-dt/.25);this._apply();}
 async load(){
  if(this.disposed||this.state==='loading'||this.state==='ready')return this.pending;
  this.state='loading';this._abort=new AbortController();
  this.pending=(async()=>{
   try{
    const response=await this.fetcher(this.ctx.assetUrl('data/sky/stars_telescopic.bin'),{signal:this._abort.signal});if(!response.ok)throw Error(`Telescopic catalogue HTTP${response.status}`);const buffer=await response.arrayBuffer();if(this.disposed)return false;
    const data=starGeometry(buffer);this.mesh=new T.Points(data.geometry,this.material);this.mesh.name='TelescopicStars';this.mesh.renderOrder=-20;this.mesh.frustumCulled=false;this.group.add(this.mesh);this.count=data.count;this.blend=0;this.state='ready';this.error='';this._apply();return true;
   }catch(error){if(this.disposed)return false;this.state='error';this.error=String(error);this.retryAt=this.clock()+10000;return false;}
  })();return this.pending;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this._abort?.abort();this.mesh?.removeFromParent();this.mesh?.geometry.dispose();this.material.dispose();this.state='disposed';}
}
