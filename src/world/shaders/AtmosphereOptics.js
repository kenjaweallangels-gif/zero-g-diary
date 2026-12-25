// Shared radial optical profile in kilometres; not an aerodynamic density model.
export const ATMOSPHERE_OPTICAL_CONSTANTS_GLSL = /* glsl */`
const float R_GROUND = 6371.0;
const float R_ATMO = 6471.0;
const float H_R = 8.0;                                   // Rayleigh scale height (km)
const float H_M = 1.2;                                   // Mie scale height (km)
const vec3 BETA_R = vec3(5.8e-3, 13.5e-3, 33.1e-3);      // Rayleigh scattering (1/km) at sea level
const vec3 BETA_M = vec3(3.0e-3);                        // Mie scattering (1/km) at sea level
const vec3 EXT_R = BETA_R;
const vec3 EXT_M = vec3(3.0e-3 * 1.11);                  // Mie extinction (scattering + absorption)
const vec3 EXT_O3 = vec3(0.65e-3, 1.881e-3, 0.085e-3); // Chappuis-band absorption, 1/km at peak density
const float MIE_G = 0.76;
`;

// Existing Chapman approximation, retained for atmosphere radiance; the star overlay integrates the same density profile.
export const ATMOSPHERE_COLUMN_GLSL = /* glsl */`
float chapman(float X, float h, float mu) {
  float c = sqrt(X + h);
  if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-h);
  float x0 = sqrt(1.0 - mu * mu) * (X + h);
  if (x0 < X) return 1.0e4;                          // the ray runs into the ground: opaque
  return 2.0 * sqrt(x0) * exp(X - x0) - c / (1.0 - c * mu) * exp(-h);
}
`;
