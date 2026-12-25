# Texture and data credits

* `station/reflections/meridian-128.{rgba16f,json}` — locally generated linear HDR
  CubeUV reflection data from Aurora's actual MERIDIAN/node2/node3 geometry,
  materials and existing light proxies. No external photograph is embedded.
  Existing scene/texture credits and licences below still apply. Reproduce on a
  free NVIDIA device with `GPU=1 GPU_BACKEND=gl HEADED=1
  BAKE_DIR=public/textures/station/reflections node tools/room-reflection-probe-app.mjs`.
  The manifest records source hashes, frame, lights, pixel layout and checksum.
  It is a static work-light snapshot seeded by the former procedural environment,
  without exterior radiance, moving reflections or parallax correction.

* `station/micro_polymer.png`, `station/micro_elastomer.png` — original Aurora procedural
  manufacturing data, project ISC licence. Reproducible generator:
  `tools/bake-polymer-surfaces.mjs`; physical-scale assumptions, packing and SHA-256:
  `station/polymer-detail.json`. These are mathematical material data, not photographs of
  certified flight samples. They contain no baked illumination, dirt or moisture.

* `public/data/ephemeris-2026.json` — geometric geocentric J2000 vectors and velocities from NASA/JPL
  Horizons, Sun every 6 h / Moon every 1 h throughout 2026; offline cubic-Hermite cache.
  Fetcher: `tools/fetch_ephemeris.py`; original API answers, requests and hashes:
  `art-source/astronomy/horizons/`. Documentation: https://ssd-api.jpl.nasa.gov/doc/horizons.html .
* Visual acceptance photos (QA bundle, not game textures): NASA/JSC ISS007-E-10974,
  ISS023-E-057948, ISS023-E-058455, ISS037-E-017170 (Karen Nyberg), ISS036-E-036607 (Karen Nyberg),
  ISS060-E-071360. Source links and publication/crop notes are in `shots/reference/selected.json`
  and `docs/handoff/visual-scores-1.2.0.json`. NASA public imagery; no NASA endorsement implied.

All Earth files are built by `tools/prepare_earth_textures.py` from the sources fetched by `tools/fetch_earth_sources.sh`.

* `earth/season/earth_mMM_4096.jpg` (all presets: the two months bracketing the sim date are blended at load, 'lite'
  loads the nearest one) — NASA Visible Earth, Blue Marble Next Generation 2004 monthly mosaics without topography
  shading or bathymetry (`world.2004MM.3x5400x2700.jpg`), resized; June (not published at that size) is the mean of May
  and July. Sea ice composited over the ocean from the NSIDC Sea Ice Index (G02135, version 4) monthly sea-ice
  concentration 2024, 25 km polar stereographic grids (Fetterer, F. et al., National Snow and Ice Data Center), broken
  into floes by procedural noise. Public domain (NASA); NSIDC data are free to use with attribution.
* `earth/earth_base_m10_8192.jpg` (high, ultra) — Blue Marble Next Generation, October 2004, 21600×10800 original
  (`world.200410.3x21600x10800.jpg`) resized, with the October sea ice. The seasonal difference of the 4K months is
  added to it at load. Public domain.
* `earth/tiles/day/rRRcCC.webp` (ultra) — the same October 2004 imagery at full resolution (500 m, the 8 tiles
  `world.200410.3x21600x21600.[A-D][12].jpg`), cut into 5° tiles of 1200×1200 (land and inland water, 75°N–75°S),
  streamed around the camera's sub-point. Public domain.
* `earth/tiles/night/rRRcCC.webp` (high, ultra) — NASA Black Marble 2016 at 500 m (`BlackMarble_2016_[A-D][12].jpg`),
  city lights only, grey, 5° tiles of lit areas. Public domain.
* `earth/tiles/relief/rRRcCC.webp` (high, ultra), `earth/earth_relief_8192.webp`, `earth/earth_relief_2048.webp` —
  terrain slopes and heights (~1 km tiles, 5 km / 20 km global) resampled from the AWS Terrain Tiles (Mapzen
  "terrarium", zoom 7; https://registry.opendata.aws/terrain-tiles/), which combine SRTM (NASA, public domain),
  GMTED2010 (USGS, public domain), ETOPO1 (NOAA, public domain) and other open sources; GEBCO_08 elevation where no tile
  exists. Fetched by `tools/fetch_terrain_tiles.py`.
* `earth/tiles/manifest.json` — list of the tiles present per layer.
* `earth/earth_night_8192.jpg` (high, ultra), `earth/earth_night_4096.jpg` — NASA Earth Observatory, Black Marble 2016,
  area average of the 500 m city lights (the blue terrain background removed), grey. Public domain.
* `earth/earth_clouds_8192.jpg` (high, ultra), `earth/earth_clouds_4096.jpg` — NASA Visible Earth "cloud_combined"
  8192×4096, single channel. Public domain.
* `earth/earth_water_8192.png` (high, ultra), `earth/earth_water_4096.png` — water fraction per texel: ocean from
  GEBCO_08 bathymetry (`gebco_08_rev_bath_21600x10800.png`, NASA Visible Earth) and the Blue Marble colour where the
  bathymetry saturates, lakes and reservoirs (polygons) and rivers (lines, width by scale rank) rasterised from
  Natural Earth 1:10m `rivers_lake_centerlines_scale_rank`, `lakes` and the Europe / North America supplements
  (naturalearthdata.com, public domain). GEBCO Compilation Group (free use with attribution).
* `earth/earth_aux_2048.png` — land fraction, ocean depth (GEBCO_08 bathymetry) and land elevation (GEBCO_08
  `gebco_08_rev_elev_21600x10800.png`) for the shaders and the weather placement.
* `earth/earth_normal_2048.jpg` ('lite') — relief normal map computed from GEBCO_08 elevation. GEBCO Compilation Group.
* `sky/moon_1024.jpg` — NASA Scientific Visualization Studio, LRO LROC colour mosaic (CGI Moon Kit). Public domain.
* The native lunar displacement and surface normal maps derive from LRO's Lunar Orbiter Laser Altimeter elevation grid, distributed by NASA's Scientific Visualization Studio. Ernie Wright produced the visual data with Noah Petro. The conversion in `ue5/tools/prepare_lunar_relief.py` preserves elevations relative to the 1737.4 km sphere. [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/)
* `sky/milkyway_2048.png` and `data/stars.bin` — generated by `tools/build_sky_data.py` from the d3-celestial
  data set (© Olaf Frohn, BSD-3-Clause, see `data/LICENSE-d3-celestial.txt`): 41 411 stars to magnitude 8
  (positions, magnitude, B-V colour) and Milky Way isophote contours.

The additional `data/sky/stars_telescopic.bin` is the29October XHIP/d3-celestial
supplement,76,805 source records excluding the accepted base by HIP identity.
BSD-3-Clause/Olaf Frohn and XHIP attribution, hashes, epoch and colour limitations
are documented in `OBSERVATORY-CREDITS.md` and `data/sky/telescopic_stars.json`.

Weather (cloud evolution, tropical cyclones, thunderstorms and lightning), aurora and everything else in the scene
(station, ships, suit, HUD, materials) is procedural and generated at runtime.

## Station and ship surfaces (`station/`)

Built by `tools/bake_station_textures.py` (procedural panel layout, seams, rivets, stencils, wear and grime) from
CC0 PBR materials/masks fetched by `tools/fetch_station_textures.py` from ambientCG (https://ambientcg.com, Creative
Commons CC0 1.0 Universal): Foil002, Foil001 (MLI crinkle), Fabric060 (procedural fabric proxy), Plastic013A (paint
orange-peel micro normal), Scratches001-004 (paint wear masks), Metal009, Metal032 (brushed / machined aluminium).
`<set>_{albedo,normal,orm}.jpg` are 4K (hull) or 2K, `*_2k.jpg` half size. ORM = AO / roughness / metalness.

`station/micro_{paint,metal,cloth,foil,rubber}.png` are 1024² linear packed normal-XY / roughness / cavity-AO
derivatives of those same CC0 materials. Reproduce with `python3 tools/bake_surface_microdetail.py`.
No baked lighting or new photographic imagery is introduced. Projection uses designed metre-scale tiles
(0.035–0.240 m), shared across interior/exterior surface families, with mipmapping and anisotropic filtering.
`station/micro-detail.json` records source, physical design scale, packing and uncompressed mip estimates.

`station/micro_upholstery.png` is an authored periodic woven-fabric **data map**, generated by
`python3 tools/bake_observatory_weave.py` under the project's ISC licence. Its 1024² linear channels
are normal XY / roughness / inter-yarn occlusion; no photograph, baked light or imported artwork.
`station/upholstery-detail.json` documents the 0.9 mm yarn pitch and 0.1152 m tile. This illustrates
dry flame-resistant upholstery; it is not a measured or certified flight textile. Existing CC0 foil
maps are reused at metre-scale UVs on the observatory's individually returned blanket panels.

`station/micro_finecloth.png` is a separate project-ISC authored **plain-weave data map** from
`tools/bake_technical_cloth.py`: 512² linear normal XY / roughness / inter-yarn occlusion. The 0.35 mm
yarn pitch, 22 µm nominal relief and response are design assumptions, recorded in `finecloth-detail.json`.
The close weave and matte appearance refer to NASA/SP-2015-624, chapter VII, figures 28–29
([NASA NTRS](https://ntrs.nasa.gov/citations/20160000818)), showing white and blue Nomex samples used
as foam containment in crew quarters. No NASA image pixels are incorporated or redistributed.
This is neither a measured Nomex/Beta-cloth scan nor a flight-qualified material. It is used for packed
bedding and personal soft containers; coarse seat upholstery and load-bearing tape keep separate finishes.

[ambientCG labels Fabric060 as procedural](https://ambientcg.com/view?id=Fabric060). Its legacy
`beta_cloth`/`micro_cloth` derivatives remain generic visual proxies, not scans of flight Beta cloth.
Downloaded source archives default to project `art-source/station-materials` on D, not the root disk.

`station/micro_coating.png` and `coating-detail.json` are similarly authored project-ISC data,
generated by `tools/bake_observatory_coating.py`: periodic sub-millimetre orange peel with nominal
12 µm RMS relief on a 0.16 m tile. This clean coating does not paint arbitrary scratches, dirt or
lighting onto every cabin panel; its physical scale is an authored design assumption.

The five authored packed maps (upholstery, fine cloth, coating, polymer, elastomer) use OpenGL +Y
normal data for PNG rows pointing down and `Texture.flipY=true`. Their generators record this
convention. The October source correction changes only normal Y; normal X, roughness and cavity
are unchanged. The existing ambientCG derivatives are not inverted by this correction.

## Authored common-cargo sewing tape (28 October 2026 source WIP)

`station/cargo_sewn_tape_{albedo,normal,orm}.png`: project-authored procedural maps,
project ISC licence. Reproduce with `python3 tools/bake-sewn-tape.py`; hashes and
physical design scales are in `station/cargo-sewn-tape.json`. Two stitch rows,
needle impressions and weave affect colour, tangent normals and roughness/AO.
The thread relief is shading only. The closed tape geometry follows the actual
packed-fabric triangles. No real photograph pixels or measured flight-textile
parameters are included. NASA `iss067e379057` and
[ESA/NASA Inside Leonardo](https://www.esa.int/ESA_Multimedia/Images/2015/05/Inside_Leonardo)
are construction-class references only; source photos remain reference artifacts.

## Atmosphere and weather model (M1)

No live weather feed is used. NASA cloud imagery is an initial coverage field; regional winds,
3-D cloud density and evolution are procedural and share simulation time. The atmosphere keeps
physical altitude scales (Rayleigh/Mie + a column-equivalent stratospheric ozone approximation).
Reference descriptions: NASA [atmospheric layers](https://science.nasa.gov/earth/earth-atmosphere/earths-atmosphere-a-multi-layered-cake/)
and [Aura ozone](https://science.nasa.gov/mission/aura/ozone/). These are model references, not new image assets.

## Observatory 1.3.0

Additional lunar, planetary and archive DSO assets, coordinate catalogues and their licences: [OBSERVATORY-CREDITS.md](OBSERVATORY-CREDITS.md). Live Earth/Moon images are rendered from the scene; DSO archive photographs remain explicitly marked and credited.

## Historical photographic sky background (retained QA reference)

* `sky/milkyway_eso0932a.jpg`: **ESO/S. Brunier**, [The Milky Way panorama](https://www.eso.org/public/images/eso0932a/),
  6000×3000 visible-light panorama, [CC BY 4.0](https://www.eso.org/public/outreach/copyright/).
  Source https://cdn.eso.org/images/large/eso0932a.jpg. The JPEG pixels are unmodified.
  The former runtime used `sky/cube-v1/{px,nx,py,ny,pz,nz}.jpg`, derived by
  `tools/bake-sky-cube.py` with four linear-light samples per texel. This removes the
  lat-long pole filtering singularity. The underlying JPEG is unchanged.
  Two small historical bright-planet patches use the existing registered NASA/ESA
  Gaia fields, calibrated to local background quartiles rather than bright-star means.
  This is a display derivative, with no AI alteration or absolute photometry claim.
  The public 18-million-pixel version is used, not the restricted 800-million-pixel original.
  This historical stitched panorama includes photographic stars; its two obvious bright Solar System
  sources are suppressed in the cube derivative. Its approximate registration is not a deep telescopic survey.
  Below 8° field the background fades; below 0.5° only the independent catalogue and digital DSO field remain.
  Live point-star and planet coordinates remain independent. The new runtime attribution follows the Gaia source below.
  `tools/fetch_sky_panorama.py` verifies the immutable download;
  `tools/sky-panorama-registration.py` records the approximate orientation fit and its limits.


Telescope detail derivatives,120 genuine2MASS-J archive fields, three original
AVM publication plates and the two local Gaia background repairs are documented
with complete source credits and processing scope in
[OBSERVATORY-CREDITS.md](OBSERVATORY-CREDITS.md), “Verified telescope fields”.

### Galley command reference photographs (29 October 2026)

NASA/Johnson Space Center, [ISS Panels](https://science.nasa.gov/3d-resources/iss-panels/),
two official 1024 px previews, archived with source URLs and SHA256 under
`art-source/references/galley-controls-2026-10-29/`. These are reference photographs
for rounded polymer control faces and assembled bezels, not game textures or
measured reflectance. The concave finger-face class is informed by NASA HIDH
section 10.4.2.1 and [NASA crew-interface guidance](https://www.nasa.gov/reference/10-0-crew-interfaces-vol-2/).
All new profiles, colours and optical parameters are authored project assumptions;
the existing project-authored polymer/elastomer detail maps are unchanged.

## Current Gaia faint-star background

`sky/gaia-v1/` (six3072px faces) and `sky/gaia-compact-v1/` (six1536px faces)
are derivatives of [NASA/SVS Deep Star Maps2020](https://svs.gsfc.nasa.gov/4851/),
`milkyway_2020_16k.exr` (16384×8192).
Credit: **NASA/Goddard Space Flight Center Scientific Visualization Studio;
ESA/Gaia/DPAC; visualization by Ernie Wright**.
Use follows [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)
and the source's required dataset credit; no endorsement is implied. This credit
is also shown in the ordinary HUD. No logos or third-party photographic plates
were introduced with this derivative.

`tools/decode-gaia-background.mjs` decodes the original linear EXR;
`tools/bake-gaia-sky.py` performs four linear-light samples per output texel and
saves sRGB JPEG97,4:4:4. Each manifest pins the source and output SHA256 values.
ICRF/J2000 orientation is native to this map. The16k source accumulates flux per
pixel; runtime gain16 restores the4k display reference, independently checked by
`tools/sky-flux-scale-test.py`. Gain and colour are not absolute photometry.
The foreground Hipparcos/Tycho layer is omitted in this source. The independent
base catalogue remains unchanged; coverage between magnitudes8 and11.5 is not
claimed complete. No AI-generated astronomical detail or new observations.

## Prepared wide-field sources (not current runtime textures)

`art-source/sky-context/v01/`: newly acquired Pan-STARRS DR1 i,r,g display RGB
HiPS source tiles and independent4degree TAN derivatives. CNRS/Université de
Strasbourg; the source properties declare ODbL-1.0
(<https://opendatacommons.org/licenses/odbl/1-0/>). Original data, complete
acknowledgements, all source URLs/hashes, recipe and derivative manifests are
included in that directory. Pan-STARRS/STScI dataset:
<https://registry.opendata.aws/mast-panstarrs/>. Different bands/colour stretches,
finite source resolution and actual survey defects remain; these are not
naked-eye colours, calibrated live photons or AI-generated new observations.
M42's central rectangular colour defect is rejected for presentation. The maps
and candidate composition helpers are not yet activated in the game.

## Native central archive patches

`dso/native/dso_m8_native.jpg` and `dso/native/dso_m42_native.jpg` are separate
registered central patches from the existing ESO observations eso0936a and
eso1723a, using the native largeJPEG rather than the publication/overview image.
Credit ESO and ESO/G.Beccari respectively; existing CC BY4.0ESO attribution
retained. Source URLs, exact JPEG dimensions/hashes and plate transforms:
`art-source/dso-native/v01/intake.json`; reproduction:
`tools/sky/prepare-native-patch.py`. No AI detail, sharpening or colour fit is
applied. Previous images remain unchanged. Coverage is central only; ordinary
EVA/overview sky is a separate unfinished task.

### Native UE5 faint stellar field

`sky/gaia_faint_8192.png` is an 8192 × 4096 derivative of the 16K linear
Milky Way map in ICRF/J2000. NASA/GSFC/SVS, Ernie Wright, ESA/Gaia/DPAC.
The conversion averages each 2 × 2 footprint in linear light with solid-angle
weights. [NASA/SVS Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/)

`sky/gaia_faint_photometry.json` records eight 0.35° Gaia DR2 cone queries.
Four fields set the V-band luminance scale and four measure the residuals.
The calculation estimates Johnson V from G and BP−RP and accounts for missing
colours by magnitude bin. The V ≥ 11.5 selection approximates the foreground
cut. The crowded field at RA 288°, Dec +15° differs by about half a magnitude.
Run `ue5/tools/prepare_galactic_field.py` with the original EXR to reproduce
the texture and calibration. [Gaia DR2 colour relationships](https://gea.esac.esa.int/archive/documentation/GDR2/Data_processing/chap_cu5pho/sec_cu5pho_calibr/ssec_cu5pho_PhotTransf.html) · [V-band illuminance scale](https://doi.org/10.1093/mnras/stu992)
