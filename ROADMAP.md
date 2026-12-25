# Zero G Diary (Aurora) — Roadmap / План развития

**[English README](README.md)** · **[Русский README](README-RU.md)**

Zero G Diary is built in grounded, test-verified increments. Rather than abstract "space game" shortcuts, every milestone extends physical realism, human vulnerability, and real orbital beauty.

---

## Released / Active Foundations
- **Gen 1 · Laptop Edition (`1.8.0-rc.4`)** — Three.js 0.186 + WebGL 2 + Electron 44 (`497 MiB` AppImage). Runs on laptops and integrated GPUs.
- **Gen 2 · Portable C++17 Core** — 29 dependency-free headers verified by **10 CTest suites** (`g++`, `clang++`, `MSVC`) plus `drift-demo` CSV experiment (including R4 EVA radiator servicing / two-body impact physics, VECTOR training breach gas-loss clamp, and `NarrativeCore.h` / `native-narrative-campaign` for *Kepler Shift*).
- **Gen 2 · UE5 Public Alpha (`0.3.0-alpha.2`, Linux x64)** — Native UE 5.8.3 (`Vulkan SM6`, Win64 scripts ready): Istok laboratory, optical photometer (`900 s` eclipse curve), Meridian living quarters, privacy doors, drawers, H1 cockpit with live telemetry, body/eye alignment fix, portal-aware lighting culling, and `1,140/1,140` runtime checks.

---

## Phase 1 · The Abyss, Real Sky & Precision Optics (`0.4.0`)
- Verified catalog stars (41,411 main catalog + 76,805 telescopic stars) and ESO/S. Brunier Milky Way with real dark-adaptation threshold shifts near sunlit Earth vs eclipse.
- Seamless `1× → 10× → archive detail` spherical observatory zoom with 160 registered DSO plates, Earth-limb occlusion, sun guard, and PNG/WebM (`libwebm`) recording.
- EVA helmet `1×–1000×` optical zoom and long-range station tracking up to 3,000 km.

## Phase 2 · From the Rotating Deck into Open Vacuum (`0.5.0`)
- Complete 42-zone hull, hatch, and collision rework across zero-g axial modules and the artificial-gravity rotating ring (including Coriolis drift).
- Full 1.80 m articulated body rig + inverse kinematics, handrail crawling, push-off impulse, and braking.
- **EVA-07 & Fear of the Void**: Two working airlocks with pressure-cycle wait (silence tightening as air pumps to vacuum), 25 m physical tether wrapping around trusses, and limited cold-gas SAFER thrusters.

## Phase 3 · Full Manual H1 Orbital Flight (`0.6.0`)
- Live H1 hatch seal compression physics and pressure-differential locks.
- Seamless session: *station hub → pilot seat → undock → leave seat in microgravity mid-flight → manually fly around Aurora → align within 4 cm / 1.5 cm / 1° and dock*.
- Multi-layer Earth atmosphere & dynamic clouds, LRO/LOLA Lunar relief, orbital eclipses, Saturn rings, and real tracked satellites.

## Phase 4 · Disaster Survival, Living Crew & Emergencies (`0.7.0`)
- **Systemic Crisis Mechanics**: Micrometeoroid hull punctures & depressurization races (building on the VECTOR training breach core), power bus shorts & manual breaker rerouting, CO₂ scrubber saturation, thermal radiator damage (building on R4 EVA servicing), and debris conjunction emergencies.
- **Stranded EVA & Rescue**: Depleted SAFER maneuvers, tether snagging, buddy rescue outside the hull.
- **Expanded Station & Second Winged Craft**: Double habitable volume + second manned spacecraft with aft entry & mini-airlock.
- **Human & AI Crew (Miko)**: Reactive NPC crewmates and AI companion Miko who monitor diagnostics and assist with repairs.

## Phase 5 · Narrative Story Mode & Planetary Expeditions (`0.8.0`–`1.0.0`)
- **Story Campaign — *Kepler Shift* («Сдвиг Кеплера»):** Hard-sci-fi detective thriller spanning **Prologue** (LEO *Zarya-2*, *Sokol* tug, *Delta-4* docking breach, Channel 14 `104.5 MHz`), **Act I** (GEO *Horizon* / Helios, physical vs digital clue contradictions), **Act II** (*Atlant* courier run Moon → Mars, lunar clinic stealth & social mystery), and **Act III** (*Ark* at Europa, informational "memory mirror", **3 endings**), with UE5 World Partition Data Layers (`DL_CleanStation` / `DL_AnomalyRuin`). Specs & data: **[EN](docs/narrative/KEPLER-SHIFT-EN.md)** · **[RU](docs/narrative/KEPLER-SHIFT-RU.md)**.
- **Lunar, Mars & Venus Expeditions**: Powered descent, surface EVA on lunar regolith, and high-energy atmospheric reentry.
- **Cooperative Multiplayer (1–5 Players)**: Multi-role crew (*Commander, Flight Engineer, EVA Specialist, Observatory/Navigation Officer, Medical/Life-Support*), shared persistent state, drop-in NPC replacement.
- **100+ Deep-Space Destinations & Relativistic Proper Time**: Long-duration interplanetary & relativistic transit catalogs with light-delay communications.

## Parallel Tracks · VR Immersion & Open Space Education
- **OpenXR VR Support**: Stereoscopic presence to confront cosmic vertigo over the truss edge and experience orbital grandeur.
- **Educational & Planetarium Mode**: Classroom presets for Keplerian mechanics, live telemetry plots, photometer eclipse curves, and real-sky astrometry.
