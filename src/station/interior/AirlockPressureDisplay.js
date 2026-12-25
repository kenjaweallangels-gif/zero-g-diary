import * as T from 'three';
import {INTERIOR_LAYER} from './Materials.js';

/** Actual per-instance cycle pressure; the existing timed cycle is an authored state,
 * not a thermodynamic gas solver. One shared live dial texture per airlock. */
export class AirlockPressureDisplay {
 constructor(part,interior){
  this.info=part.info;this.timer=1;this.last=-Infinity;
  this.canvas=document.createElement('canvas');this.canvas.width=this.canvas.height=256;this.context=this.canvas.getContext('2d');
  this.texture=new T.CanvasTexture(this.canvas);this.texture.colorSpace=T.SRGBColorSpace;
  this.material=new T.MeshBasicMaterial({map:this.texture,toneMapped:false});
  this.geometry=new T.CircleGeometry(.079,32);
  for(const face of part.gaugeFaces||[]){const m=new T.Mesh(this.geometry,this.material);m.name='airlock actual cycle pressure';face.matrix.decompose(m.position,m.quaternion,m.scale);m.scale.multiplyScalar(face.radius/.079);m.layers.set(INTERIOR_LAYER);m.userData.noBatch=true;interior.byId.get(face.zone)?.group.add(m);}
  this.update(0);
 }
 update(dt){
  this.timer+=Math.max(0,Math.min(dt||0,.5));const p=this.info.pressureKpa;
  if(p===this.last||this.timer<.25)return;this.last=p;this.timer=0;
  const c=this.context;c.fillStyle='#e4e1d8';c.fillRect(0,0,256,256);c.strokeStyle='#272b2b';c.lineWidth=3;
  for(let k=0;k<=12;k++){const a=(135+k*22.5)*Math.PI/180;c.beginPath();c.moveTo(128+84*Math.cos(a),128+84*Math.sin(a));c.lineTo(128+101*Math.cos(a),128+101*Math.sin(a));c.stroke();}
  c.fillStyle='#272b2b';c.textAlign='center';c.font='bold 20px sans-serif';c.fillText('ДАВЛЕНИЕ',128,70);c.font='bold 28px monospace';c.fillText(p.toFixed(1)+' кПа',128,193);
  const a=(135+Math.max(0,Math.min(120,p))*2.25)*Math.PI/180;c.strokeStyle='#982d23';c.lineWidth=5;c.beginPath();c.moveTo(128,128);c.lineTo(128+80*Math.cos(a),128+80*Math.sin(a));c.stroke();c.fillStyle='#272b2b';c.beginPath();c.arc(128,128,8,0,Math.PI*2);c.fill();this.texture.needsUpdate=true;
 }
 dispose(){this.material.dispose();this.geometry.dispose();this.texture.dispose();}
}
