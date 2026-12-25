import {BoundedActuator} from '../../observatory/BoundedActuator.js';

/** Authored manual roller blinds, not pressure hatches or a hand/cloth solver. */
export class WindowCoverModel{
 constructor(count){
  const lengths=Array.isArray(count)?count:Number.isInteger(count)&&count>0&&count<=6?Array(count).fill(1.2):[];
  if(lengths.length<1||lengths.length>6||lengths.some(x=>!Number.isFinite(x)||x<=0||x>2))throw new RangeError('Invalid window cover travel');
  this.covers=lengths.map(travelM=>({stroke:new BoundedActuator(1,0,1,.22,.8),travelM,obstructed:false,manualWorkJ:0}));
 }
 command(index){const r=this.covers[index];if(!r)return false;r.stroke.command(r.stroke.target>.5?0:1);return true;}
 update(dt){
  if(!(Number.isFinite(dt)&&dt>0))return;
  const steps=Math.ceil(dt*120),h=dt/steps;
  for(let i=0;i<steps;i++)for(const r of this.covers){
   if(r.obstructed){r.stroke.velocity=0;r.stroke.moving=false;continue;}
   const before=r.stroke.position;r.stroke.step(h);
   if(Math.abs(r.stroke.target-r.stroke.position)<.0002&&Math.abs(r.stroke.velocity)<.002){r.stroke.position=r.stroke.target;r.stroke.velocity=0;r.stroke.moving=false;}
   r.manualWorkJ+=Math.abs(r.stroke.position-before)*r.travelM*12;
  }
 }
 validateCheckpoint(data){
  if(!data||Object.keys(data).join(',')!=='covers'||!Array.isArray(data.covers)||data.covers.length!==this.covers.length)throw Error('Изменился состав крышек иллюминаторов');
  for(const [i,r]of data.covers.entries()){
   const h=r?.stroke,live=this.covers[i].stroke;
   if(!h||typeof r.obstructed!=='boolean'||!Number.isFinite(r.manualWorkJ)||r.manualWorkJ<0||!Number.isFinite(h.position)||h.position<0||h.position>1||![0,1].includes(h.target)||!Number.isFinite(h.velocity)||Math.abs(h.velocity)>live.maxSpeed+1e-6||typeof h.moving!=='boolean')throw Error('Неверное состояние крышки иллюминатора');
   for(const k of ['min','max','maxSpeed','maxAcceleration','response'])if(h[k]!==live[k])throw Error('Изменилась механика крышки иллюминатора');
   if(r.travelM!==this.covers[i].travelM)throw Error('Изменился ход шторки иллюминатора');
  }
 }
}
