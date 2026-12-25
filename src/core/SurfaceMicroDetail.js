import * as THREE from 'three';

// Tile size is a physical design scale, not a promise that a scan was measured in a laboratory.
export const SURFACE_PROFILES = Object.freeze({
  paint: { tile: 0.045, strength: 0.16, roughness: 0.55, roughnessMean:.5062, cavity: 0.035 },
  metal: { tile: 0.060, strength: 0.20, roughness: 0.45, roughnessMean:.3186, cavity: 0.025 },
  cloth: { tile: 0.080, strength: 0.32, roughness: 0.60, roughnessMean:.7983, cavity: 0.080 },
  upholstery: { tile:.1152, strength:.85, roughness:.65, roughnessMean:.8147, cavity:.48 },
  finecloth: { tile:.0112, strength:.65, roughness:.45, roughnessMean:.8264705882352941, cavity:.22 },
  foil: { tile: 0.240, strength: 0.18, roughness: 0.25, roughnessMean:.1869, cavity: 0.035 },
  rubber: { tile:.064, strength:1, roughness:1, roughnessMean:.5, cavity:0 },
  plastic: { tile:.064, strength:1, roughness:1, roughnessMean:.5, cavity:0 },
});

export const MICRO_VERT = /* glsl */`
#ifdef SURFACE_LOCAL_AXES
uniform mat3 uSurfaceAxes;
#endif
varying vec3 vMicroP;
varying vec3 vMicroN;
varying vec3 vMicroAx;
varying vec3 vMicroAy;
varying vec3 vMicroAz;
`;

export const MICRO_POSITION = /* glsl */`
{
  vec3 mp = transformed;
  vec3 mn = objectNormal;
  #ifdef USE_INSTANCING
    mat3 mi = mat3(instanceMatrix);
    mn /= vec3(dot(mi[0], mi[0]), dot(mi[1], mi[1]), dot(mi[2], mi[2]));
    mn = mi * mn;
    mp = (instanceMatrix * vec4(mp, 1.0)).xyz;
  #endif
  vec3 ms = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vMicroP = mp * ms;
  vMicroN = normalize(mn / max(ms, vec3(1e-6)));
  vMicroAx = normalize(modelViewMatrix[0].xyz);
  vMicroAy = normalize(modelViewMatrix[1].xyz);
  vMicroAz = normalize(modelViewMatrix[2].xyz);
  #ifdef SURFACE_LOCAL_AXES
    // Rotate projection coordinates and slope/anisotropy bases together, not just the highlight.
    vMicroP = transpose(uSurfaceAxes) * vMicroP;
    vMicroN = normalize(transpose(uSurfaceAxes) * vMicroN);
    mat3 surfaceViewAxes = mat3(vMicroAx, vMicroAy, vMicroAz) * uSurfaceAxes;
    vMicroAx = surfaceViewAxes[0];
    vMicroAy = surfaceViewAxes[1];
    vMicroAz = surfaceViewAxes[2];
  #endif
}
`;

export const MICRO_FRAG = /* glsl */`
uniform sampler2D uSurfaceMicro;
uniform vec4 uSurfaceScale;
uniform float uSurfaceRoughnessMean;
float surfaceMicroAO = 1.0;
varying vec3 vMicroP;
varying vec3 vMicroN;
varying vec3 vMicroAx;
varying vec3 vMicroAy;
varying vec3 vMicroAz;
`;

// One packed texture, three projections. Derivative-based mip selection prevents close weave aliasing.
export const MICRO_APPLY = /* glsl */`
{
  vec3 sp = vMicroP * uSurfaceScale.x;
  vec3 pdx = dFdx(sp), pdy = dFdy(sp);
  float visibility = 1.0 - smoothstep(0.125, 0.25, max(length(pdx), length(pdy)));
  // Below four pixels per physical tile the detail contributes only its mean. Avoid three redundant reads.
  if (visibility > 0.0) {
  vec3 sn = normalize(vMicroN);
  vec3 bw = pow(abs(sn), vec3(6.0)); bw /= max(dot(bw, vec3(1.0)), 1e-6);
  vec4 sx = textureGrad(uSurfaceMicro, sp.zy, pdx.zy, pdy.zy);
  vec4 sy = textureGrad(uSurfaceMicro, sp.xz, pdx.xz, pdy.xz);
  vec4 sz = textureGrad(uSurfaceMicro, sp.xy, pdx.xy, pdy.xy);
  vec2 nx = sx.rg * 2.0 - 1.0, ny = sy.rg * 2.0 - 1.0, nz = sz.rg * 2.0 - 1.0;
  vec3 sd = vec3(0.0, nx.y, nx.x) * bw.x + vec3(ny.x, 0.0, ny.y) * bw.y + vec3(nz.x, nz.y, 0.0) * bw.z;
  sd -= sn * dot(sd, sn);
  normal = normalize(normal + (vMicroAx * sd.x + vMicroAy * sd.y + vMicroAz * sd.z) * (uSurfaceScale.y * visibility));
  vec4 sr = sx * bw.x + sy * bw.y + sz * bw.z;
  // Preserve the authored mean finish: a rough fabric must not saturate to roughness 1.
  roughnessFactor = clamp(roughnessFactor + (sr.b - uSurfaceRoughnessMean) * uSurfaceScale.z * visibility, 0.045, 1.0);
  surfaceMicroAO = mix(1.0, sr.a, uSurfaceScale.w * visibility);
  }
  #ifdef USE_ANISOTROPY
    // A physical brush direction even for merged zero-UV parts. No tangent atlas is required.
    vec3 grain = abs(vMicroN.x) > max(abs(vMicroN.y), abs(vMicroN.z)) ? vMicroAz : vMicroAx;
    grain -= normal * dot(normal, grain);
    tbn[0] = normalize(grain);
    tbn[1] = normalize(cross(normal, tbn[0]));
    tbn[2] = normal;
  #endif
}
`;

// Cavity shadow belongs to indirect light; direct light and the base albedo stay independent.
export const MICRO_OCCLUSION = /* glsl */`
reflectedLight.indirectDiffuse *= surfaceMicroAO;
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= surfaceMicroAO;
#endif
#ifdef USE_SHEEN
  sheenSpecularIndirect *= surfaceMicroAO;
#endif
#if defined(USE_ENVMAP) && defined(STANDARD)
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), surfaceMicroAO, material.roughness);
#endif
`;

export function microUniforms(detail) {
  const p = detail.profile ? { ...SURFACE_PROFILES[detail.family], ...detail.profile } : SURFACE_PROFILES[detail.family];
  const uniforms={ uSurfaceMicro: { value: detail.texture },
    uSurfaceRoughnessMean: {value:p.roughnessMean??.5},
    uSurfaceScale: { value: new THREE.Vector4(1 / p.tile, p.strength, p.roughness, p.cavity) } };
  if(p.axes){
    if(p.axes.length!==9||!Array.from(p.axes).every(Number.isFinite))throw new RangeError('Surface axes require nine finite column-major components');
    const axes=new THREE.Matrix3().fromArray(p.axes),gram=axes.clone().transpose().multiply(axes),identity=new THREE.Matrix3();
    if(gram.elements.some((v,i)=>Math.abs(v-identity.elements[i])>1e-6)||Math.abs(axes.determinant()-1)>1e-6)throw new RangeError('Surface axes must be a proper rigid orientation');
    uniforms.uSurfaceAxes={value:axes};
  }
  return uniforms;
}

export function surfaceMetadata(detail) {
  const p = detail.profile ? { ...SURFACE_PROFILES[detail.family], ...detail.profile } : SURFACE_PROFILES[detail.family];
  const pixels = detail.mapPixels || detail.texture?.image?.width || 1024;
  return { family: detail.family, tileMeters: p.tile, mapPixels: pixels,
    texelsPerMeter: pixels / p.tile, coordinateFrame: 'object metres, including instance scale',
    roughnessMean:p.roughnessMean??.5, cavityLighting:'indirect only',
    packed: 'normalXY/roughness/AO', generator: detail.generator || 'tools/bake_surface_microdetail.py',
    ...(p.axes?{projectionAxes:Array.from(p.axes),projectionAxesFrame:'Shared object/batch metres after instance transform; not an independent per-instance brush direction'}:{}) };
}

export function patchSurfaceMicroDetail(material, detail) {
  if (!detail || !material.isMeshStandardMaterial) return material;
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  const hasPrev = prev !== THREE.Material.prototype.onBeforeCompile;
  const hasKey = prevKey !== THREE.Material.prototype.customProgramCacheKey;
  const U = microUniforms(detail);
  if(U.uSurfaceAxes)material.defines={...material.defines,SURFACE_LOCAL_AXES:1};
  material.onBeforeCompile = function (sh, renderer) {
    if (hasPrev) prev.call(this, sh, renderer);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + MICRO_VERT)
      .replace('#include <project_vertex>', MICRO_POSITION + '\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + MICRO_FRAG)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MICRO_APPLY)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + MICRO_OCCLUSION);
  };
  material.customProgramCacheKey = function () { return (hasKey ? prevKey.call(this) : '') + '|metreMicro3'; };
  material.userData.surfaceDetail = surfaceMetadata(detail);
  return material;
}
