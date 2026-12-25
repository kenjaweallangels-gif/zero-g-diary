# Texture and data credits

Observation distance subset (28 October 2026): `data/sky/distances.json` contains
approximate numerical facts from the primary NASA Hubble Messier/Caldwell pages,
NASA's Small Magellanic Cloud/Horsehead pages and the
[Stellarium DSO 3.23 catalogue](https://github.com/Stellarium/stellarium/blob/master/nebulae/default/catalog.txt).
The latter source explicitly declares kpc for all distances. Attribution, individual
URLs, row identities, exclusions and snapshot SHA256 are retained in
`data/sky/distance-sources.json`; the derived fact subset carries the source's
GPL v2 text (`data/sky/LICENSE-distance-subset.txt`). No source photographs
are copied by this distance import. `star_targets.json.distancePc` retains the
existing approximate HYG catalogue values (David Nash/astronexus, CC BY-SA 4.0;
`data/sky/LICENSE-HYG.txt`), excluding its missing-parallax sentinel.

Named-star alignment: the historical 27 October base-only receipt
`data/sky/star_target_alignment.json` records 3,368 targets in `data/stars.bin`.
The 29 October supplement `data/sky/telescopic_stars.json` adds 68 named targets by
**explicit HIP identity**, leaving 18 preserved names without a confirmed rendered
counterpart. A fallback name ID is not treated as a HIP identity. Positions are the
source's J2000 coordinates; proper-motion, parallax and aberration propagation are
not implemented.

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
* `earth/tiles/m10/rRcC.jpg` (ultra) — the same October image at full resolution in 18° tiles (rows 72°N–72°S),
  streamed around the sub-station point. Public domain.
* `earth/earth_night_8192.jpg` (high, ultra), `earth/earth_night_4096.jpg` — NASA Earth Observatory, Black Marble 2016
  (3 km/pixel), city lights only (the blue terrain background removed), grey. Public domain.
* `earth/earth_clouds_8192.jpg` (high, ultra), `earth/earth_clouds_4096.jpg` — NASA Visible Earth "cloud_combined"
  8192×4096, single channel. Public domain.
* `earth/earth_water_8192.png` (high, ultra), `earth/earth_water_4096.png` — water fraction per texel: ocean from
  GEBCO_08 bathymetry (`gebco_08_rev_bath_21600x10800.png`, NASA Visible Earth) and the Blue Marble colour where the
  bathymetry saturates, lakes and reservoirs (polygons) and rivers (lines, width by scale rank) rasterised from
  Natural Earth 1:10m `rivers_lake_centerlines_scale_rank`, `lakes` and the Europe / North America supplements
  (naturalearthdata.com, public domain). GEBCO Compilation Group (free use with attribution).
* `earth/earth_aux_2048.png` — land fraction, ocean depth (GEBCO_08 bathymetry) and land elevation (GEBCO_08
  `gebco_08_rev_elev_21600x10800.png`) for the shaders and the weather placement.
* `earth/earth_normal_4096.jpg`, `earth/earth_normal_2048.jpg` — relief normal maps computed from GEBCO_08 elevation
  (vertical exaggeration 18 at 4K). GEBCO Compilation Group.
Sky, Moon and planets use the individual sources credited below. The runtime star
field is derived by `tools/observatory-stars.py` and `tools/build-telescopic-stars.py`:

* `data/stars.bin` — the unchanged 41,411 records from d3-celestial `stars.8.json`.
* `data/sky/stars_telescopic.bin` — 76,805 additional records from d3-celestial
  [`stars.14.json`](https://github.com/ofrohn/d3-celestial/blob/master/data/stars.14.json),
  excluding the base by HIP identity. d3-celestial identifies its stellar source as
  **XHIP (Anderson & Francis 2012), CDS V/137D**. Distribution: © Olaf Frohn,
  BSD-3-Clause (`data/sky/LICENSE-d3-celestial.txt`), with XHIP attribution retained.
  Source SHA-256, derived SHA-256, counts, magnitude range and named links are in
  `data/sky/telescopic_stars.json`. This is an incomplete XHIP sample, not a complete
  Gaia deep sky. Missing B−V values (1,227 sources) remain unmeasured and display neutral
  white. Telescope loading and presentation fade retain the base point-source shader,
  magnitude law and approximate exposure calibration. No stellar surfaces are synthesized.
* `data/sky/star_names.json`, `data/sky/constellations.json` — d3-celestial (© Olaf Frohn, BSD-3-Clause,
  `data/sky/LICENSE-d3-celestial.txt`): IAU / Russian star names, stick figures, IAU boundaries, Russian names; plus
  the IAU WGSN star names.
* `data/sky/dso.json` — OpenNGC (Mattia Verga, https://github.com/mattiaverga/OpenNGC), **CC BY-SA 4.0**; Russian
  names added.
* `sky/milkyway_{8192,4096,2048}.jpg` — NASA/Goddard Space Flight Center Scientific Visualization Studio, Deep Star
  Maps 2020 (https://svs.gsfc.nasa.gov/4851), the Gaia DR2 sky without the Hipparcos-2 / Tycho-2 stars (Gaia DR2:
  ESA/Gaia/DPAC), re-projected to the project's RA/Dec convention. NASA imagery, free to use with credit.
* `moon/moon_color_*.jpg`, `moon/tiles16k/moon_color16k_*.jpg` — NASA's Scientific Visualization Studio, CGI Moon Kit
  (https://svs.gsfc.nasa.gov/4720), LRO LROC WAC colour mosaic (NASA/GSFC/Arizona State University). Public domain.
* `moon/moon_normal_*.jpg`, `moon/tiles16k/moon_normal16k_*.jpg`, `moon/moon_height_{2048,4096}.bin` — computed
  from LOLA (LRO Lunar Orbiter Laser Altimeter, NASA/GSFC) 64 px/deg elevation, CGI Moon Kit. Public domain.
* `planets/{mercury,venus_clouds,mars}_{2048,4096}.jpg`, `planets/{saturn,uranus,neptune}_2048.jpg`,
  `planets/saturn_ring_2048x64.png` — Solar System Scope (INOVE, https://www.solarsystemscope.com/textures/),
  **CC BY 4.0**.
* `planets/jupiter_cassini_3600.jpg` — NASA/JPL/Space Science Institute, PIA07782 (Cassini). Public domain.
* `dso/*.jpg` — deep-sky images, each **CC BY 4.0**, re-projected (gnomonic, north up) and background-subtracted:
  * `dso_m1.jpg` (M1) — NASA , ESA and Allison Loll/Jeff Hester (Arizona State University). Acknowledgement: Davide De Martin ( ESA / Hubble ) — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic0515a/
  * `dso_m8.jpg` (M8) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0936a/
  * `dso_m13.jpg` (M13) — T.A. Rector (University of Alaska Anchorage) and H. Schweiker (WIYN and NOIRLab/ NSF /AURA) — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m13kpno4m/
  * `dso_m16.jpg` (M16) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0926a/
  * `dso_m17.jpg` (M17) — ESO/INAF-VST/OmegaCAM. Acknowledgement: OmegaCen/Astro-WISE/Kapteyn Institute — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1119a/
  * `dso_m20.jpg` (M20) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0930b/
  * `dso_m27.jpg` (M27) — T.A. Rector (University of Alaska Anchorage) and H. Schweiker (WIYN and NOIRLab/ NSF /AURA) — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m27-kpno-mayall-4-m/
  * `dso_m31.jpg` (M31) — NASA , ESA , Digitized Sky Survey 2 (Acknowledgement: Davide De Martin) — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic1502b/
  * `dso_m33.jpg` (M33) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1424a/
  * `dso_m42.jpg` (M42) — ESO/G. Beccari — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1723a/
  * `dso_m45.jpg` (M45) — NOIRLab/NSF/AURA/T.A. Rector (University of Alaska Anchorage), R. Cool (University of Arizona) and WIYN — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m45/
  * `dso_m51.jpg` (M51) — K. Rhode, M. Young and WIYN/NOIRLab/ NSF /AURA/ — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao1309a/
  * `dso_m57.jpg` (M57) — NASA, ESA, and C. Robert O’Dell (Vanderbilt University). — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic1310a/
  * `dso_m64.jpg` (M64) — NOIRLab/ NSF /AURA — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-02330/
  * `dso_m77.jpg` (M77) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1720a/
  * `dso_m78.jpg` (M78) — ESO/Igor Chekalin — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1105a/
  * `dso_m81.jpg` (M81) — T.A. Rector (University of Alaska Anchorage) and NOIRLab/ NSF /AURA/ — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m81m82/
  * `dso_m82.jpg` (M82) — T.A. Rector (University of Alaska Anchorage) and NOIRLab/ NSF /AURA/ — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m81m82/
  * `dso_m83.jpg` (M83) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0825a/
  * `dso_m101.jpg` (M101) — T.A. Rector (University of Alaska Anchorage) and H. Schweiker (WIYN and NOIRLab/ NSF /AURA) — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m101ubviha/
  * `dso_m104.jpg` (M104) — ESA/Hubble & NASA, K. Noll — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic2506a/
  * `dso_m7.jpg` (M7) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1406a/
  * `dso_m15.jpg` (M15) — NASA, ESA, Digitized Sky Survey 2 — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic1321b/
  * `dso_m44.jpg` (M44) — KPNO/NOIRLab/NSF/AURA/Tom Bash and John Fox/Adam Block — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao-m44bash/
  * `dso_ngc5139.jpg` (NGC 5139) — ESO/INAF-VST/OmegaCAM. Acknowledgement: A. Grado, L. Limatola /INAF-Capodimonte Observatory — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1119b/
  * `dso_ngc104.jpg` (NGC 104) — ESO/M.-R. Cioni/VISTA Magellanic Cloud survey. Acknowledgment: Cambridge Astronomical Survey Unit — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1302a/
  * `dso_lmc.jpg` (LMC) — CTIO/NOIRLab/NSF/AURA/SMASH/D. Nidever (Montana State University) Acknowledgment: Image processing: Travis Rector (University of Alaska Anchorage), Mahdi Zamani & Davide de Martin — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noirlab2030a/
  * `dso_smc.jpg` (SMC) — CTIO/NOIRLab/NSF/AURA/SMASH/D. Nidever (Montana State University) Acknowledgment: Image processing: Travis Rector (University of Alaska Anchorage), Mahdi Zamani & Davide de Martin — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noirlab2030b/
  * `dso_ngc3372.jpg` (NGC 3372) — ESO. Acknowledgement: VPHAS+ Consortium/Cambridge Astronomical Survey Unit — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1250a/
  * `dso_ngc7293.jpg` (NGC 7293) — NASA, NOAO, ESA, the Hubble Helix Nebula Team, M. Meixner (STScI), and T.A. Rector (University of Alaska Anchorage/NSF NOIRLab) — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noao0307a/
  * `dso_ngc2070.jpg` (NGC 2070) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1816a/
  * `dso_ngc5128.jpg` (NGC 5128) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso1221a/
  * `dso_ngc253.jpg` (NGC 253) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso9903a/
  * `dso_ngc4755.jpg` (NGC 4755) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0940b/
  * `dso_b33.jpg` (Horsehead Nebula) — ESO — CC BY 4.0 (ESO) — https://www.eso.org/public/images/eso0202a/
  * `dso_ngc2237.jpg` (NGC 2237) — CTIO/NOIRLab/DOE/NSF/AURA Image Processing: T.A. Rector (University of Alaska Anchorage/NSF NOIRLab), D. de Martin & M. Zamani (NSF NOIRLab) — CC BY 4.0 (NOIRLab) — https://noirlab.edu/public/images/noirlab2424a/
  * `dso_ngc6543.jpg` (NGC 6543) — ESA , NASA , HEIC and The Hubble Heritage Team ( STScI / AURA ) — CC BY 4.0 (ESA/Hubble) — https://esahubble.org/images/heic0414a/
* Ephemeris constants (src/core/Ephemeris.js): JPL Solar System Dynamics (approximate planetary elements, Standish &
  Williams 1992; physical parameters), IAU WGCCRE 2009 rotation models (Archinal et al. 2011), Meeus, Astronomical
  Algorithms (2nd ed.), Mallama & Hilton 2018 magnitudes.

Weather (cloud evolution, tropical cyclones, thunderstorms and lightning), aurora and everything else in the scene
(station, ships, suit, HUD, materials) is procedural and generated at runtime.

## Coordinate overlays

Earth: Natural Earth, public domain, https://www.naturalearthdata.com/about/terms-of-use/.
Moon: USGS/IAU Gazetteer, LOLA 2011 east-positive planetocentric coordinates, https://planetarynames.wr.usgs.gov/GIS_Downloads.
Original source bytes, retrieval date and SHA-256 are recorded by tools/fetch-observatory-catalogs.py.
Named-star metadata was recovered from preserved WIP; runtime directions are explicitly
joined to the d3-celestial XHIP base/supplement as documented above. HYG distances remain
a separate approximate metadata field.
DSO catalogue is OpenNGC CC BY-SA 4.0; derived catalogue retains that licence.

## Ocean reflectance references (27 October 2026)

The shader implementation is project code. Water slope variances follow Cox & Munk (1954),
section 6.3, [original paper](https://userpages.umbc.edu/~martins/phys650/Cox%20and%20Munk%20Glint%20paper.pdf).
Visual comparison: NASA/JSC ISS062-E-44814, [Mediterranean Sunglint](https://science.nasa.gov/earth/earth-observatory/mediterranean-sunglint/).
The reference photograph is used for QA, not embedded as a planetary surface texture.


## Verified telescope fields, 28 October 2026

The original37 observation JPEGs remain byte-identical. The26 files in
`dso/detail/` are coordinate-registered storage/detail derivatives of the same
credited public observations; `dso/survey/` contains their coarse counterparts.
They are generated by `tools/prepare-dso-detail.py`; their original source,
registration and hashes are recorded in `data/sky/dso_images.json`. No AI pixels
or invented observation detail are included in these files.

`dso/survey-fields/` contains120 actual J-band fields from NASA SkyView/2MASS,
with the exact J2000 TAN query, field size, source SHA256 and survey identity in
`data/sky/dso_images.json`. They are infrared archive products, not visible-light
ocular exposures. Each displayed field retains the short2MASS attribution.
Source/acknowledgment: https://irsaproxy1.ipac.caltech.edu/data/2MASS/docs/releases/allsky/doc/sec1_8b.html
and https://irsa.ipac.caltech.edu/data/2MASS/docs/gallery/index.html .

This publication makes use of data products from the Two Micron All Sky Survey,
which is a joint project of the University of Massachusetts and the Infrared
Processing and Analysis Center/California Institute of Technology, funded by the
National Aeronautics and Space Administration and the National Science Foundation.

`sky/transient_background_gaia.png` contains two registered local star-background
fields from NASA/GSFC/SVS Deep Star Maps2020, https://svs.gsfc.nasa.gov/4851/ .
Credit: NASA/GSFC/SVS; ESA/Gaia/DPAC; Ernie Wright. The fields replace two historical
planet spots in the approximate ESO panorama registration. Display means are
matched locally; the rest of the original panorama is unchanged. Rebuild with
`tools/prepare-sky-transient-background.mjs` and
`tools/finish-sky-transient-background.py`; no synthetic stars or AI pixels.

The three following files preserve the original ESA/Hubble AVM camera plate,
rotation and reference pixel, with a maximum3072px storage LOD. They are archival
composite observations; their original bands are listed in the runtime caption.
Licence: CC BY4.0, https://esahubble.org/copyright/ . Source images are resized
only where required; no generative sharpening, cropping or neural outpainting.
Rebuild with `python3 tools/intake-dso-publications.py --fetch`.

* `publication/potw2235a.jpg` (M74) — ESA/Hubble & NASA, R. Chandar. https://esahubble.org/images/potw2235a/

* `publication/heic2411b.jpg` (M87) — NASA, ESA, A. Lessing (Stanford University), E. Baltz (Stanford University), M. Shara (AMNH), J. DePasquale (STScI). https://esahubble.org/images/heic2411b/

* `publication/heic1302a.jpg` (M106) — NASA, ESA, the Hubble Heritage Team (STScI/AURA), and R. Gendler (for the Hubble Heritage Team). Acknowledgment: J. GaBany. https://esahubble.org/images/heic1302a/
