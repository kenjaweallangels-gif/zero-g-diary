# Earth clear-air optical tables

Generated locally by `tools/build-atmosphere-luts.mjs` from the project's authored
RGB Rayleigh/aerosol/triangular-ozone profile; no source photography or downloaded
model is included. Same redistribution terms as the project source.

Algorithm references (independent implementation, no copied shader code):

- Bruneton, *Precomputed Atmospheric Scattering: a New Implementation*, 2017:
  https://ebruneton.github.io/precomputed_atmospheric_scattering/
- Hillaire, *A Scalable and Production Ready Sky and Atmosphere Rendering
  Technique*, 2020: https://sebh.github.io/publications/egsr2020.pdf

`columns.f32` stores integrated density in kilometres in RGB; `multiple.f32`
stores an approximate isotropic higher-order radiance per unit solar irradiance.
RGBA Float32 little-endian; A is unused. Runtime converts to HalfFloat textures.
The included manifest pins the exact source, configuration and output hashes.
These are clear-air display coefficients, not live weather, calibrated spectra,
aerodynamic density or a thermal-survival model.
