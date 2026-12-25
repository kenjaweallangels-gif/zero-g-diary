// Convex cubic B-spline reconstruction (four bilinear taps). Smooth magnified
// photographic texels without ringing or invented observational detail. Keep
// normal mip filtering at minification and preserve original UV gradients.
export const SKY_IMAGE_FILTER_GLSL=/* glsl */`
vec4 skyImageSample(sampler2D image, vec2 uv, vec2 size) {
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  float footprint=max(length(dx*size),length(dy*size));
  vec4 linear=textureGrad(image,uv,dx,dy);
  if(footprint>=1.)return linear;
  vec2 p=uv*size-.5,i=floor(p),f=p-i,f2=f*f,f3=f2*f;
  vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.;
  vec2 w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
  vec2 g0=w0+w1,g1=w2+w3;
  vec2 lo=(i-.5+w1/g0)/size,hi=(i+1.5+w3/g1)/size;
  vec4 cubic=g0.y*(g0.x*textureGrad(image,lo,dx,dy)+g1.x*textureGrad(image,vec2(hi.x,lo.y),dx,dy))
             +g1.y*(g0.x*textureGrad(image,vec2(lo.x,hi.y),dx,dy)+g1.x*textureGrad(image,hi,dx,dy));
  return mix(linear,cubic,1.-smoothstep(.35,1.,footprint));
}
`;
