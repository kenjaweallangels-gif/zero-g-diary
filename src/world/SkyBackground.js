// Faint-star layer from NASA/SVS Deep Star Maps2020 (ESA/Gaia DR2).
// Bright Hipparcos/Tycho foreground is omitted by the source. Our independent
// magnitude8 catalogue supplies resolved points; the8..11.5 gap is not claimed
// complete. Colours/gain are display approximations, not absolute radiometry.
const faces=Object.freeze(['px.jpg','nx.jpg','py.jpg','ny.jpg','pz.jpg','nz.jpg']);
export const SKY_BACKGROUND=Object.freeze({
 credit:'NASA/SVS · ESA/Gaia/DPAC',source:'https://svs.gsfc.nasa.gov/4851/',
 width:16384,height:8192,
 // These source maps accumulate star flux per pixel: the16k samples have
 // 1/16 the mean of4k. Restore the same display reference after resampling.
 // This is resolution normalization, not an absolute luminance calibration.
 referenceWidth:4096,displayFluxScale:(16384/4096)**2,
 cube:Object.freeze({path:'textures/sky/gaia-v1/',faces,size:3072}),
 compactCube:Object.freeze({path:'textures/sky/gaia-compact-v1/',faces,size:1536}),
 // Already in ICRF/J2000 equatorial axes: no fitted photographic rotation.
 eciToPanorama:Object.freeze([1,0,0,0,1,0,0,0,1]),
});
