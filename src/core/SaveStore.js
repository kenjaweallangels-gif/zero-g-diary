const PREFIX='aurora.save.v1.',MAX_BYTES=2_000_000;
const safeKey=k=>!['__proto__','prototype','constructor'].includes(k);
/** Data only, bounded and finite. Imported saves never supply functions or object prototypes. */
export function checkSaveData(v,depth=0,budget={n:0}){
 if(++budget.n>50000||depth>20)throw Error('Слишком сложное сохранение');
 if(v===null||typeof v==='boolean')return;
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('Повреждённые числа в сохранении');return;}
 if(typeof v==='string'){if(v.length>20000)throw Error('Слишком длинное поле');return;}
 if(typeof v!=='object'||(!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype))throw Error('Недопустимые данные сохранения');
 for(const k of Object.keys(v)){if(!safeKey(k))throw Error('Недопустимое поле сохранения');checkSaveData(v[k],depth+1,budget);}
}
async function digest(text){const bytes=new TextEncoder().encode(text);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');}
export class SaveStore{
 constructor(storage=null){this.storage=storage||{getItem:key=>globalThis.localStorage.getItem(key),setItem:(key,value)=>globalThis.localStorage.setItem(key,value)};this.revision=0;}
 key(slot){if(!['manual','auto','previous'].includes(slot))throw Error('Неизвестный слот');return PREFIX+slot;}
 async encode(payload){checkSaveData(payload);const body=JSON.stringify(payload);if(body.length>MAX_BYTES)throw Error('Сохранение слишком большое');return JSON.stringify({format:'aurora-save',schema:1,sha256:await digest(body),body});}
 async decode(text){if(typeof text!=='string'||text.length>MAX_BYTES+2000)throw Error('Неверный размер сохранения');let envelope;try{envelope=JSON.parse(text);}catch{throw Error('Файл сохранения повреждён');}if(envelope?.format!=='aurora-save'||envelope.schema!==1||typeof envelope.body!=='string'||await digest(envelope.body)!==envelope.sha256)throw Error('Формат или контрольная сумма сохранения не совпадает');const data=JSON.parse(envelope.body);checkSaveData(data);return data;}
 async read(slot){const text=this.storage.getItem(this.key(slot));if(!text)throw Error('В этом слоте нет сохранения');return this.decode(text);}
 async inspect(slot){const key=this.key(slot);let text;try{text=this.storage.getItem(key);}catch(error){return{state:'unavailable',message:error.message};}if(text===null)return{state:'empty'};try{return{state:'readable',payload:await this.decode(text)};}catch(error){return{state:'corrupt',message:error.message};}}
 has(slot){try{return this.storage.getItem(this.key(slot))!==null;}catch{return false;}}
 async write(slot,payload,{validatePrevious}={}){if(validatePrevious!==undefined&&typeof validatePrevious!=='function')throw Error('Неверная проверка резервной копии');const text=await this.encode(payload);const key=this.key(slot),old=this.storage.getItem(key);if(old){let valid=false;try{const data=await this.decode(old);validatePrevious?.(data);valid=true;}catch{/* Retain the last good previous slot if the old checkpoint is corrupt or incompatible. */}if(valid){this.storage.setItem(this.key('previous'),old);this.revision++;}}
  // A localStorage replacement is atomic. Never clear the old slot to make room.
  this.storage.setItem(key,text);this.revision++;if(this.storage.getItem(key)!==text)throw Error('Запись сохранения не подтверждена');return payload;
 }
 async import(text){const payload=await this.decode(text);await this.write('manual',payload);return payload;}
}
