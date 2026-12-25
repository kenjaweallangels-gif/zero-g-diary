import {ATMOSPHERE_OPTICAL_CONSTANTS_GLSL} from './AtmosphereOptics.js';

/** Point-star attenuation for the Lite overlay, which bypasses atmosphere compositing.
 * Ground alone is opaque. Air dims/reddens continuously using the existing optical
 * profile; ozone/cloud extinction and calibrated stellar radiometry remain separate. */
export const SKY_LIMB_TRANSMISSION_GLSL = /* glsl */`
${ATMOSPHERE_OPTICAL_CONSTANTS_GLSL}
vec2 skyOpticalDensity(vec3 p){
 float h=max(length(p)-R_GROUND,0.0);
 return exp(-h/vec2(H_R,H_M));
}
vec2 skyColumnQuadrature(vec3 ro,vec3 rd,float begin,float end){
 if(end<=begin)return vec2(0.0);
 const float nodes[8]=float[8](0.095012509837637,0.281603550779259,0.458016777657227,0.617876244402644,0.755404408355003,0.865631202387832,0.944575023073233,0.989400934991650);
 const float weights[8]=float[8](0.189450610455069,0.182603415044924,0.169156519395003,0.149595988816577,0.124628971255534,0.095158511682493,0.062253523938647,0.027152459411754);
 float halfLength=(end-begin)*.5,centre=(end+begin)*.5;vec2 column=vec2(0.0);
 for(int i=0;i<8;i++)column+=weights[i]*(skyOpticalDensity(ro+rd*(centre-halfLength*nodes[i]))+skyOpticalDensity(ro+rd*(centre+halfLength*nodes[i])));
 return column*halfLength;
}
vec3 skyLimbTransmission(vec3 ro,vec3 rd){
 float toward=-dot(ro,rd);
 float impact=length(cross(ro,rd));
 if(toward>0.0&&impact<R_GROUND)return vec3(0.0);
 float discriminant=R_ATMO*R_ATMO-impact*impact;
 if(discriminant<=0.0)return vec3(1.0);
 float halfChord=sqrt(discriminant),begin=max(0.0,toward-halfChord),end=toward+halfChord;
 if(end<=begin)return vec3(1.0);
 // Split at closest approach so each smooth radial half is integrated separately.
 float middle=clamp(toward,begin,end);
 vec2 column=skyColumnQuadrature(ro,rd,begin,middle)+skyColumnQuadrature(ro,rd,middle,end);
 float dR=column.x,dM=column.y;
 return exp(-(EXT_R*dR+EXT_M*dM));
}`;

/** Star field (Points) and Milky Way (equirect sphere) shaders. */

/**
 * Stars retain a compact authored Gaussian PSF. Each fragment integrates its pixel area instead of
 * sampling only the pixel centre: moving a faint star no longer changes its total display flux.
 * Sizes are in CSS pixels. This preserves magnitude ratios, not calibrated telescope/eye photometry.
 */
export const STAR_VERTEX = /* glsl */`
attribute float aMag;
attribute vec3 aColor;
uniform float uPixelRatio, uExposure, uSizeScale;
uniform vec4 uViewport;
#ifdef EARTH_OCCLUSION
uniform vec3 uEarthCenter;   // relative to the camera (km)
${SKY_LIMB_TRANSMISSION_GLSL}
#endif
varying vec3 vColor;
varying float vSize;
varying float vSigma;
varying vec2 vCenter;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vCenter = uViewport.xy + (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uViewport.zw;
  // An angular sky is always behind finite bodies, even when their adaptive near plane exceeds
  // the catalogue's arbitrary sphere radius. This also prevents stars popping over a distant Earth.
  gl_Position.z = gl_Position.w * 0.999999;
#ifdef EARTH_OCCLUSION
  // The overlay has no far-scene depth or atmosphere pass: preserve real ground
  // occultation, then attenuate the catalogue light through the air instead of
  // deleting every star behind an arbitrary60km opaque shell.
  vec3 dir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec3 transmission = skyLimbTransmission(-uEarthCenter,dir);

#endif
  float flux = pow(10.0, -0.4 * aMag);                       // mag 0 -> 1
  float sizeCss = (1.6 + 0.9 * log2(1.0 + flux * 8.0)) * uSizeScale;
  vSigma = max(sizeCss * 0.18, 0.45) * uPixelRatio;
  // Include the3-sigma support plus one complete border pixel on either side.
  // Integer point size also avoids a mismatch with implementation-rounded raster bounds.
  vSize = ceil(6.0 * vSigma + 2.0);
  gl_PointSize = vSize;
  vColor = aColor * (flux * 3.6 * uPixelRatio * uPixelRatio) * uExposure;
#ifdef EARTH_OCCLUSION
  vColor *= transmission;
#endif
}`;

export const STAR_FRAGMENT = /* glsl */`
varying vec3 vColor;
varying float vSize;
varying float vSigma;
varying vec2 vCenter;
// Odd error-function approximation; tested against independent pixel-area integrals.
float erfApprox(float x) {
  float a = abs(x), t = 1.0 / (1.0 + 0.3275911 * a);
  float p = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t
            - 0.284496736) * t + 0.254829592) * t;
  return sign(x) * (1.0 - p * exp(-a * a));
}
float pixelIntegral(float d) {
  float k = 0.7071067811865476 / vSigma;
  return max(0.0, 0.5 * (erfApprox((d + 0.5) * k) - erfApprox((d - 0.5) * k)));
}
void main() {
  // gl_PointCoord can follow a quantized raster centre; retain the projected
  // catalogue position for the integral, including offscreen viewport origins.
  vec2 d = gl_FragCoord.xy - vCenter;
  gl_FragColor = vec4(vColor * pixelIntegral(d.x) * pixelIntegral(d.y), 1.0);
}`;

export const MILKYWAY_VERTEX = /* glsl */`
varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.999999; }`;

/** The offline faint-star cube has no longitude singularity. Ordinary
 * isotropic mip footprints on a lat-long map smeared polar stars radially.
 * Runtime coordinates and source flux normalization belong to SkyBackground. */
export const SKY_CUBE_FRAGMENT = /* glsl */`
uniform samplerCube uSkyCube;
uniform float uIntensity,uExposure,uPanoramaWeight;
uniform mat3 uEciToPanorama;
varying vec3 vDir;
void main(){
 vec3 direction=normalize(uEciToPanorama*normalize(vDir));
 vec3 colour=textureCube(uSkyCube,direction).rgb;
 gl_FragColor=vec4(colour*uIntensity*uExposure*uPanoramaWeight,1.);
}`;

/** Historical 2D reference retained for regression comparisons; runtime uses the cube above.
 * Unmodified visible-light ESO panorama, sampled in its registered spherical frame.
 * No procedural noise or contour levels invent dust/stars. Photographic colour/brightness are
 * display-referred and approximate; catalogue point sources retain their own precise positions. */
export const MILKYWAY_FRAGMENT = /* glsl */`
uniform sampler2D uMap;
uniform sampler2D uTransientMap;
uniform float uIntensity,uExposure,uPanoramaWeight;
uniform mat3 uEciToPanorama;
uniform vec2 uSourceSize;
uniform vec2 uTransientAtlasSize;
uniform vec4 uTransientMasks[2];
varying vec3 vDir;
#define PI 3.14159265359
void main(){
 vec3 d=normalize(uEciToPanorama*normalize(vDir));
 float longitude=atan(d.y,d.x),latitude=asin(clamp(d.z,-1.,1.));
 vec2 uv=vec2(fract(.5-longitude/(2.*PI)),.5-latitude/PI);
 vec3 colour=texture2D(uMap,uv).rgb;
 // Two historical planet points are replaced with registered real Gaia background
 // fields. Four constant neighbour samples erased faint stellar texture and made dark discs.
 for(int i=0;i<2;i++){
  vec4 mask=uTransientMasks[i];vec2 delta=(uv-mask.xy)*uSourceSize;float radius=length(delta);
  if(radius<mask.w){
   float side=uTransientAtlasSize.y;
   vec2 patchUv=vec2(delta.x+side*.5+float(i)*side,delta.y+side*.5)/uTransientAtlasSize;
   colour=mix(colour,texture2D(uTransientMap,patchUv).rgb,1.-smoothstep(mask.z,mask.w,radius));
  }
 }
 gl_FragColor=vec4(colour*uIntensity*uExposure*uPanoramaWeight,1.);
}`;
