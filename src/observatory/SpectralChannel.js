import {BoundedActuator} from './BoundedActuator.js';

export const SPECTRAL_CHANNELS=Object.freeze({
 visible:Object.freeze({name:'Видимая камера / окуляр',minNm:400,maxNm:700,detector:'visible CMOS',filter:'existing VIS wheel'}),
 'nir-j':Object.freeze({name:'Ближний ИК · J',minNm:1170,maxNm:1330,centralNm:1235,detector:'separate near-IR array',filter:'fixed J-band filter'}),
});

/** Source-only kinematic prototype. A flip mirror redirects the focal beam to
 * a separate NIR detector; a filter alone cannot give an eye infrared sensitivity.
 * Not yet connected to the telescope geometry, shared power bus or UI.
 * Rates/load are authored assumptions, not detector noise/thermal qualification. */
export class SpectralChannel {
 constructor(){
  this.channel='visible';this.powered=false;this.allowed=true;this.solarMode=false;this.jFilterInstalled=true;
  this.mirror=new BoundedActuator(0,0,Math.PI/4,Math.PI/12,Math.PI/6);
  this.shutter=new BoundedActuator(0,0,1,3,12);this.powerWatts=0;this.energyJ=0;
 }
 command(channel){if(!Object.hasOwn(SPECTRAL_CHANNELS,channel))return false;this.channel=channel;return true;}
 get actualChannel(){return Math.abs(this.mirror.position)<1e-5?'visible':Math.abs(this.mirror.position-Math.PI/4)<1e-5?'nir-j':'moving';}
 get aligned(){return this.actualChannel===this.channel&&!this.mirror.moving&&(this.channel!=='nir-j'||this.jFilterInstalled);}
 get ready(){return this.powered&&this.allowed&&!(this.solarMode&&this.channel==='nir-j')&&this.aligned&&this.shutter.position>.99999&&!this.shutter.moving;}
 get requestedWatts(){return 2+(this.channel==='nir-j'?18:8)+(this.mirror.moving||this.shutter.moving?6:0);}
 update(dt,{powerAvailable=false,opticsAllowed=true,solarMode=false}={}){
  if(!(Number.isFinite(dt)&&dt>0))return;
  this.powered=powerAvailable;this.allowed=opticsAllowed;this.solarMode=solarMode;
  const count=Math.ceil(dt*120),h=dt/count;let joules=0;
  for(let i=0;i<count;i++){
   const mirrorTarget=this.channel==='nir-j'?Math.PI/4:0;
   const moving=Math.abs(this.mirror.position-mirrorTarget)>1e-5||this.mirror.moving;
   const safe=this.powered&&this.allowed&&!(this.solarMode&&this.channel==='nir-j')&&(this.channel!=='nir-j'||this.jFilterInstalled);
   this.shutter.command(safe&&!moving?1:0);this.shutter.step(h);
   // Spring return is prescribed kinematics. No selector motion while unpowered
   // or while light can enter the detector switch.
   if(safe&&this.shutter.position<1e-5&&!this.shutter.moving){
    this.mirror.command(mirrorTarget);this.mirror.step(h);
   }else if(moving){this.mirror.velocity=0;this.mirror.moving=false;}
   joules+=(this.powered?this.requestedWatts:0)*h;
  }
  this.energyJ+=joules;this.powerWatts=joules/dt;
 }
 accepts(record,{archiveComposite=false}={}){
  if(!this.ready)return false;
  if(record?.survey==='2MASS-J')return this.actualChannel==='nir-j';
  // Public RGB publications can combine UV/visible/NIR. They require an explicit
  // archive presentation; do not claim a monochromatic live visible exposure.
  if(record?.archiveComposite||!record?.spectralChannelsNm)return archiveComposite;
  const band=SPECTRAL_CHANNELS[this.actualChannel];return record.spectralChannelsNm.every(nm=>nm>=band.minNm&&nm<=band.maxNm);
 }
}
