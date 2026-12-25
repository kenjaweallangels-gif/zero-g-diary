const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max;
export function publicSourceUrl(value){
  try{const u=new URL(value),h=u.hostname.toLowerCase();return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!/^\d|:/.test(h)&&h.includes('.')&&!h.endsWith('.local')&&!h.endsWith('.localhost')&&h!=='localhost'?u.href:null;}catch{return null;}
}
const stop=new Set('что как почему зачем где когда какой какая какие это без после перед уже еще лишь только тоже просто очень хочу люблю давай мне меня тебе тебя нам нас про для или при есть будет можно расскажи объясни пожалуйста сегодня the and why how what does about tell please today'.split(' '));
// Small deterministic lexical normalizer, not translation or a semantic model.
const stem=w=>/[а-яё]/u.test(w)?w.replace(/(иями|ями|ами|ого|ему|ому|ыми|ими|иях|ах|ях|ов|ев|ей|ий|ый|ая|яя|ое|ее|ые|ие|ой|ам|ям|ом|ем|ую|юю|а|я|у|ю|ы|и|е|о)$/u,''):w.length>4?w.replace(/s$/u,''):w;
const tokens=s=>[...new Set((s.toLocaleLowerCase().replaceAll('ё','е').match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(w=>!stop.has(w)).map(stem))];
/** Bounded excerpt index, not complete encyclopaedic knowledge. Search callbacks
 * receive only the explicitly approved query, never conversation or memory. */
export class MikoKnowledge {
  #records=[];#search;
  constructor({records=[],search=null}={}){if(search!==null&&typeof search!=='function')throw TypeError('Search callback required');this.#search=search;this.replace(records);}
  replace(records){
    if(!Array.isArray(records)||records.length>200)throw RangeError('At most200 excerpts');
    const next=[],urls=new Set();for(const r of records){const url=publicSourceUrl(r.url),retrieved=Date.parse(r.retrievedAt),published=r.publishedAt===null?null:Date.parse(r.publishedAt),keywords=r.keywords??[],kind=r.kind??'excerpt';
      if(!url||!text(r.title,200)||!text(r.content,1800)||!Number.isFinite(retrieved)||published!==null&&!Number.isFinite(published)||urls.has(url)||!['excerpt','reference','news'].includes(kind)||!Array.isArray(keywords)||keywords.length>24||keywords.some(k=>!text(k,48)))throw TypeError('Dated source URL/title/excerpt and bounded metadata required');
      const record=Object.freeze({url,title:r.title,content:r.content,kind,retrievedAt:new Date(retrieved).toISOString(),publishedAt:published===null?null:new Date(published).toISOString()});
      urls.add(url);next.push({record,title:new Set(tokens(r.title)),body:new Set(tokens(r.content)),keywords:new Set(tokens(keywords.join(' ')))});}
    this.#records=next;
  }
  async select(query,{nowMs=Date.now(),current=false,online=false,searchQuery=null,signal}={}){
    if(!text(query,2000)||!Number.isFinite(nowMs))throw TypeError('Bounded query and wall time required');
    let records=this.#records,searchStatus='not-requested';
    if(online&&searchQuery!==null){
      if(!text(searchQuery,200))throw TypeError('Explicit short public search query required');
      if(!this.#search)searchStatus='not-configured';
      else{const found=await this.#search(searchQuery,{signal});const temporary=new MikoKnowledge({records:found});records=temporary.#records;searchStatus='completed';}
    }
    const wanted=tokens(query),fresh=r=>{const age=nowMs-Date.parse(r.retrievedAt),published=nowMs-Date.parse(r.publishedAt);return r.kind!=='reference'&&age>=0&&age<=86400000&&published>=0&&published<=7*86400000;};
    const selected=records.filter(({record:r})=>Date.parse(r.retrievedAt)<=nowMs&&(!current||fresh(r))).map(r=>({r:r.record,score:wanted.reduce((s,w)=>s+3*r.title.has(w)+4*r.keywords.has(w)+r.body.has(w),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).filter((x,i,ranked)=>x.score>=ranked[0].score*.25).slice(0,3).map(({r},i)=>({...r,id:'S'+(i+1)}));
    return{records:selected,searchStatus,currentEvidenceAvailable:current&&selected.length>0,completeness:'bounded-excerpts-only'};
  }
}
