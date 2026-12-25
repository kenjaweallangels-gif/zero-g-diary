/** Keep the existing Earth shading, but distinguish ray proxy from physical ground.
 * The near sector uses real vertices and their normals; the globe uses analytic MSL rays. */
export function projectGroundFragment(source, mode) {
  if(mode==='sector')return /* glsl */`
uniform sampler2D tSurfaceDay;
uniform vec4 uSurfaceDayBounds;
varying float vSurfaceHeight;
${source}`.replace('vec3 albedo = texture2D(tDay, vUv).rgb;', /* glsl */`
  vec2 surfaceUv = (vUv - uSurfaceDayBounds.xy) / uSurfaceDayBounds.zw;
  vec3 albedo = texture2D(tSurfaceDay, surfaceUv).rgb;`)
    .replace('float water = texture2D(tWater, vUv).r;', 'float water = 1.0 - smoothstep(.1, 2.0, vSurfaceHeight);');
  return /* glsl */`
uniform mat3 uGroundInv;
uniform mat4 uGroundProjection;
uniform vec4 uSurfaceBounds;
uniform float uSurfaceActive;
${source}`.replace('void main() {', /* glsl */`
void main() {
  vec3 rayDirection = atmosphereViewRay();
  vec2 surfaceRay = atmosphereCameraSphere(cameraPosition - uEarthCenter, rayDirection, R_GROUND);
  if (surfaceRay.x <= 0.0 || surfaceRay.x > surfaceRay.y) discard;
  vec3 groundWorld = cameraPosition + rayDirection * surfaceRay.x;
  vec3 groundNormal = normalize(groundWorld - uEarthCenter);
  vec3 groundObject = uGroundInv * groundNormal;
  vec2 groundUv = equirectUv(groundObject);
  if(uSurfaceActive > .5 && all(greaterThanEqual(groundUv,uSurfaceBounds.xy)) &&
      all(lessThanEqual(groundUv,uSurfaceBounds.xy + uSurfaceBounds.zw))) discard;
  vec4 groundClip = uGroundProjection * viewMatrix * vec4(groundWorld, 1.0);
  gl_FragDepth = clamp(.5 * groundClip.z / groundClip.w + .5, 0.0, 1.0);
  // Main-scope values shadow proxy varyings. Shading functions take explicit positions/UVs.
  vec3 vWorldPos = groundWorld;
  vec3 vObjPos = groundObject * R_GROUND;
  vec3 vNormalW = groundNormal;
  vec3 vTangentW = transpose(uGroundInv) * sphereTangent(groundObject);
  vec2 vUv = groundUv;
`);
}

export const SURFACE_VERTEX=/* glsl */`
uniform vec3 uSurfaceAnchor;
attribute float surfaceHeight;
varying float vSurfaceHeight;
varying vec3 vWorldPos, vObjPos, vNormalW, vTangentW;
varying vec2 vUv;
void main(){
  vSurfaceHeight=surfaceHeight;
  vObjPos=position+uSurfaceAnchor;
  vec4 world=modelMatrix*vec4(position,1.0);
  vWorldPos=world.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);
  vec3 radial=normalize(vObjPos);
  vec3 tangent=vec3(radial.z,0.,-radial.x);
  vTangentW=normalize(mat3(modelMatrix)*tangent);
  vUv=uv;gl_Position=projectionMatrix*viewMatrix*world;
}`;
