/** Development relay to the active ChatGPT session, serviced by its human/agent
 * tool turns. No provider key, hidden browser API or unattended model process. */
export class MikoSessionChat {
  constructor({base='/miko-session',fetchImpl=globalThis.fetch,consent=()=>false,timeoutMs=300000}={}){
    if(base!=='/miko-session'||typeof fetchImpl!=='function'||typeof consent!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>300000)throw TypeError('Same-origin session relay required');
    this.base=base;this.fetch=fetchImpl.bind(globalThis);this.consent=consent;this.timeoutMs=timeoutMs;
  }
  async complete(messages,{signal}={}){
    if(this.consent()!==true)throw Error('Подтверди отправку контекста в активную сессию ChatGPT');
    if(new TextEncoder().encode(JSON.stringify(messages)).byteLength>7000)throw Error('Контекст слишком длинный');
    const deadline=AbortSignal.timeout(this.timeoutMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;let id;
    try{
      const res=await this.fetch(this.base+'/requests',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Miko-Session-Consent':'1'},body:JSON.stringify({messages}),signal:combined});if(!res.ok)throw Error('Мост сессии недоступен');({id}=await res.json());if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Некорректный номер реплики');
      for(;;){
        if(combined.aborted)throw new DOMException('Cancelled','AbortError');
        const r=await this.fetch(this.base+'/requests/'+id,{credentials:'omit',signal:combined});if(!r.ok)throw Error('Реплика истекла или отменена');const data=await r.json();
        if(data.status==='answered'){if(typeof data.text!=='string'||!data.text.trim()||data.text.length>6000)throw Error('Некорректный ответ сессии');return{text:data.text,model:'ChatGPT active session (assisted relay)',evalCount:null,totalDurationNs:null};}
        if(data.status!=='pending')throw Error('Неизвестное состояние моста');
        await new Promise((resolve,reject)=>{const done=()=>{clearTimeout(timer);combined.removeEventListener('abort',abort);};const abort=()=>{done();reject(new DOMException('Cancelled','AbortError'));};const timer=setTimeout(()=>{done();resolve();},750);combined.addEventListener('abort',abort,{once:true});});
      }
    }finally{if(id)await this.fetch(this.base+'/requests/'+id,{method:'DELETE',credentials:'omit',signal:AbortSignal.timeout(3000)}).catch(()=>{});}
  }
}
