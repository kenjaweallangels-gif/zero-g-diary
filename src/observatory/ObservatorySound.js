/** Structure-borne servo sound in the occupied cabin, driven by actual speed/stroke.
 * Synthetic motor signature, not a recording or sound propagating through vacuum. */
export class ObservatorySound {
  constructor(ctx){this.ctx=ctx;this.state='';this.nodes=null;}
  update(controller,audible){
    const audio=this.ctx.audio,ac=audio?.ac;if(!ac)return;
    if(!this.nodes){const gain=ac.createGain();gain.gain.value=0;gain.connect(audio.nodes.comp);
      const a=ac.createOscillator(),b=ac.createOscillator();a.type='sine';b.type='triangle';a.connect(gain);b.connect(gain);a.start();b.start();this.nodes={gain,a,b};}
    const n=this.nodes,t=ac.currentTime,speed=Math.hypot(controller.drive.azVelocity,controller.drive.elVelocity)/controller.drive.maxSpeed;
    n.gain.gain.setTargetAtTime(audible&&!this.ctx.time.paused?Math.min(.045,speed*.025):0,t,.15);
    n.a.frequency.setTargetAtTime(78+speed*120,t,.12);n.b.frequency.setTargetAtTime(155+speed*237,t,.12);
    if(controller.state!==this.state){if(audible){if(['HATCHES_CLOSING','HATCHES_OPENING'].includes(controller.state))audio.play('hatchMotor',{duration:2.5});
      else if(['DOCK_RELEASING','DOCK_CAPTURING','READY'].includes(controller.state))audio.play('clunk');}this.state=controller.state;}
  }
}
