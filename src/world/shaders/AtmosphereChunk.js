/**
 * Shared GLSL for the far-scene Earth shaders: a physically based single-scattering atmosphere
 * (Rayleigh + Mie and a separate stratospheric ozone column) in kilometres,
 * Earth-centred coordinates. Optical depths use Schueler's approximation of the Chapman
 * grazing-incidence function, so a light-path transmittance costs one sqrt + exp per species
 * instead of a secondary ray march, and the per-segment mass is computed from the same approximate
 * exponential density profile (difference of two Chapman evaluations).
 *
 * Materials that include this chunk must define SAMPLES (view segments) and MODE
 * (0 = samples concentrated at the far end of the path, for ground/cloud rays;
 *  1 = samples concentrated around the tangent point, for limb rays).
 */
import {OZONE_LUT} from '../OzoneProfile.js';
import {ATMOSPHERE_OPTICAL_CONSTANTS_GLSL,ATMOSPHERE_COLUMN_GLSL} from './AtmosphereOptics.js';
import {ATMOSPHERE_LUT} from '../AtmosphereLuts.js';
export const ATMOSPHERE_GLSL = /* glsl */`
#define PI 3.14159265359
${ATMOSPHERE_OPTICAL_CONSTANTS_GLSL}
uniform sampler2D tOzoneColumn;
uniform vec4 uAtmosphereRayViewport;
uniform mat4 uAtmosphereRayProjectionInverse;
uniform mat3 uAtmosphereRayToWorld;
uniform vec3 uAtmosphereCameraRadial;
uniform float uAtmosphereCameraHeight;
vec3 atmosphereViewRay(){
 vec2 ndc=2.0*(gl_FragCoord.xy-uAtmosphereRayViewport.xy)/uAtmosphereRayViewport.zw-1.0;
 vec4 ray=uAtmosphereRayProjectionInverse*vec4(ndc,1.0,1.0);
 return normalize(uAtmosphereRayToWorld*ray.xyz);
}
#ifdef ATMOSPHERE_COLUMN_LUT
uniform sampler2D tAtmosphereColumns,tAtmosphereMultiple;
vec3 atmosphereColumns(vec3 p,vec3 dir){
 float r=clamp(length(p),R_GROUND,R_ATMO),mu=clamp(dot(p,dir)/length(p),-1.,1.);
 float rho=sqrt(max(0.,(r-R_GROUND)*(r+R_GROUND))),H=sqrt((R_ATMO-R_GROUND)*(R_ATMO+R_GROUND));
 float horizon=-rho/r;
 if(mu<horizon-1.e-6)return vec3(1.e4);
 mu=max(mu,horizon);
 float d=max(0.,-r*mu+sqrt(max(0.,r*r*mu*mu+(R_ATMO-r)*(R_ATMO+r))));
 float low=R_ATMO-r;
 vec2 q=clamp(vec2((d-low)/(rho+H-low),rho/H),0.,1.);
 return texture2D(tAtmosphereColumns,(q*vec2(${ATMOSPHERE_LUT.columnsWidth-1}.,${ATMOSPHERE_LUT.columnsHeight-1}.)+.5)/vec2(${ATMOSPHERE_LUT.columnsWidth}.,${ATMOSPHERE_LUT.columnsHeight}.)).rgb;
}
float solarDiscVisibility(vec3 p,vec3 sun){
 float r=max(length(p),R_GROUND),mu=dot(p,sun)/r,horizon=-sqrt(max(0.,1.-(R_GROUND/r)*(R_GROUND/r)));
 float x=clamp((mu-horizon)/(${ATMOSPHERE_LUT.sunRadiusRad}*R_GROUND/r),-1.,1.);
 return (acos(-x)+x*sqrt(max(0.,1.-x*x)))/PI;
}
vec3 isotropicMultipleRadiance(vec3 p,vec3 sun){
 float r=length(p),mu=dot(p,sun)/r;
 if(mu<-.5)return vec3(0.);
 vec2 q=clamp(vec2((mu+.5)/1.5,sqrt(max(0.,(r-R_GROUND)/(R_ATMO-R_GROUND)))),0.,1.);
 return texture2D(tAtmosphereMultiple,(q*vec2(${ATMOSPHERE_LUT.multipleWidth-1}.,${ATMOSPHERE_LUT.multipleHeight-1}.)+.5)/vec2(${ATMOSPHERE_LUT.multipleWidth}.,${ATMOSPHERE_LUT.multipleHeight}.)).rgb;
}
vec3 localOpticalDensity(vec3 p){
 float h=max(0.,length(p)-R_GROUND);
 return vec3(exp(-h/H_R),exp(-h/H_M),max(0.,1.-abs(h-25.)/15.));
}
#endif
float ozoneColumn(vec3 p, vec3 dir);

// Chapman function (Schueler, GPU Pro 3): integral of exp(-h) density from altitude h (scale heights)
// along a ray with zenith cosine mu out to space, in scale heights. X = planet radius / scale height.
${ATMOSPHERE_COLUMN_GLSL}

// Density integrals (km) of both species from p along dir to space.
void densityToSpace(vec3 p, vec3 dir, out float dR, out float dM) {
 #ifdef ATMOSPHERE_COLUMN_LUT
 vec3 c=atmosphereColumns(p,dir);dR=c.x;dM=c.y;
 #else
  float r = length(p);
  float mu = clamp(dot(p, dir) / r, -1.0, 1.0);
  float alt = max(r - R_GROUND, 0.0);
  dR = H_R * chapman(R_GROUND / H_R, alt / H_R, mu);
  dM = H_M * chapman(R_GROUND / H_M, alt / H_M, mu);
 #endif
}
vec3 opticalDepth(float dR, float dM, float dO) { return EXT_R * dR + EXT_M * dM + EXT_O3 * dO; }

// Exact mean view transmission for a homogeneous segment. The series avoids float32 cancellation
// in thin air; evaluating exp at the midpoint would lose thick-segment in-scatter at the limb.
float segmentScatterWeight(float depth, float transmission) {
  if (depth < 0.01) return 1.0 - depth * (0.5 - depth * (1.0 / 6.0 - depth / 24.0));
  return (1.0 - transmission) / depth;
}

vec3 sunTransmittance(vec3 p, vec3 sunDir) {
  #ifdef ATMOSPHERE_COLUMN_LUT
  float visibility=solarDiscVisibility(p,sunDir);if(visibility<=0.)return vec3(0.);
  float r=max(length(p),R_GROUND),horizon=-sqrt(max(0.,1.-(R_GROUND/r)*(R_GROUND/r))),mu=dot(p,sunDir)/r;
  vec3 up=p/r,tangent=sunDir-up*mu;
  // At the finite solar limb, use the unoccluded tangent column and disk coverage.
  vec3 ray=mu<horizon?normalize(tangent)*sqrt(max(0.,1.-horizon*horizon))+up*horizon:sunDir;
  vec3 c=atmosphereColumns(p,ray);
  return exp(-opticalDepth(c.x,c.y,c.z))*visibility;
  #else
  float dR, dM; densityToSpace(p, sunDir, dR, dM);
  return exp(-opticalDepth(dR, dM, ozoneColumn(p, sunDir)));
  #endif
}

float phaseRayleigh(float mu) { return 3.0 / (16.0 * PI) * (1.0 + mu * mu); }
// Higher orders matter most along the optically thick limb, not along a nearly transparent nadir path.
float multiScatterGain(vec3 transmission, float strength) {
  #ifdef ATMOSPHERE_COLUMN_LUT
  return 1.; // Higher orders are integrated as radiance, not an arbitrary multiplier.
  #else
  return 1.0 + strength * (1.0 - clamp(dot(transmission, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
  #endif
}
float phaseMie(float mu) {
  float g2 = MIE_G * MIE_G;
  return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * MIE_G * mu, 1.5));
}

// Ray / sphere (centred at the origin). Returns (tNear, tFar); tNear > tFar on a miss.
vec2 raySphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float d = b * b - c;
  if (d < 0.0) return vec2(1.0e9, -1.0e9);
  float s = sqrt(d);
  return vec2(-b - s, -b + s);
}

vec2 atmosphereCameraSphere(vec3 ro,vec3 rd,float radius){
 #ifdef ATMOSPHERE_CAMERA_RAYS
 float h=uAtmosphereCameraHeight,delta=radius-R_GROUND;
 float b=(R_GROUND+h)*dot(uAtmosphereCameraRadial,rd);
 float c=(h-delta)*(2.*R_GROUND+h+delta),d=b*b-c;
 if(d<0.)return vec2(1.e9,-1.e9);
 float s=sqrt(d);return vec2(-b-s,-b+s);
 #else
 return raySphere(ro,rd,radius);
 #endif
}

// Actual triangular radial profile, integrated once on CPU. The former half annular chord
// matched the vertical column but incorrectly used the same density at every stratospheric height.
float ozoneColumn(vec3 p, vec3 dir) {
  #ifdef ATMOSPHERE_COLUMN_LUT
  return atmosphereColumns(p,dir).z;
  #else
  float r = length(p);
  float mu = clamp(dot(p, dir) / r, -1.0, 1.0);
  vec2 dimensions = vec2(${OZONE_LUT.width.toFixed(1)}, ${OZONE_LUT.height.toFixed(1)});
  float height = max(r - R_GROUND, 0.0), outward = 0.0;
  if (height < ${OZONE_LUT.maxAltitudeKm.toFixed(1)}) {
    vec2 uv = (vec2(sqrt(abs(mu)) * (dimensions.x - 1.0), height / ${OZONE_LUT.maxAltitudeKm.toFixed(1)} * (dimensions.y - 2.0)) + 0.5) / dimensions;
    outward = texture2D(tOzoneColumn, uv).r;
  }
  if (mu >= 0.0) return outward;
  float tangent = r * sqrt(max(0.0, 1.0 - mu * mu)) - R_GROUND;
  if (tangent >= ${OZONE_LUT.maxAltitudeKm.toFixed(1)}) return 0.0;
  float u = tangent >= 0.0 ? ${OZONE_LUT.chordSplit} + ${(1-OZONE_LUT.chordSplit)} * tangent / ${OZONE_LUT.maxAltitudeKm.toFixed(1)} :
    ${OZONE_LUT.chordSplit} * (1.0 - log(1.0 - tangent) / ${Math.log1p(OZONE_LUT.radiusKm).toFixed(12)});
  vec2 uv = vec2((u * (dimensions.x - 1.0) + 0.5) / dimensions.x, (dimensions.y - 0.5) / dimensions.y);
  return max(0.0, texture2D(tOzoneColumn, uv).r - outward);
  #endif
}

// Single-scattered sunlight along the view segment [tA, tB] of the ray ro + rd * t (t grows away from the
// camera). Returns in-scattered radiance per unit sun irradiance; transm = transmittance of the segment.
vec3 inscatter(vec3 ro, vec3 rd, float tA, float tB, vec3 sunDir, out vec3 transm) {
  transm = vec3(1.0);
  vec2 ground = atmosphereCameraSphere(ro, rd, R_GROUND);
  bool groundAhead = ground.x > 0.0 && ground.x < 1.0e8;
  if (groundAhead) tB = min(tB, ground.x);
  if (tB <= tA) return vec3(0.0);
  // A column through solid Earth is an occultation sentinel, not a finite
  // primitive of air density. Choose the unoccluded half-ray for this segment.
  float columnSign = groundAhead ? -1.0 : 1.0;
  vec3 columnDir = rd * columnSign;
  float mu = dot(rd, sunDir);
  float pR = phaseRayleigh(mu), pM = phaseMie(mu);
  vec3 p0 = ro + rd * tA;
  float cR0, cM0; densityToSpace(p0, columnDir, cR0, cM0);
  float cO0 = ozoneColumn(p0, columnDir);
  vec3 sum = vec3(0.0);
  float previousT=tA;
  float closest=clamp(-dot(ro,rd),tA,tB),span=tB-tA;
  for (int i = 1; i <= SAMPLES; i++) {
    float s = float(i) / float(SAMPLES);
    #ifdef ATMOSPHERE_COLUMN_LUT
      // Resolve the dense near/tangent/end region instead of always sampling
      // the far end (the old upward-ray profile missed low-altitude aerosols).
      float fraction=(closest-tA)/span;
      if(fraction<=0.)s=s*s;
      else if(fraction>=1.)s=1.-(1.-s)*(1.-s);
      else s=s<.5?fraction*(1.-(1.-2.*s)*(1.-2.*s)):fraction+(1.-fraction)*(2.*s-1.)*(2.*s-1.);
    #else
    #if MODE == 1
      float x = 2.0 * s - 1.0; s = 0.5 + 0.5 * sign(x) * x * x;
    #else
      s = 1.0 - (1.0 - s) * (1.0 - s);
    #endif
    #endif
    vec3 p1 = ro + rd * mix(tA, tB, s);
    float nextT=mix(tA,tB,s);
    #ifdef ATMOSPHERE_COLUMN_LUT
    // Local Gaussian segment mass avoids subtracting large nearly equal columns.
    float middleT=(previousT+nextT)*.5,halfT=(nextT-previousT)*.5;
    vec3 mass=(localOpticalDensity(ro+rd*(middleT-halfT*.57735026919))+localOpticalDensity(ro+rd*(middleT+halfT*.57735026919)))*halfT;
    float mR=mass.x,mM=mass.y,cR1=0.,cM1=0.,cO1=0.;
    vec3 tauSeg=opticalDepth(mR,mM,mass.z);
    #else
    float cR1, cM1; densityToSpace(p1, columnDir, cR1, cM1);
    float mR = max((cR0 - cR1) * columnSign, 0.0), mM = max((cM0 - cM1) * columnSign, 0.0);   // mass of this segment
    float cO1 = ozoneColumn(p1, columnDir);
    vec3 tauSeg = opticalDepth(mR, mM, max((cO0 - cO1) * columnSign, 0.0));
    #endif
    vec3 segmentTransmission = exp(-tauSeg);
    vec3 Tview = transm * vec3(segmentScatterWeight(tauSeg.r, segmentTransmission.r),
                              segmentScatterWeight(tauSeg.g, segmentTransmission.g),
                              segmentScatterWeight(tauSeg.b, segmentTransmission.b));
    vec3 Tsun = sunTransmittance(0.5 * (p0 + p1), sunDir);
    sum += (BETA_R * pR * mR + BETA_M * pM * mM) * Tview * Tsun;
    #ifdef ATMOSPHERE_COLUMN_LUT
    sum += (BETA_R*mR+BETA_M*mM)*Tview*isotropicMultipleRadiance(.5*(p0+p1),sunDir);
    #endif
    transm *= segmentTransmission;
    p0 = p1; cR0 = cR1; cM0 = cM1; cO0 = cO1;
    previousT=nextT;
  }
  return sum;
}

// Equirectangular uv of an object-space direction, matching THREE.SphereGeometry (u=0 at -X, u=0.25 at +Z).
vec2 equirectUv(vec3 d) {
  d = normalize(d);
  return vec2(fract(atan(d.z, -d.x) / (2.0 * PI)), 0.5 + asin(clamp(d.y, -1.0, 1.0)) / PI);
}

// Tangent frame of the textured sphere in object space (tangent along +u).
vec3 sphereTangent(vec3 nObj) {
  vec3 t = vec3(nObj.z, 0.0, -nObj.x);
  return dot(t, t) > 1.0e-6 ? normalize(t) : vec3(0.0, 0.0, 1.0);
}

float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
