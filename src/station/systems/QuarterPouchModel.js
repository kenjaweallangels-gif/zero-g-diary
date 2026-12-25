/** Location owner for the existing finite personal manifest. One retained carrier
 * per work ledge, all other carriers in their home drawer. No cloning, opening
 * contents, carrying dynamics, hand forces or added supply mass. */
export class QuarterPouchModel {
 constructor(count=2){this.workItems=Array(count).fill(-1);this.transfers=Array(count).fill(0);}
 reason(room,item,hardware){
  if(!Number.isInteger(room)||room<0||room>=this.workItems.length||!Number.isInteger(item)||item<0||item>=4)return 'invalid';
  const d=hardware.stowage.drawer,h=hardware.workSurface.hinge;
  if(d.position!==1||d.target!==1||d.moving)return 'drawer';
  if(h.position!==1||h.target!==1||h.moving||!hardware.workSurface.latched)return 'ledge';
  if(this.workItems[room]!==-1&&this.workItems[room]!==item)return 'occupied';
  return '';
 }
 transfer(room,item,hardware){if(this.reason(room,item,hardware))return false;this.workItems[room]=this.workItems[room]===item?-1:item;this.transfers[room]++;return true;}
 validateCheckpoint(data,quarters){
  if(!data||Object.keys(data).length!==2||!Array.isArray(data.workItems)||!Array.isArray(data.transfers)||data.workItems.length!==this.workItems.length||data.transfers.length!==this.transfers.length)throw Error('Неверное состояние личных пакетов');
  for(let i=0;i<this.workItems.length;i++){
   const item=data.workItems[i],n=data.transfers[i];
   if(!Number.isInteger(item)||item< -1||item>3||!Number.isSafeInteger(n)||n<0||item===-1&&n%2!==0||item!==-1&&n%2!==1)throw Error('Неверный владелец личного пакета');
   const w=quarters?.rooms?.[i]?.workSurface,h=w?.hinge;
   if(item!==-1&&(!w.latched||h?.position!==1||h.target!==1||h.moving))throw Error('Пакет требует разложенной фиксированной поверхности');
  }
 }
}
