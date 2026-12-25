/** Accepted simulation seconds of explicit short breaks. No sleep physiology,
 * healing, accelerated time or independent resource source. Active grip/intent
 * belongs to the scene/player; saved statistics are inactive history only. */
export class QuarterRestModel {
 constructor(count=2){if(!Number.isInteger(count)||count<1||count>6)throw new RangeError('Invalid rest places');this.elapsedS=Array(count).fill(0);this.totalS=Array(count).fill(0);this.visits=Array(count).fill(0);}
 begin(index){if(!Number.isInteger(index)||index<0||index>=this.visits.length)return false;this.elapsedS[index]=0;this.visits[index]++;return true;}
 step(index,dt){if(!Number.isInteger(index)||index<0||index>=this.visits.length||!this.visits[index]||!(dt>0&&Number.isFinite(dt)))return;this.elapsedS[index]+=dt;this.totalS[index]+=dt;}
 validateCheckpoint(data){
  if(!data||Object.keys(data).length!==3||!['elapsedS','totalS','visits'].every(k=>Array.isArray(data[k])&&data[k].length===this.visits.length))throw Error('Неверная история отдыха');
  for(let i=0;i<this.visits.length;i++)if(!Number.isFinite(data.elapsedS[i])||!Number.isFinite(data.totalS[i])||data.elapsedS[i]<0||data.totalS[i]<data.elapsedS[i]||!Number.isSafeInteger(data.visits[i])||data.visits[i]<0||data.visits[i]===0&&(data.elapsedS[i]!==0||data.totalS[i]!==0))throw Error('Неверное время отдыха');
 }
}
