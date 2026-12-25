/** Shared weather-space density: visible clouds and their displaced shadows sample the same field. */
export const CLOUD_DENSITY_GLSL = /* glsl */`
const float CLOUD_BASE = 0.85, CLOUD_TOP = 14.0;
uniform float uCloudExtinction;

// A regional morphology selector, not a vertical copy of one puff texture over the whole planet.
// Low marine decks occupy the lower few km; only convective/storm systems reach the upper troposphere.
float cloudDeckTop(float regime, float storm) {
  return mix(mix(3.6, 8.9, regime), CLOUD_TOP, smoothstep(0.75, 1.2, storm));
}

float cloudRegime(vec3 p, vec2 uv) {
  vec3 material = cloudMaterialKm(p, uv);
  float tropical = 1.0 - smoothstep(0.25, 0.75, abs(p.y));
  return smoothstep(0.43, 0.68, fbm2Km(material + 197.0, 160.0) + tropical * 0.08);
}

float cloudDensityAtCover(vec3 pointObj, float cover, float regime, float storm) {
  float height = length(pointObj) - R_GROUND;
  if (height < CLOUD_BASE || height > CLOUD_TOP) return 0.0;
  vec3 p = normalize(pointObj); vec2 uv = equirectUv(p);
  vec3 material = cloudMaterialKm(p, uv) + p * (height - CLOUD_BASE) * 0.9;
  material += vec3(sin(uFlow.w / 3600.0), cos(uFlow.w / 4700.0), sin(uFlow.w / 5900.0)) * 2.5;
  float system = fbm2Km(material + 83.0, 70.0);
  // Warp is bounded in km. Dividing a ~6371 km position by a varying cell size creates an enormous
  // hidden derivative (and aliasing); unequal cell outlines come from erosion and thresholds instead.
  vec3 warped = material + (system - 0.5) * vec3(8.0, 4.8, -6.4);
  float detail = fbm2Km(warped, 1.5);
  float puffs = puffsKm(warped + 37.0, 3.6);
  // Stratiform sheets retain broad connected structure. Convection grows in clusters with eroded,
  // unequal tops; the previous max-Worley field inflated nearly every resolved cell into the same bead.
  float sheet = 0.68 * system + 0.32 * detail;
  float convection = 0.72 * puffs + 0.28 * system - 0.22 * (1.0 - detail);
  float shape = mix(sheet, convection, regime);
  float resolved = 1.0 - smoothstep(1.5, 8.0, gFpKm);
  float soft = 0.055 + 0.15 * smoothstep(0.25, 2.0, gFpKm);
  float threshold = mix(0.64, 0.68, regime) - cover * mix(0.34, 0.30, regime);
  // Thin stratiform decks and rounded cumulus tops have distinct vertical profiles.
  float top = mix(2.2 + 0.65 * system, 5.0 + 2.8 * system, regime);
  top += (shape - 0.5) * regime * 2.0;
  top = mix(top, 12.5, smoothstep(0.75, 1.2, storm));
  float relativeHeight = clamp((height - CLOUD_BASE) / max(top - CLOUD_BASE, 0.1), 0.0, 1.0);
  threshold += relativeHeight * relativeHeight * mix(0.06, 0.27, regime);
  float elements = smoothstep(threshold - soft, threshold + soft, shape);
  // Keep opaque decks opaque while feathering genuine low-cover margins, rather than a uniform grey veil.
  float opacityCover = smoothstep(0.015, 0.82, cover);
  elements = mix(cover * 0.72, elements * opacityCover, resolved);
  float low = smoothstep(CLOUD_BASE, CLOUD_BASE + 0.35, height) * (1.0 - smoothstep(top - mix(0.45, 1.0, regime), top, height));
  return low * elements * 0.95;
}

// Visible ray samples need a displaced map lookup; a shadow sample already has its local cover.
float cloudDensityAt(vec3 pointObj, float coverAtRay, float mapAtRay, float regime, float storm,
                     vec2 dx, vec2 dy) {
  vec3 p = normalize(pointObj); vec2 uv = equirectUv(p);
  float mapHere = cloudMapFiltered(cloudFlowUv(p, uv), dx, dy);
  return cloudDensityAtCover(pointObj, clamp(coverAtRay + mapHere - mapAtRay, 0.0, 1.2), regime, storm);
}
`;

/** Forward shell clipping and premultiplied transport shared by all cloud layers. */
export const CLOUD_TRANSPORT_GLSL = /* glsl */`
vec2 cloudShellClip(vec2 outer, vec2 inner, vec2 ground) {
  float start = max(0.0, outer.x), end = outer.y;
  if (inner.x > start) end = min(end, inner.x);
  else if (inner.x <= 0.0 && inner.y > 0.0) start = max(start, inner.y);
  if (ground.x > 0.0) end = min(end, ground.x);
  // Authored bounded view/light domain, not an infinite homogeneous atmosphere.
  end = min(end, start + 220.0);
  return vec2(start, max(start, end));
}
void cloudAppend(vec3 source, float opacity, float distanceKm,
                 inout vec3 radiance, inout float transmission,
                 inout float distanceSum, inout float weightSum) {
  float weight = transmission * opacity;
  radiance += source * weight;
  distanceSum += weight * distanceKm; weightSum += weight;
  transmission *= 1.0 - opacity;
}
`;

/** Bounded-cost transport approximation, distances in km. Cloud morphology and
 * the authored angular display profile are retained; no full cloud MS claim. */
export const CLOUD_VOLUME_GLSL = /* glsl */`
${CLOUD_DENSITY_GLSL}
${CLOUD_TRANSPORT_GLSL}
uniform mat3 uEarthInv;

vec3 cloudSkyRadiance(vec3 pointWorld, vec3 extraAmbient) {
  #ifdef ATMOSPHERE_COLUMN_LUT
  // The clear-air table is a mean radiance, not a cloud multiple-scattering LUT.
  return extraAmbient + uSunColor * uSunIntensity * PI * isotropicMultipleRadiance(pointWorld, uSunDir);
  #else
  return extraAmbient;
  #endif
}

float cloudSunTransmission(vec3 pointObj, float cover, float mapRef, float regime,
                           float storm, vec2 dx, vec2 dy) {
  vec3 light = normalize(uSunObj);
  vec2 interval = cloudShellClip(raySphere(pointObj, light, R_GROUND + cloudDeckTop(regime, storm)),
                                raySphere(pointObj, light, R_GROUND + CLOUD_BASE),
                                raySphere(pointObj, light, R_GROUND));
  float column = 0.0, saved = gFpKm;
  // Resolve near material and the full finite deck exit, rather than one sample
  // up to10km away and an unconditional22% unshadowed direct-light floor.
  for (int j = 0; j < 4; j++) {
    float a = float(j) / 4.0, b = float(j + 1) / 4.0;
    float lo = mix(interval.x, interval.y, a * a), hi = mix(interval.x, interval.y, b * b);
    vec3 q = pointObj + light * ((lo + hi) * 0.5);
    float mu = dot(normalize(q), light);
    gFpKm = max(saved, (hi - lo) * sqrt(max(0.0, 1.0 - mu * mu)) * 0.5);
    column += cloudDensityAt(q, cover, mapRef, regime, storm, dx, dy) * (hi - lo);
  }
  gFpKm = saved;
  return exp(-column * uCloudExtinction);
}

vec3 cloudSource(vec3 pointWorld, vec3 extraAmbient, float cover, float mapRef,
                 float regime, float storm, vec2 dx, vec2 dy, float phase) {
  vec3 direct = uSunColor * uSunIntensity * sunTransmittance(pointWorld, uSunDir) * 0.82;
  float shadow = 0.0;
  if (max(direct.r, max(direct.g, direct.b)) > 1.e-7)
    shadow = cloudSunTransmission(uEarthInv * pointWorld, cover, mapRef, regime, storm, dx, dy);
  return cloudSkyRadiance(pointWorld, extraAmbient) + direct * phase * shadow;
}

void cloudMarchSegment(vec3 ro, vec3 rd, float lo, float hi, float cover, float mapRef,
                       float regime, float storm, vec2 dx, vec2 dy, vec3 ambient, float phase,
                       inout vec3 scattering, inout float transmission,
                       inout float distanceSum, inout float weightSum) {
  if (hi <= lo) return;
  float t = (lo + hi) * 0.5;
  vec3 pointWorld = ro + rd * t;
  float density = cloudDensityAt(uEarthInv * pointWorld, cover, mapRef, regime, storm, dx, dy);
  float opacity = 1.0 - exp(-density * uCloudExtinction * (hi - lo));
  if (opacity > 1.e-6)
    cloudAppend(cloudSource(pointWorld, ambient, cover, mapRef, regime, storm, dx, dy, phase),
                opacity, t, scattering, transmission, distanceSum, weightSum);
}

vec4 cloudVolume(vec3 ro, vec3 rd, float cover, float mapRef, float regime, float storm,
                 vec2 dx, vec2 dy, vec3 ambient, out float meanDistance) {
  vec2 ground = atmosphereCameraSphere(ro, rd, R_GROUND);
  vec2 interval = cloudShellClip(atmosphereCameraSphere(ro, rd, R_GROUND + cloudDeckTop(regime, storm)),
                                atmosphereCameraSphere(ro, rd, R_GROUND + CLOUD_BASE), ground);
  float start = interval.x, end = interval.y;
  float transmission = 1.0, distanceSum = 0.0, weightSum = 0.0;
  vec3 scattering = vec3(0.0);
  float mu = clamp(dot(rd, uSunDir), -1.0, 1.0), g = 0.62;
  float phase = 0.78 + 0.22 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, 0.01), 1.5);

  // Prepare the ice sheet, but insert it at its true distance in the low deck.
  // From below, low cloud must attenuate it; from orbit it is in front.
  vec2 high = atmosphereCameraSphere(ro, rd, R_GROUND + 11.5);
  float highT = high.x >= 0.0 ? high.x : high.y, highAlpha = 0.0;
  vec3 highLight = vec3(0.0);
  if (high.y > 0.0 && high.x <= high.y && (ground.x <= 0.0 || highT < ground.x)) {
    vec3 hp = uEarthInv * (ro + rd * highT), hn = normalize(hp);
    vec2 uv = equirectUv(hn);
    vec3 material = cloudMaterialKm(hn, uv);
    float mapHere = cloudMapFiltered(cloudFlowUv(hn, uv), dx, dy);
    float highCover = clamp(cover + mapHere - mapRef, 0.0, 1.0);
    float iceSystem = fbm2Km(material + 419.0, 230.0);
    vec3 iceDomain = ROT_A * material + (iceSystem - 0.5) * vec3(48.0, 80.0, -64.0);
    float fibres = smoothstep(0.40, 0.69, fbm2Km(iceDomain * vec3(0.30, 1.0, 1.0), 8.0));
    highCover *= smoothstep(0.47, 0.68, iceSystem) * mix(0.28, 0.75, regime);
    float slant = min(20.0, 2.0 / max(abs(dot(hn, uEarthInv * rd)), 0.10));
    highAlpha = 1.0 - exp(-highCover * fibres * slant * 0.035);
    if (highAlpha > 1.e-6)
      highLight = cloudSource(ro + rd * highT, ambient, cover, mapRef, regime, storm, dx, dy, phase);
  }
  bool sheetPending = highAlpha > 0.0;
  bool insideDeck = length(ro) >= R_GROUND + CLOUD_BASE && length(ro) <= R_GROUND + cloudDeckTop(regime, storm);
  float steps = insideDeck ? max(12.0, float(CLOUD_STEPS)) : float(CLOUD_STEPS);
  float cursor = start; int cell = 0;
  // At most one extra interval splits a cell around the ice sheet. Keep one
  // march call site: duplicating its nested weather/light loop bloats shaders.
  for (int i = 0; i <= max(CLOUD_STEPS, 12); i++) {
    float fraction = min(1.0, float(cell + 1) / steps);
    // Inside fog, orbital-sized uniform cells can skip all material adjacent
    // to the eye. Resolve the near interval before spending samples far away.
    if (insideDeck) fraction = fraction * fraction * fraction;
    float boundary = mix(start, end, fraction), hi = boundary;
    bool insertSheet = sheetPending && highT <= hi;
    if (insertSheet) hi = clamp(highT, cursor, hi);
    cloudMarchSegment(ro, rd, cursor, hi, cover, mapRef, regime, storm, dx, dy, ambient, phase,
                      scattering, transmission, distanceSum, weightSum);
    cursor = hi;
    if (insertSheet) {
      cloudAppend(highLight, highAlpha, highT, scattering, transmission, distanceSum, weightSum);
      sheetPending = false;
    }
    if (hi >= boundary) cell++;
    if (cursor >= end || transmission < 0.001) break;
  }
  if (sheetPending)
    cloudAppend(highLight, highAlpha, highT, scattering, transmission, distanceSum, weightSum);
  meanDistance = weightSum > 0.0001 ? distanceSum / weightSum : start;
  return vec4(scattering / max(weightSum, 0.0001), 1.0 - transmission);
}
`;
