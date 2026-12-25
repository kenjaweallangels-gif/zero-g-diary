/** Straight RGBA, linear-light digital archive composition. Requires SkyImageFilter.
 * Blend a detailed plate over its observed context once, then composite the result
 * over the sky. Separately alpha-blending complementary overview/detail planes
 * creates a dark dip halfway through a load. This helper has no exposure or PSF gain.
 * It does not reconcile different passbands, remove photographic stars or supply WCS. */
export const SKY_FIELD_COMPOSITE_GLSL=`
vec4 registeredSkyField(sampler2D image, sampler2D support, vec2 size, mat3 fromContext, vec2 uv) {
 vec3 h=fromContext*vec3(uv,1.);
 vec2 p=h.xy/max(h.z,1.e-8);
 vec4 c=skyImageSample(image,p,size);
 float inside=step(1.e-8,h.z)*step(0.,p.x)*step(0.,p.y)*step(p.x,1.)*step(p.y,1.);
 c.a*=inside*texture2D(support,p).g;
 return c;
}
vec4 skyFieldMix(vec4 low,vec4 high,float amount) {
 float t=clamp(amount,0.,1.),a=low.a*(1.-t),b=high.a*t,coverage=a+b;
 return vec4((low.rgb*a+high.rgb*b)/max(coverage,1.e-8),coverage);
}
vec4 skyFieldOver(vec4 context,vec4 detail,float amount) {
 float a=detail.a*clamp(amount,0.,1.);
 float b=context.a*(1.-a),coverage=b+a;
 return vec4((context.rgb*b+detail.rgb*a)/max(coverage,1.e-8),coverage);
}
`;
