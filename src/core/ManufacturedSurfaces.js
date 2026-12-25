import * as THREE from 'three';
import {patchSurfaceMicroDetail} from './SurfaceMicroDetail.js';

// Authored manufacturing finishes, not measured/certified flight samples. Scale is in metres.
// Anodising is approximated by a rough dielectric coating over a conductive substrate.
export const MANUFACTURED_FINISHES=Object.freeze({
 paint:{source:'coating',tile:.16,strength:.65,roughness:.40,roughnessMean:.75,cavity:0,metalness:0},
 plastic:{source:'plastic',tile:.064,strength:1,roughness:1,roughnessMean:.5,cavity:0,metalness:0,ior:1.49},
 metal:{source:'metal',tile:.12,strength:.60,roughness:.60,roughnessMean:.3186,cavity:.035,metalness:1,anisotropy:.35},
 anodised:{source:'metal',tile:.12,strength:.30,roughness:.45,roughnessMean:.3186,cavity:.025,metalness:1,clearcoat:.35,clearcoatRoughness:.43},
 cloth:{source:'upholstery',tile:.1152,strength:.85,roughness:.65,roughnessMean:.8147,cavity:.48,metalness:0,sheen:.35,sheenRoughness:.88},
 // Tight plain weave for soft containment, distinct from coarse seat upholstery and load-bearing tape.
 finecloth:{source:'finecloth',tile:.0112,strength:.65,roughness:.45,roughnessMean:.8264705882352941,cavity:.22,metalness:0,sheen:.25,sheenRoughness:.90},
 webbing:{source:'upholstery',tile:.0768,strength:.70,roughness:.50,roughnessMean:.8147,cavity:.35,metalness:0,sheen:.20,sheenRoughness:.90},
 foil:{source:'foil',tile:.80,strength:.45,roughness:.55,roughnessMean:.1869,cavity:.04,metalness:1},
 rubber:{source:'rubber',tile:.064,strength:1,roughness:1,roughnessMean:.5,cavity:0,metalness:0},
});

export function manufacturedSurface(ctx,name,{family='paint',profile=null,...options}={}){
 const finish=MANUFACTURED_FINISHES[family];if(!finish)throw new Error(`Unknown manufactured finish: ${family}`);
 const {source,tile,strength,roughness,roughnessMean,cavity,...response}=finish;
 const detail=ctx.textures?.surfaceDetail?.(source);
 // Explicit optical choices may refine a finish; a dielectric cannot inherit a metal fraction.
 const parameters={name,...response,...options,metalness:finish.metalness};
 if(!detail&&parameters.anisotropy>0)parameters.anisotropy=0;
 if(finish.sheen)parameters.sheenColor=new THREE.Color(options.sheenColor??options.color??0xffffff);
 const physical=parameters.sheen>0||parameters.anisotropy>0||parameters.clearcoat>0||family==='plastic';
 if(!physical)delete parameters.anisotropy;
 const material=new (physical?THREE.MeshPhysicalMaterial:THREE.MeshStandardMaterial)(parameters);
 if(detail)patchSurfaceMicroDetail(material,{...detail,family,profile:{tile,strength,roughness,roughnessMean,cavity,...profile},
  generator:source==='upholstery'?'tools/bake_observatory_weave.py':source==='coating'?'tools/bake_observatory_coating.py':detail.generator});
 material.userData.manufacturedFinish={family,scaleMeters:profile?.tile??tile,source,model:physical?'physical':'standard',
  response:{metalness:material.metalness,roughness:material.roughness,anisotropy:material.anisotropy||0,sheen:material.sheen||0,clearcoat:material.clearcoat||0}};
 return material;
}

/** Physical UVs on the curved lathe face; returned edges share rim UVs. */
export function metricLatheUV(geometry,{radius,angle=2*Math.PI,offset=0,tile=1.6}={}){
 const uv=geometry.attributes.uv,p=geometry.attributes.position;
 for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)*angle+offset)*radius/tile,p.getY(i)/tile);
 uv.needsUpdate=true;return geometry;
}
