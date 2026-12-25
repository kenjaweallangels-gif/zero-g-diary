import * as THREE from 'three';
import { clearGlass } from '../../core/Materials.js';
import { MICRO_VERT, MICRO_POSITION, MICRO_FRAG, MICRO_APPLY, MICRO_OCCLUSION, microUniforms, surfaceMetadata } from '../../core/SurfaceMicroDetail.js';
import { LIGHT_OCCLUSION_GLSL, lightOcclusionUniforms } from './InteriorLightOcclusion.js';
import {loadCachedRoomReflection} from './CachedRoomReflection.js';

/**
 * Interior materials and shader patches.
 *
 * GPU presets: MeshStandardMaterial with vertex colours (baked AO / light falloff) lit by
 *  - an interior environment map (PMREM of a small procedural "module" room: white panels, LED strips),
 *  - up to two interior point lights (moved to the camera's compartment by StationInterior),
 *  - the Sun only where the ray from the fragment towards the Sun leaves through one of the compartment's
 *    windows (analytic test against window discs / strips / the ring's window bands, see interiorSun()).
 *  Earthshine (hemisphere), ambient and spot lights (exterior floodlights, helmet lamp) are removed, and the
 *  sun shadow map is not sampled (the hull would shadow everything inside).
 * 'lite' preset: unlit MeshBasicMaterial with the full lighting baked into the vertex colours.
 *
 * Exterior carving: every exterior near-scene material discards fragments inside the active interior
 * volumes (truncated cones / boxes in world space), so the parts of the hull model that poke into the
 * cabins (cone caps, closed hatch discs, node stubs, window glow discs, the truss through the ring hub)
 * disappear while the hull around them stays. Volumes are set per frame by StationInterior.
 */

export const MAX_WINDOWS = 6;
const ctxTex = (ctx) => ctx.textures?.glassScratches?.() || null;
// A view down several connected modules needs more than 30 distinct shell/window cuts.
// Twelve silently left distant end caps intact until the camera changed compartments.
// Allocate once for the complete current station; the shader loops only over the active count.
export const MAX_CARVE = 64;
export const INTERIOR_LAYER = 4;

/** Keep the analytic shape branch out of unrelated rooms' pixel programs.
 * Callback/key wrapping survives the app's instanced/plain material cloning. */
export function enableCylinderLightShadows(material){
  if(!material?.isMeshStandardMaterial||!material.userData.interior||material.userData.cylinderLightShadows)return;
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey;
  material.onBeforeCompile=function(shader,renderer){compile.call(this,shader,renderer);shader.fragmentShader='#define INTERIOR_CYLINDER_SHADOW\n'+shader.fragmentShader;};
  material.customProgramCacheKey=function(){return key.call(this)+'|cylinderLight1';};
  material.userData.cylinderLightShadows=true;material.needsUpdate=true;
}

const SUN_GLSL = /* glsl */`
uniform vec3 uSunW;
uniform vec4 uWinA[${MAX_WINDOWS}];
uniform vec4 uWinB[${MAX_WINDOWS}];
uniform vec4 uWinN[${MAX_WINDOWS}];
uniform vec2 uWinRange[${MAX_WINDOWS}];
uniform int uWinCount;
uniform vec4 uCoverA[${MAX_WINDOWS}];
uniform vec4 uCoverB[${MAX_WINDOWS}];
uniform vec4 uCoverC[${MAX_WINDOWS}];
uniform int uCoverCount;
varying vec3 vIntW;
float interiorSun() {
  #ifdef INTERIOR_SOLAR_BOXES
  if(interiorSolarBoxesOcclude(vIntW,uSunW,1e20))return 0.0;
  #endif
  // Actual opaque sheet boxes, including every intermediate roller position.
  for(int j=0;j<${MAX_WINDOWS};j++){
    if(j>=uCoverCount)break;
    vec3 x=uCoverB[j].xyz,y=uCoverC[j].xyz,z=cross(x,y),d=vIntW-uCoverA[j].xyz;
    vec3 ro=vec3(dot(d,x),dot(d,y),dot(d,z));
    vec3 rd=vec3(dot(uSunW,x),dot(uSunW,y),dot(uSunW,z));
    vec3 inv=vec3(rd.x<0.0?-1.0:1.0,rd.y<0.0?-1.0:1.0,rd.z<0.0?-1.0:1.0)/max(abs(rd),vec3(1e-8));
    vec3 halfSize=vec3(uCoverA[j].w,uCoverB[j].w,uCoverC[j].w);
    vec3 a=(-halfSize-ro)*inv,b=(halfSize-ro)*inv,lo=min(a,b),hi=max(a,b);
    if(min(hi.x,min(hi.y,hi.z))>max(1e-5,max(lo.x,max(lo.y,lo.z))))return 0.0;
  }
  float m = 0.0;
  for (int i = 0; i < ${MAX_WINDOWS}; i++) {
    if (i >= uWinCount) break;
    vec3 n = uWinN[i].xyz;
    if(uWinN[i].w>1.5){
      // The convex slot channel includes the entire faceted wall's radial range.
      // Rejecting a grazing ray here is conservative; no rounded end caps are invented.
      vec3 origin=vIntW,direction=uSunW;
      #ifdef INTERIOR_SOLAR_BOXES
      origin=(uSolarWorldToStation*vec4(origin,1.0)).xyz;
      direction=mat3(uSolarWorldToStation)*direction;
      #endif
      vec3 axis=uWinB[i].xyz,ro=origin-uWinA[i].xyz;
      vec3 p=ro-axis*dot(ro,axis),d=direction-axis*dot(direction,axis);
      float qa=dot(d,d),qb=dot(p,d);bool clear=qa>1e-10;
      for(int side=0;side<2;side++){
        float radius=side==0?uWinRange[i].x:uWinA[i].w;
        float disc=qb*qb-qa*(dot(p,p)-radius*radius);
        float t=(-qb+sqrt(max(disc,0.0)))/max(qa,1e-10);
        vec3 h=ro+t*direction;
        float radial=dot(h,n),across=dot(h,cross(axis,n));
        clear=clear&&disc>=0.0&&t>=0.0&&radial>0.0
          &&abs(across)<=radial*uWinRange[i].y&&abs(dot(h,axis))<=uWinB[i].w;
      }
      if(clear)m=1.0;
      continue;
    }
    float dn = dot(uSunW, n);
    if (dn <= 0.02) continue;
    vec3 a = uWinA[i].xyz;
    float t = dot(a - vIntW, n) / dn;
    if (t < 0.0) continue;
    vec3 h = vIntW + t * uSunW;
    if (uWinN[i].w > 0.5) {
      // ring window band: plane x = a.x, radial band [uWinA.w, uWinB.x] around the ring axis (y = z = 0 world)
      float rho = length(h.yz);
      float s = uWinB[i].w;
      m = max(m, smoothstep(uWinA[i].w - s, uWinA[i].w + s, rho) * (1.0 - smoothstep(uWinB[i].x - s, uWinB[i].x + s, rho)));
    } else {
      vec3 ab = uWinB[i].xyz - a;
      float sp = clamp(dot(h - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float d = length(h - (a + ab * sp));
      m = max(m, 1.0 - smoothstep(uWinA[i].w - uWinB[i].w, uWinA[i].w + uWinB[i].w, d));
    }
  }
  return m;
}
`;

let _patchedLights = null;
function patchedLightsBegin() {
  if (_patchedLights) return _patchedLights;
  let s = THREE.ShaderChunk.lights_fragment_begin;
  const rep = (a, b) => { if (!s.includes(a)) console.warn('[interior] shader chunk changed, patch skipped:', a); s = s.replace(a, b); };
  rep('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= interiorSun();');
  rep('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= interiorPointVisibility(pointLight.position);');
  rep('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= 0.0;');
  rep('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = vec3( 0.0 );');
  rep('irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );', 'irradiance += vec3( 0.0 );');
  _patchedLights = s;
  return s;
}

const WORLD_VARYING = '\n{ vec4 iw = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n  iw = instanceMatrix * iw;\n#endif\n  vIntW = ( modelMatrix * iw ).xyz; }\n';

/** Uniform block for one compartment's windows. */
export function windowUniforms(sunW) {
  return {
    uSunW: { value: sunW },
    uWinA: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Vector4()) },
    uWinB: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Vector4()) },
    uWinN: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Vector4()) },
    uWinRange:{value:Array.from({length:MAX_WINDOWS},()=>new THREE.Vector2())},
    uWinCount: { value: 0 },
    uCoverA: { value: Array.from({length:MAX_WINDOWS},()=>new THREE.Vector4()) },
    uCoverB: { value: Array.from({length:MAX_WINDOWS},()=>new THREE.Vector4()) },
    uCoverC: { value: Array.from({length:MAX_WINDOWS},()=>new THREE.Vector4()) },
    uCoverCount: {value:0},
  };
}

const coverX=new THREE.Vector3(),coverY=new THREE.Vector3();
export function setWindowCovers(U,rows){
  if(rows.length>MAX_WINDOWS)throw new RangeError('Window cover uniform capacity exceeded');
  for(let i=0;i<rows.length;i++){
    const c=rows[i].solid||rows[i];coverX.set(1,0,0).applyQuaternion(c.quaternion);coverY.set(0,1,0).applyQuaternion(c.quaternion);
    U.uCoverA.value[i].set(c.center.x,c.center.y,c.center.z,c.halfSize.x);
    U.uCoverB.value[i].set(coverX.x,coverX.y,coverX.z,c.halfSize.y);
    U.uCoverC.value[i].set(coverY.x,coverY.y,coverY.z,c.halfSize.z);
  }
  U.uCoverCount.value=rows.length;
}

/**
 * Fill window uniforms. windows: [{type:'disc', c, n, r} | {type:'strip', a, b, n, r} | {type:'band', x, n, r0, r1}]
 * (world frame; outward normal n).
 */
export function setWindows(U, windows) {
  let i = 0;
  for (const w of windows) {
    if (i >= MAX_WINDOWS) break;
    if(w.solarChannel){
      const c=w.solarChannel;
      U.uWinA.value[i].set(c.centre.x,c.centre.y,c.centre.z,c.outerRadius);
      U.uWinB.value[i].set(c.axis.x,c.axis.y,c.axis.z,c.halfLength);
      U.uWinN.value[i].set(c.normal.x,c.normal.y,c.normal.z,2);
      U.uWinRange.value[i].set(c.innerRadius,c.tanHalfAngle);
    } else if (w.type === 'band') {
      U.uWinA.value[i].set(w.x, 0, 0, w.r0); U.uWinB.value[i].set(w.r1, 0, 0, 0.04); U.uWinN.value[i].set(w.n.x, w.n.y, w.n.z, 1);
    } else {
      const a = w.a || w.c, b = w.b || w.c;
      U.uWinA.value[i].set(a.x, a.y, a.z, w.r * 0.92); U.uWinB.value[i].set(b.x, b.y, b.z, w.r * 0.1); U.uWinN.value[i].set(w.n.x, w.n.y, w.n.z, 0);
    }
    i++;
  }
  U.uWinCount.value = i;
}

/**
 * Micro surface detail for the atlas-mapped interior parts: a tiling detail normal / roughness set (baked
 * source maps: orange-peel plastic, brushed metal) applied tri-planar in object space (zone-local, so it stays put on
 * the rotating ring), ~0.45 m tiles. The perturbation is mapped to view space through the object axes.
 */
const DETAIL_VERT = `
varying vec3 vIntL;
varying vec3 vIntN;
varying vec3 vIntAx;
varying vec3 vIntAy;
varying vec3 vIntAz;
`;
const DETAIL_FRAG = `
uniform sampler2D uDetN;
uniform sampler2D uDetR;
uniform vec3 uDetS;
varying vec3 vIntL;
varying vec3 vIntN;
varying vec3 vIntAx;
varying vec3 vIntAy;
varying vec3 vIntAz;
`;
const DETAIL_APPLY = `
{
  vec3 on = normalize( vIntN );
  vec3 bw = pow( abs( on ), vec3( 4.0 ) ); bw /= ( bw.x + bw.y + bw.z + 1e-5 );
  vec3 p = vIntL * uDetS.x;
  vec2 tx = texture2D( uDetN, p.zy ).xy * 2.0 - 1.0;
  vec2 ty = texture2D( uDetN, p.xz ).xy * 2.0 - 1.0;
  vec2 tz = texture2D( uDetN, p.xy ).xy * 2.0 - 1.0;
  vec3 d = vec3( 0.0, tx.y, tx.x ) * bw.x + vec3( ty.x, 0.0, ty.y ) * bw.y + vec3( tz.x, tz.y, 0.0 ) * bw.z;
  d -= on * dot( d, on );
  normal = normalize( normal + ( vIntAx * d.x + vIntAy * d.y + vIntAz * d.z ) * uDetS.y );
  float rr = texture2D( uDetR, p.zy ).g * bw.x + texture2D( uDetR, p.xz ).g * bw.y + texture2D( uDetR, p.xy ).g * bw.z;
  roughnessFactor = clamp( roughnessFactor * mix( 1.0, 0.45 + 1.1 * rr, uDetS.z ), 0.04, 1.0 );
}
`;

// MeshWriter's opt-in RGBA stores cavity in A. Preserve material opacity and direct-light response.
// The existing RGB geometry path and separately authored assemblies keep their usual colour semantics.
const VERTEX_CAVITY_COLOR = /* glsl */`
#ifdef USE_COLOR_ALPHA
  diffuseColor.rgb *= vColor.rgb;
#else
  #include <color_fragment>
#endif
`;
const VERTEX_CAVITY_INDIRECT = /* glsl */`
#ifdef USE_COLOR_ALPHA
  float vertexCavity = clamp(vColor.a, 0.0, 1.0);
  reflectedLight.indirectDiffuse *= vertexCavity;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= vertexCavity;
  #endif
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= vertexCavity;
  #endif
  #if defined(USE_ENVMAP) && defined(STANDARD)
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), vertexCavity, material.roughness);
  #endif
#endif
`;

function patchInterior(mat, U, detail = null, plainZeroUv = false, vertexCavity = false) {
  const packed = detail?.family;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    let vs = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIntW;' + (packed ? MICRO_VERT : detail ? DETAIL_VERT : '')).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + WORLD_VARYING);
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SUN_GLSL + LIGHT_OCCLUSION_GLSL + (packed ? MICRO_FRAG : detail ? DETAIL_FRAG : '')).replace('#include <lights_fragment_begin>', patchedLightsBegin());
    if (vertexCavity) fs = fs.replace('#include <color_fragment>', VERTEX_CAVITY_COLOR)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + VERTEX_CAVITY_INDIRECT);
    if (plainZeroUv) fs = fs.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        if (dot(vMapUv, vMapUv) > 1e-10) {
          #include <map_fragment>
        }
      #endif
    `);
    if (packed) {
      Object.assign(sh.uniforms, microUniforms(detail));
      vs = vs.replace('#include <project_vertex>', MICRO_POSITION + '\n#include <project_vertex>');
      fs = fs.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MICRO_APPLY)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + MICRO_OCCLUSION);
    } else if (detail) {
      sh.uniforms.uDetN = { value: detail.n }; sh.uniforms.uDetR = { value: detail.r }; sh.uniforms.uDetS = { value: detail.s };
      vs = vs.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvIntL = transformed; vIntN = objectNormal; vIntAx = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) ); vIntAy = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) ); vIntAz = normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) );');
      fs = fs.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + DETAIL_APPLY);
    }
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => (packed ? 'interiorLit4micro' : detail ? 'interiorLit2d' : 'interiorLit2') + '|pointOcclusion3|windowCovers1' + (plainZeroUv ? '|plainZeroUv' : '') + (vertexCavity ? '|vertexCavity1' : '');
  mat.userData.interior = true;
  if (packed) mat.userData.surfaceDetail = surfaceMetadata(detail);
  return mat;
}

/** Interior environment map: PMREM of a tiny procedural module (white walls, bright LED strips, darker deck). */
export function makeInteriorEnv(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.32, 0.31), side: THREE.BackSide }));
  scene.add(room);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(4, 12).rotateX(-Math.PI / 2).translate(0, -1.99, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.16, 0.17) }));
  scene.add(deck);
  const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 5.3, 5.0) });
  for (const sx of [-1, 1]) for (let z = -5; z <= 5; z += 2.5) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.7), stripMat);
    s.position.set(sx * 1.6, 1.6, z); s.rotation.set(Math.PI / 2, sx * 0.6, 0);
    scene.add(s);
  }
  // equipment clutter: a few darker and coloured blocks so reflections are not uniform
  const blockMat = [new THREE.MeshBasicMaterial({ color: 0x2a2c30 }), new THREE.MeshBasicMaterial({ color: 0x4a5a70 }), new THREE.MeshBasicMaterial({ color: 0x6a6860 })];
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), blockMat[i % 3]);
    const side = i % 4;
    b.position.set(side === 0 ? 1.9 : side === 1 ? -1.9 : (i % 3 - 1) * 1.2, side === 2 ? 1.9 : side === 3 ? -1.9 : (i % 3 - 1) * 1.1, -5 + i * 1.1);
    scene.add(b);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.035);
  pm.dispose();
  scene.traverse((o) => { o.geometry?.dispose?.(); });
  return rt.texture;
}

/**
 * Material set for one compartment (GPU) or the shared unlit set ('lite').
 * Kinds: equip (atlas), paint, metal, glow (unlit emissive colour), glass, plant (double-sided), screen.
 */
export class InteriorMaterials {
  constructor(ctx, atlas, lite) {
    this.ctx = ctx;
    this.lite = lite;
    this.atlas = atlas;
    this.sunW = new THREE.Vector3(0, 1, 0);
    this.env = lite ? null : makeInteriorEnv(ctx.renderer);
    this.roomEnvironments = new Map();
    // Tiling micro-detail sets (provenance in CREDITS; see bake_station_textures.py); null on lite.
    this.microPlastic = lite ? null : ctx.textures?.surfaceDetail?.('paint') || null;
    this.microMetal = lite ? null : ctx.textures?.surfaceDetail?.('metal') || null;
    this.microCloth = lite ? null : ctx.textures?.surfaceDetail?.('upholstery') || null;
    this.microFineCloth = lite ? null : ctx.textures?.surfaceDetail?.('finecloth') || null;
    this.microRubber = lite ? null : ctx.textures?.surfaceDetail?.('rubber') || null;
    this.microFoil = lite ? null : ctx.textures?.surfaceDetail?.('foil') || null;
    this.detailPlastic = lite || this.microPlastic ? null : ctx.textures?.pbr?.('int_plastic', { repeat: 1 }) || null;
    this.detailMetal = lite || this.microMetal ? null : ctx.textures?.pbr?.('metal_brushed', { repeat: 1 }) || null;
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, name: 'int:glow' });
    this.glow.userData.interior = true;
    this.glassLite = null;
    this._liteSet = null;
    this.sets = [];
    this.lightOcclusion = lightOcclusionUniforms();
  }

  /** New material set with its own window uniforms (GPU) — or the shared unlit set ('lite'). */
  makeSet(windows = [], environmentFrame = null) {
    if (this.lite) return this._lite();
    const U = windowUniforms(this.sunW);
    Object.assign(U,this.lightOcclusion);
    setWindows(U, windows);
    const env = this.roomEnvironments.get(environmentFrame?.name)?.texture || this.env, A = this.atlas;
    const std = (name, o, det = null) => {
      const Material=['cloth','clothFine','metal','label'].includes(name)?THREE.MeshPhysicalMaterial:THREE.MeshStandardMaterial;
      const material=patchInterior(new Material({ name: `int:${name}`, vertexColors: true, envMap: env, envMapIntensity: 1.0, ...o }), U, det, ['cloth','clothFine','rubber','foil'].includes(name), true);
      return environmentFrame?.bind(material)||material;
    };
    const dp = this.detailPlastic, dm = this.detailMetal;
    const set = {
      U,
      equip: std('equip', { map: A.map, emissiveMap: A.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.72, metalness: 0.04 }, this.microPlastic || dp && { n: dp.normalMap, r: dp.ormMap, s: new THREE.Vector3(2.2, 0.35, 0.8) }),
      paint: std('paint', { roughness: 0.62, metalness: 0 }, this.microPlastic || dp && { n: dp.normalMap, r: dp.ormMap, s: new THREE.Vector3(2.2, 0.45, 1.0) }),
      metal: std('metal', { roughness: 0.34, metalness: 1, anisotropy:this.microMetal?.family ? .35 : 0, envMapIntensity: 1.0 }, this.microMetal || dm && { n: dm.normalMap, r: dm.ormMap, s: new THREE.Vector3(1.6, 0.5, 1.0) }),
      cloth: std('cloth', { map: A.map, roughness: 0.88, metalness: 0, sheen:.25, sheenRoughness:.9, sheenColor:0xb3b5af, envMapIntensity: .65 }, this.microCloth),
      clothFine: std('clothFine', { map: A.map, roughness: 0.88, metalness: 0, sheen:.25, sheenRoughness:.9, sheenColor:0xb3b5af, envMapIntensity: .65 }, this.microFineCloth),
      label: std('label',{map:A.map,roughness:.82,metalness:0,clearcoat:1,clearcoatRoughness:.25,envMapIntensity:.65}),
      rubber: std('rubber', { map: A.map, roughness: 0.88, metalness: 0.0, envMapIntensity: .5 }, this.microRubber),
      foil: std('foil', { map: A.map, roughness: 0.42, metalness: 0.94, envMapIntensity: 1.1 }, this.microFoil),
      placard: std('placard', { map: A.servicePlacards?.map || A.map, roughness: 0.70, metalness: 0.0 }),
      plant: std('plant', { roughness: 0.7, metalness: 0.0, side: THREE.DoubleSide }),
      // optically clear panes (reflection + Fresnel only, no haze): see core/Materials.js clearGlass
      glass: clearGlass({ name: 'int:glass', roughnessMap: ctxTex(this.ctx), absorb: 0.02, tint: 0x0a110f, envMap: env, envMapIntensity: 1.0 }),
      glow: this.glow,
    };
    set.glass.forceSinglePass = true;
    set.glass.userData.interior = true;
    environmentFrame?.bind(set.glass);set.environmentFrame=environmentFrame;
    this.sets.push(set);
    return set;
  }

  /** Add room lighting/window occlusion to a separately authored PBR assembly without losing its finish. */
  bindAssemblyMaterial(material, set) {
    if (this.lite || !set.U || !material.isMeshStandardMaterial) return;
    const finish = material.onBeforeCompile, finishKey = material.customProgramCacheKey;
    const hasFinish = finish !== THREE.Material.prototype.onBeforeCompile;
    const key = hasFinish ? finishKey.call(material) : '';
    patchInterior(material, set.U);
    const lighting = material.onBeforeCompile, lightingKey = material.customProgramCacheKey();
    material.onBeforeCompile = function(shader, renderer) {
      lighting.call(this, shader, renderer);
      if (hasFinish) finish.call(this, shader, renderer);
    };
    material.customProgramCacheKey = () => `${lightingKey}|assembly|${key}`;
    material.envMap = set.paint?.envMap || this.env;
    material.envMapIntensity = .8;
    set.environmentFrame?.bind(material);
    material.needsUpdate = true;
  }

  _lite() {
    if (this._liteSet) return this._liteSet;
    const A = this.atlas;
    const basic = (name, o) => { const m = new THREE.MeshBasicMaterial({ name: `int:${name}`, vertexColors: true, ...o }); m.userData.interior = true; return m; };
    this._liteSet = {
      U: null,
      equip: basic('equip', { map: A.map }),
      paint: basic('paint', {}),
      metal: basic('metal', {}),
      cloth: basic('cloth', { map: A.map }),
      clothFine: basic('clothFine', { map: A.map }),
      label: basic('label',{map:A.map}),
      rubber: basic('rubber', { map: A.map }),
      foil: basic('foil', { map: A.map }),
      placard: basic('placard', { map: A.servicePlacards?.map || A.map }),
      plant: basic('plant', { side: THREE.DoubleSide }),
      glass: basic('glass', { color: 0x9db6c8, transparent: true, opacity: 0.12, depthWrite: false }),
      glow: this.glow,
    };
    this._liteSet.glass.forceSinglePass = true;
    return this._liteSet;
  }

  update(sunDir) { this.sunW.copy(sunDir); }

  /** Awaited before room sets/assembly variants are made; failures preserve the existing fallback. */
  async loadRoomEnvironment(room,url){
    if(this.lite)return false;
    try{
      const entry=await loadCachedRoomReflection(url);
      if(entry.manifest.room!==room){entry.texture.dispose();throw new Error('Cached reflection room mismatch');}
      this.roomEnvironments.get(room)?.texture.dispose();this.roomEnvironments.set(room,entry);return true;
    }catch(error){console.warn(`[interior] cached reflection ${room} unavailable: ${error.message}`);return false;}
  }
  disposeRoomEnvironments(){for(const entry of this.roomEnvironments.values())entry.texture.dispose();this.roomEnvironments.clear();}

  /**
   * 'lite': inside a compartment other than the cupola the far scene (Earth, sky) is not drawn, so the window
   * glass turns into an opaque bright haze instead of showing the black clear colour.
   */
  setLiteHaze(on) {
    const g = this._liteSet?.glass;
    if (!g || g.userData.haze === on) return;
    g.userData.haze = on;
    if (on) { g.color.setRGB(4.6, 5.6, 6.4); g.opacity = 0.92; } else { g.color.set(0x9db6c8); g.opacity = 0.12; }
  }
}

// ------------------------------------------------------------------------------------------ carving

const CARVE_GLSL = /* glsl */`
uniform vec4 uCarveA[${MAX_CARVE}];
uniform vec4 uCarveB[${MAX_CARVE}];
uniform vec4 uCarveC[${MAX_CARVE}];
uniform int uCarveCount;
uniform mat4 uCarveWorldToLocal;
varying vec3 vCarveW;
bool carved(vec3 worldPoint) {
  vec3 p=(uCarveWorldToLocal*vec4(worldPoint,1.0)).xyz;
  for (int i = 0; i < ${MAX_CARVE}; i++) {
    if (i >= uCarveCount) break;
    vec4 A = uCarveA[i], B = uCarveB[i], C = uCarveC[i];
    if (C.w > 5.0) {
      // oriented box: centre A.xyz, half x = A.w, axis x = B.xyz, half y = B.w, axis y = C.xyz, half z = C.w - 10
      vec3 d = p - A.xyz;
      vec3 ax = B.xyz, ay = C.xyz, az = cross(ax, ay);
      if (abs(dot(d, ax)) < A.w && abs(dot(d, ay)) < B.w && abs(dot(d, az)) < C.w - 10.0) return true;
    } else if (C.w > 1.5) {
      // torus about the world X axis through A.xyz: major radius A.w, minor radius B.x, x range +-B.y
      vec3 d = p - A.xyz;
      float q = length(d.yz) - A.w;
      if (q * q + d.x * d.x < B.x * B.x) return true;
    } else {
      vec3 ab = B.xyz - A.xyz;
      float L2 = dot(ab, ab);
      float t = dot(p - A.xyz, ab) / L2;
      if (t > 0.0 && t < 1.0) {
        float r = mix(A.w, B.w, t);
        vec3 q = p - (A.xyz + ab * t);
        if (dot(q, q) < r * r) return true;
      }
    }
  }
  return false;
}
`;

/** Shared carve uniforms (all exterior materials point at the same objects). */
export function carveUniforms() {
  return {
    uCarveA: { value: Array.from({ length: MAX_CARVE }, () => new THREE.Vector4()) },
    uCarveB: { value: Array.from({ length: MAX_CARVE }, () => new THREE.Vector4()) },
    uCarveC: { value: Array.from({ length: MAX_CARVE }, () => new THREE.Vector4()) },
    uCarveCount: { value: 0 },
    uCarveWorldToLocal: { value: new THREE.Matrix4() },
  };
}

/**
 * Patch one exterior material (built-in mesh materials only) to discard carved fragments. Chains an existing
 * onBeforeCompile / customProgramCacheKey.
 */
export function patchCarve(mat, U) {
  if (!mat || mat.userData.interior || mat.userData.carved) return false;
  if (!(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshBasicMaterial || mat.isMeshPhongMaterial)) return false;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  const hasPrev = prev !== THREE.Material.prototype.onBeforeCompile;
  mat.onBeforeCompile = function (sh, r) {
    if (hasPrev) prev.call(this, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCarveW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 cw = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n  cw = instanceMatrix * cw;\n#endif\n  vCarveW = ( modelMatrix * cw ).xyz; }\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CARVE_GLSL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif ( uCarveCount > 0 && carved( vCarveW ) ) discard;');
  };
  const prevKeyFn = prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey : null;
  mat.customProgramCacheKey = function () { return (prevKeyFn ? prevKeyFn.call(this) : '') + '|carveStation2'; };
  mat.userData.carved = true;
  mat.needsUpdate = true;
  return true;
}

/** Write volume i: truncated cone a -> b with radii ra, rb. */
export function packCone(U, i, a, b, ra, rb) {
  U.uCarveA.value[i].set(a.x, a.y, a.z, ra);
  U.uCarveB.value[i].set(b.x, b.y, b.z, rb);
  U.uCarveC.value[i].set(0, 0, 0, 0);
}

/** Write volume i: oriented box (centre, half sizes hx/hy/hz along unit axes ax/ay; az = ax x ay). */
export function packBox(U, i, c, ax, ay, hx, hy, hz) {
  U.uCarveA.value[i].set(c.x, c.y, c.z, hx);
  U.uCarveB.value[i].set(ax.x, ax.y, ax.z, hy);
  U.uCarveC.value[i].set(ay.x, ay.y, ay.z, hz + 10.0);   // w > 5 marks a box; the shader subtracts 10
}

/** Write volume i: torus about the world X axis through c (major radius R, minor radius r). */
export function packTorus(U, i, c, R, r) {
  U.uCarveA.value[i].set(c.x, c.y, c.z, R);
  U.uCarveB.value[i].set(r, 0, 0, 0);
  U.uCarveC.value[i].set(0, 0, 0, 2.0);
}
