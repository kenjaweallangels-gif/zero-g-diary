// ESO/S. Brunier photographic sky. Source pixels are unchanged; this is an approximate display registration.
// Thirty bright catalogue stars fitted a rigid orientation, then 142 held-out stars checked local peaks.
// Median residual ~0.109 degrees: broad diffuse background only, not telescope astrometric truth.
export const SKY_PANORAMA=Object.freeze({file:'textures/sky/milkyway_eso0932a.jpg',credit:'ESO/S. Brunier',
 source:'https://www.eso.org/public/images/eso0932a/',licence:'CC BY 4.0',width:6000,height:3000,
 cube:Object.freeze({path:'textures/sky/cube-v1/',faces:Object.freeze(['px.jpg','nx.jpg','py.jpg','ny.jpg','pz.jpg','nz.jpg']),size:1536,manifest:'textures/sky/cube-v1/manifest.json'}),
 // Bright historical Solar System sources: nearly on the ecliptic, unlike registered bright stars.
 // Repair only their local photographic background; live planet proxies keep their current ephemerides.
 transients:Object.freeze([Object.freeze([.462666666667,.592,36,64]),Object.freeze([.308,.824,36,64])]),
 repair:Object.freeze({file:'textures/sky/transient_background_gaia.png',width:384,height:192,source:'https://svs.gsfc.nasa.gov/4851/',credit:'NASA/GSFC/SVS; ESA/Gaia/DPAC; Ernie Wright'}),
 sha256:'60400c92c54b7c1bd12299c69e83b16e5b6256e7dabacc478c021758ecd28179',
 eciToPanorama:Object.freeze([-0.001967989563, -0.891045247778, -0.453910226068, 0.479664407966, -0.399126115099, 0.781422037079, -0.877449817788, -0.21618674941, 0.428188167302])});
