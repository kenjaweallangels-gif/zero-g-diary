import {Raycaster,Vector2} from 'three';
import {el,setText} from '../ui/dom.js';

/** Deliberate mouse operation of the real rigid grip. Events queue intent only;
 * PilotClockDriver remains the sole owner of finite forces/propellant/time. */
export class PilotGripInteraction{
 constructor({context,hardware,furnishings}){
  this.context=context;this.app=context.app;this.controls=context.driver.controls;this.hardware=hardware;this.furnishings=furnishings;
  this.active=false;this.dragging=false;this.pair='rotation';this.pointerId=null;this.epoch=0;this.ray=new Raycaster();this.ndc=new Vector2();this.hits=[];this.listeners=[];
  this.dom=this.app.input.dom;this.el=el('section','pilot-grip-panel');this.el.hidden=true;this.el.setAttribute('aria-label','Рукоятка пилота');
  const title=el('div','pilot-grip-title','РУКОЯТКА · ЛКМ УДЕРЖИВАТЬ'),pairs=el('div','pilot-grip-pairs');this.buttons=[];
  for(const[id,label]of[['rotation','Тангаж / курс'],['translation','Сдвиг X / Y'],['axial','Сдвиг Z / крен']]){const b=el('button','',label);b.type='button';b.dataset.gripPair=id;b.onclick=()=>{this.cancel();this.pair=id;this.paint();b.blur();};pairs.append(b);this.buttons.push(b);}
  this.status=el('div','pilot-grip-status','');this.close=el('button','pilot-grip-close','Обзор · J');this.close.type='button';this.close.onclick=()=>this.setActive(false);
  this.el.append(title,pairs,this.status,this.close);this.app.hud.root.append(this.el);this.paint();
  const on=(target,type,fn,options)=>{target.addEventListener(type,fn,options);this.listeners.push([target,type,fn,options]);};
  on(this.dom,'pointerdown',e=>this.begin(e));on(this.dom,'pointermove',e=>this.move(e));
  const end=e=>{if(this.pointerId===e.pointerId)this.cancel();};on(window,'pointerup',end);on(this.dom,'pointercancel',end);on(this.dom,'lostpointercapture',end);
  on(window,'blur',()=>this.setActive(false));on(document,'visibilitychange',()=>{if(document.hidden)this.setActive(false);});
  on(document,'pointerlockchange',()=>{if(document.pointerLockElement)this.setActive(false);});
 }
 available(){const c=this.context,a=this.app;return c.active&&!c.fault&&a.pilotContext===c&&c.crew?.safe&&c.crew.seat.id==='pilot'&&c.cameraMode==='cockpit'&&a.input.enabled&&!a.hud.menu.visible&&!a.hud.guide.visible&&!a.hud.loading.visible;}
 setActive(on){
  if(on&&!this.available())return false;
  this.cancel();this.active=!!on;this.el.hidden=!this.active;this.app.hud.root.classList.toggle('grip-active',this.active);this.app.input.mouse.dx=this.app.input.mouse.dy=0;
  if(this.active){this.app.input.leaveKeyboardFocus();this.app.hud.deck.setExpanded(false);this.app.input.exitPointerLock();}
  else if(this.el.contains(document.activeElement))document.activeElement.blur();
  this.paint();return true;
 }
 cancel(){
  const id=this.pointerId;this.pointerId=null;this.dragging=false;this.controls.clearGripRequest();
  if(id!==null&&this.dom.hasPointerCapture?.(id))this.dom.releasePointerCapture(id);this.paint();
 }
 paint(){
  for(const b of this.buttons)b.setAttribute('aria-pressed',String(b.dataset.gripPair===this.pair));
  setText(this.status,this.dragging?'Команда удерживается · отпустите ЛКМ для нуля':this.context.flight.phase==='free'?'ПКМ — осмотреться · ЛКМ на левой рукоятке — управлять':'ПКМ — осмотреться · РСУ доступны после отстыковки');
 }
 /** Only the first actually visible triangle can acquire control: no enlarged
  * invisible hitbox, click-through restraint or authority at the reserve seat. */
 pick(clientX,clientY){
  const rect=this.dom.getBoundingClientRect();if(!rect.width||!rect.height||clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return false;
  this.ndc.set((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2);this.app.camera.updateMatrixWorld(true);this.hardware.updateWorldMatrix(true,true);
  this.ray.setFromCamera(this.ndc,this.app.camera);this.ray.far=.9;this.hits.length=0;this.ray.intersectObject(this.hardware,true,this.hits);const hit=this.hits[0];if(!hit)return false;
  for(const c of this.furnishings.components)if(c.source==='pilot:hand-controller'&&hit.object.name==='pilot-cabin:'+c.material&&hit.faceIndex*3>=c.vertexStart&&hit.faceIndex*3<c.vertexStart+c.vertexCount)return true;
  return false;
 }
 begin(e){
  if(e.button!==0||e.buttons!==1||this.dragging||!this.active||!this.available()||this.app.input.pointerLocked||this.context.flight.phase!=='free'||!this.pick(e.clientX,e.clientY))return;
  e.preventDefault();this.app.input.leaveKeyboardFocus();this.startX=e.clientX;this.startY=e.clientY;const r=this.dom.getBoundingClientRect();this.travel=Math.max(40,Math.min(r.width,r.height)*.16);
  this.pointerId=e.pointerId;this.epoch=this.controls.gripEpoch;this.dragging=true;
  try{this.dom.setPointerCapture(e.pointerId);}catch{this.cancel();return;}this.paint();
 }
 move(e){
  // Unlocked native cursor look needs the same deltas as the ordinary Input.
  // In nolock mode Input already collects them; never count movement twice.
  const input=this.app.input;if(this.active&&!this.dragging&&(e.buttons&2)&&input.wantPointerLock&&!input.pointerLocked){input.mouse.dx+=e.movementX||0;input.mouse.dy+=e.movementY||0;}
  if(!this.dragging||e.pointerId!==this.pointerId)return;
  if(!(e.buttons&1)||!this.available()||this.controls.gripEpoch!==this.epoch){this.cancel();return;}
  const axis=v=>Math.sign(v)*Math.min(1,Math.max(0,Math.abs(v)-4)/this.travel),x=axis(e.clientX-this.startX),y=axis(e.clientY-this.startY);
  const accepted=this.pair==='rotation'?this.controls.setGripRequest(0,0,0,-y,-x,0):this.pair==='translation'?this.controls.setGripRequest(x,-y,0,0,0,0):this.controls.setGripRequest(0,0,y,0,0,-x);
  if(!accepted)this.cancel();
 }
 /** Called before the existing input/clock step, never as another frame loop. */
 update(){
  if(this.active&&(!this.available()||this.app.input.keyboardFocusActive))this.setActive(false);
  if(this.dragging&&(this.context.flight.phase!=='free'||this.controls.gripEpoch!==this.epoch))this.cancel();
  if(this.app.input.enabled&&this.app.input.wasPressed('KeyJ'))this.setActive(!this.active);
  if(this.lastPhase!==this.context.flight.phase){this.lastPhase=this.context.flight.phase;this.paint();}
 }
 dispose(){this.setActive(false);for(const[t,n,f,o]of this.listeners)t.removeEventListener(n,f,o);this.el.remove();}
}
