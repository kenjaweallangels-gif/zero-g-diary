/** Local language inference only. No game actions, web tools, cloud fallback or
 * automatic model download. The owned prototype runtime additionally hides GPUs. */
export class MikoLocalChat {
  constructor({endpoint,model,fetchImpl=globalThis.fetch,timeoutMs=120000}={}){
    const u=new URL(endpoint);
    if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.pathname!=='/api/chat'||u.username||u.password||u.search||u.hash||
      !/^[\w./:-]{1,160}$/.test(model)||/cloud/i.test(model)||typeof fetchImpl!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw new TypeError('Explicit loopback model endpoint required');
    this.endpoint=u.href;this.model=model;this.fetch=fetchImpl.bind(globalThis);this.timeoutMs=timeoutMs;
  }
  async complete(messages,{signal}={}){
    if(!Array.isArray(messages)||new TextEncoder().encode(JSON.stringify(messages)).byteLength>7000)throw Error('Контекст разговора слишком длинный');
    const res=await this.fetch(this.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(this.timeoutMs)]):AbortSignal.timeout(this.timeoutMs),
      body:JSON.stringify({model:this.model,messages,stream:false,think:false,keep_alive:0,options:{num_gpu:0,num_thread:2,num_ctx:8192,num_predict:384,temperature:0.55}})});
    if(!res.ok)throw Error('Локальная модель недоступна: HTTP '+res.status);
    const reader=res.body.getReader(),chunks=[];let bytes=0;
    try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>131072)throw Error('Слишком большой ответ локальной модели');chunks.push(value);}}finally{await reader.cancel();}
    const joined=new Uint8Array(bytes);let offset=0;for(const b of chunks){joined.set(b,offset);offset+=b.byteLength;}
    const data=JSON.parse(new TextDecoder().decode(joined)),text=data.message?.content;
    if(data.error||data.done!==true||data.message?.role!=='assistant'||data.message?.tool_calls?.length||data.done_reason==='length'||typeof text!=='string'||!text.trim()||text.length>6000||/<\/?think>/i.test(text))throw Error('Локальная модель вернула неполный или неподдерживаемый ответ');
    return{text:text.trim(),model:data.model||this.model,evalCount:data.eval_count??null,totalDurationNs:data.total_duration??null};
  }
}
