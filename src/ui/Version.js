/** Desktop metadata is authoritative; a source build is explicitly a development target. */
export async function resolveGameVersion(bridge=globalThis.orbitalDesktop,build=typeof __AURORA_BUILD_IDENTITY__==='undefined'?null:__AURORA_BUILD_IDENTITY__){
 if(bridge?.isDesktop){
  try{const info=await bridge.releaseInfo();if(!info||typeof info.displayVersion!=='string'||!info.displayVersion||typeof info.packageVersion!=='string')throw Error('Missing package identity');return {...info,text:`${info.displayVersion}${info.packaged?'':' · Разработка'}`};}
  catch{return {channel:'unknown',text:'Версия сборки недоступна'};}
 }
 return {...build,text:build?.displayVersion?`${build.displayVersion} · Разработка`:'Разработка · версия не определена'};
}
