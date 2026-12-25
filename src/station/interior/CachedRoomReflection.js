import * as T from 'three';

/** PMREM's already filtered CubeUV layout, without a runtime capture/filter pass.
 * Half-float data is linear radiance; it must never receive sRGB decoding or mip generation. */
export function roomReflectionTexture(data,{width,height,name='Cached room reflection'}={}){
 const size=height/4;
 if(!Number.isInteger(size)||size<16||size>512||(size&(size-1))||width!==3*Math.max(size,112)||!(data instanceof Uint16Array)||data.length!==width*height*4)throw new RangeError('Invalid bounded CubeUV half-float layout');
 const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
 texture.name=name;texture.mapping=T.CubeUVReflectionMapping;texture.colorSpace=T.LinearSRGBColorSpace;
 texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.flipY=false;texture.needsUpdate=true;
 return texture;
}

/** Local packaged asset only; errors leave the caller's existing environment untouched. */
export async function loadCachedRoomReflection(url,{fetcher=globalThis.fetch}={}){
 const manifestUrl=new URL(url,globalThis.location?.href),response=await fetcher(manifestUrl);
 if(!response.ok)throw new Error(`Room-reflection manifest unavailable: ${response.status}`);
 const manifest=await response.json();
 if(manifest.schema!=='aurora-room-cubeuv-v1'||manifest.format!=='rgba16f-le'||!/^[-a-zA-Z0-9_.]+$/.test(manifest.data)||!/^[a-f0-9]{64}$/.test(manifest.sha256))throw new Error('Unsupported room-reflection manifest');
 const size=manifest.height/4;if(!Number.isInteger(size)||size<16||size>512||(size&(size-1))||manifest.width!==3*Math.max(size,112)||manifest.bytes!==manifest.width*manifest.height*8)throw new Error('Invalid room-reflection bounds');
 const payload=await fetcher(new URL(manifest.data,manifestUrl));if(!payload.ok)throw new Error(`Room-reflection data unavailable: ${payload.status}`);
 const bytes=await payload.arrayBuffer();if(bytes.byteLength!==manifest.bytes)throw new Error('Truncated room-reflection data');
 const digest=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==manifest.sha256)throw new Error('Room-reflection checksum mismatch');
 const view=new DataView(bytes),data=new Uint16Array(bytes.byteLength/2);for(let i=0;i<data.length;i++)data[i]=view.getUint16(i*2,true);
 const texture=roomReflectionTexture(data,{width:manifest.width,height:manifest.height,name:`Room reflection: ${manifest.room}`});texture.userData.roomReflection={room:manifest.room,sha256:manifest.sha256,static:true,parallaxCorrected:false};
 return{texture,manifest};
}
