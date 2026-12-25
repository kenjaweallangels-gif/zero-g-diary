/** The same spherical sunlight integral is used by the geographic cache and its exact fallback. */
export const CLOUD_SHADOW_FIELD_GLSL=/* glsl */`
float cloudShadowField(vec3 groundPoint, vec2 uv, vec2 dx, vec2 dy, float footprintKm) {
  // The geographic datum is spherical, not the chord between low-detail mesh vertices.
  vec3 p=normalize(groundPoint),point=p*R_GROUND;
  if(dot(p,uSunObj)<=-0.05)return 0.0;
  float pl=dot(point,uSunObj),r2=R_GROUND*R_GROUND,column=0.0;
  float ceiling=cloudDeckTop(cloudRegime(p,uv),stormCover(p));
  float dh=(ceiling-CLOUD_BASE)/float(CLOUD_SHADOW_STEPS);
  float radius=R_GROUND+CLOUD_BASE;
  float lo=-pl+sqrt(max(pl*pl+radius*radius-r2,0.0)),saved=gFpKm;
  for(int j=0;j<CLOUD_SHADOW_STEPS;j++){
    float rc=R_GROUND+CLOUD_BASE+(float(j)+1.0)*dh;
    float hi=-pl+sqrt(max(pl*pl+rc*rc-r2,0.0)),lengthKm=max(hi-lo,0.0);
    vec3 samplePoint=point+uSunObj*((lo+hi)*0.5),q=normalize(samplePoint);
    float localSun=dot(q,uSunObj);
    gFpKm=max(footprintKm,lengthKm*sqrt(max(1.0-localSun*localSun,0.0))*0.5);
    vec2 sampleUv=equirectUv(q);float proc,mean;
    float cover=cloudMacroCover(q,sampleUv,dx,dy,proc,mean);
    column+=cloudDensityAtCover(samplePoint,cover,cloudRegime(q,sampleUv),proc)*lengthKm;
    lo=hi;
  }
  gFpKm=saved;
  return 1.0-exp(-column*uCloudExtinction);
}
`;

export const CLOUD_SHADOW_CACHE_GLSL=/* glsl */`
uniform sampler2D tCloudShadow;
uniform vec4 uCloudShadowWindow;
uniform float uCloudShadowReady,uCloudShadowSize;
float groundCloudShadow(vec3 point,vec2 uv,vec2 dx,vec2 dy,float footprintKm){
  float weight=0.0;vec2 q=vec2(0.0);
  if(uCloudShadowReady>0.5){
    vec4 win=uCloudShadowWindow;
    float u=uv.x+floor(win.x+win.z*0.5-uv.x+0.5);
    q=(vec2(u,uv.y)-win.xy)/win.zw;
    float edge=min(min(q.x,1.0-q.x),min(q.y,1.0-q.y));
    float cosLat=sqrt(max(0.0,1.0-pow(normalize(point).y,2.0)));
    float texelKm=max(win.z*2.0*PI*R_GROUND*cosLat,win.w*PI*R_GROUND)/uCloudShadowSize;
    // The density's finest kilometre-scale features do not require sub-metre shadow texels.
    float ratio=texelKm/max(footprintKm,0.025);
    weight=smoothstep(0.0,0.04,edge)*(1.0-smoothstep(2.0,3.0,ratio));
    if(weight>0.999)return texture2D(tCloudShadow,q).r;
  }
  float exact=cloudShadowField(point,uv,dx,dy,footprintKm);
  if(weight<=0.0)return exact;
  return mix(exact,texture2D(tCloudShadow,q).r,weight);
}
`;
