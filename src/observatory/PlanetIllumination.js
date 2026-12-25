import * as THREE from 'three';

const incident = 'getDirectionalLightInfo( directionalLight, directLight );';
const chunk = THREE.ShaderChunk.lights_fragment_begin;
if (!chunk.includes(incident)) throw new Error('Planet illumination: unsupported directional-light shader chunk');
const lights = chunk.replace(incident, `${incident}
    // Finite-body proxies are camera-scaled; their incident Sun direction remains physical ECI.
    directLight.direction = normalize(mat3(viewMatrix) * uPlanetSunDirection);`);

/** Preserve the standard surface BRDF and display irradiance, but use the Sun at this planet.
 * This corrects phase/terminator geometry, not absolute radiometry, finite-disc scattering or albedo maps.
 * Apply after other surface patches (Saturn's ring shadow); every body owns its uniform. */
export function planetIllumination(material) {
  const U = { uPlanetSunDirection: { value: new THREE.Vector3(0, 1, 0) } };
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey;
  const inherited = key === THREE.Material.prototype.customProgramCacheKey ? '' : key.call(material);
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform vec3 uPlanetSunDirection;')
      .replace('#include <lights_fragment_begin>', lights);
  };
  material.customProgramCacheKey = () => `${inherited}|planet-local-sun-v1`;
  material.userData.planetIllumination = 'Body-local incident direction; shared display irradiance';
  material.needsUpdate = true;
  return {
    uniforms: U,
    update(body, universe) {
      const direction = U.uPlanetSunDirection.value;
      universe.eciDirToRender(direction.copy(body.sunDir), direction).normalize();
    },
  };
}
