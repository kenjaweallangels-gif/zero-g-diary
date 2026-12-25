/** Dielectric water + anisotropic Gaussian Cox–Munk slopes. Variances are dimensionless;
 * wind speed is m/s. Coefficients: Cox & Munk (1954), section 6.3 (clean-water regressions).
 * Regional winds elsewhere in the renderer remain authored climatology, not live observations.
 * No Gram–Charlier skewness, polarized transport or finite solar-disc integration is claimed. */
export const OCEAN_OPTICS_GLSL=/* glsl */`
float waterFresnel(float cosine) {
  float c=clamp(abs(cosine),0.0,1.0),eta=1.333;
  float transmitted=sqrt(max(0.0,1.0-(1.0-c*c)/(eta*eta)));
  float rs=(c-eta*transmitted)/(c+eta*transmitted);
  float rp=(eta*c-transmitted)/(eta*c+transmitted);
  return .5*(rs*rs+rp*rp);
}
float oceanLambda(float cosine,float variance) {
  float c=max(cosine,1e-5);
  float a=c/sqrt(max(variance*(1.0-c*c),1e-12));
  return a<1.6?max(0.0,(1.0-1.259*a+.396*a*a)/(3.535*a+2.181*a*a)):0.0;
}
float oceanDirectionalVariance(vec3 d,vec3 N,vec3 along,vec3 across,vec2 variance) {
  float x=dot(d,along),y=dot(d,across),length2=x*x+y*y;
  return length2>1e-10?2.0*dot(vec2(x*x,y*y),variance)/length2:variance.x+variance.y;
}
// BRDF * cos(theta_light) * pi, in the same white-Lambert radiance units as the ground.
float anisotropicWaterGlint(vec3 N,vec3 V,vec3 L,vec3 windDirection,vec2 variance) {
  float nl=dot(N,L),nv=dot(N,V);if(nl<=0.0||nv<=0.0)return 0.0;
  vec3 H=normalize(L+V);float nh=dot(N,H);if(nh<=1e-5)return 0.0;
  vec3 along=normalize(windDirection-N*dot(windDirection,N)),across=cross(N,along);
  vec2 slopes=vec2(dot(H,along),dot(H,across))/nh;
  vec2 v=max(variance,vec2(1e-5));float nh2=nh*nh;
  float distribution=exp(-.5*dot(slopes*slopes,1.0/v))/(2.0*PI*sqrt(v.x*v.y)*nh2*nh2);
  float masking=1.0/(1.0+oceanLambda(nl,oceanDirectionalVariance(L,N,along,across,v))
    +oceanLambda(nv,oceanDirectionalVariance(V,N,along,across,v)));
  // Symmetric half-angle cosine avoids cancellation/asymmetric rounding for opposed grazing rays.
  float incidence=sqrt(max(0.0,.5*(1.0+clamp(dot(V,L),-1.0,1.0))));
  return PI*waterFresnel(incidence)*distribution*masking/(4.0*max(nv,1e-5));
}
// Isotropic fallback for the CPU-quality preset; mean-square slope is the sum of both axes.
float waterGlint(vec3 N,vec3 V,vec3 L,float meanSquareSlope) {
  vec3 tangent=abs(N.y)<.99?normalize(cross(vec3(0,1,0),N)):vec3(1,0,0);
  return anisotropicWaterGlint(N,V,L,tangent,vec2(max(meanSquareSlope,2e-5)*.5));
}
`;
