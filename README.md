# Zero G Diary · Orbital Station Aurora (Kepler Shift)

[![CI](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml/badge.svg)](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

**[Русская версия (README-RU.md)](README-RU.md)** · **[Symbiosis Plan (EN/RU)](docs/SYMBIOSIS-PLAN-EN.md)** · **[Scenario (*Kepler Shift*)](docs/narrative/KEPLER-SHIFT-EN.md)** · **[Roadmap (EN/RU)](ROADMAP.md)** · **[Releases](https://github.com/kenjaweallangels-gif/zero-g-diary/releases)** · **[Contributing](CONTRIBUTING.md)**

> *Working title keeps all three names together — **Zero G Diary · Orbital Station Aurora (Kepler Shift)** — while the simulator and adaptive narrative evolve into one unified project.*

> *Step outside a one-millimeter pressure hull into real orbital silence — experience both the breathtaking Overview Effect of a fragile blue Earth and the honest, primal fear of the abyss.*

**Zero G Diary (*Orbital Station Aurora*)** is an open-source (**ISC**), hard-science orbital spaceflight simulator built across **two cross-verified generations**:
1. **Generation 1 — Laptop / Web Edition (`1.8.0-rc.4`)**: lightweight **Three.js 0.186 / WebGL 2 / Vite 8 / Electron 44** simulator that runs right in a browser or on integrated laptop GPUs (`497 MiB` AppImage).
2. **Generation 2 — Portable C++17 Simulation Core + Unreal Engine 5.8.3 Alpha (`0.3.0-alpha.2`)**: dependency-free C++17 physics & narrative headers (10 cross-verified CTest suites + CLI experiment, compiles on Linux, macOS, and Windows with no UE5 required) driving the native UE5 Vulkan SM6 / DX12 client.

| | |
|---|---|
| ![Meridian living quarters in UE5 1080p](docs/media/meridian.jpg) | ![Istok port night sky and Earth airglow](docs/media/istok-night.jpg) |
| *Meridian habitat module (t+600 s, RTX 3060 1080p)* | *Istok laboratory viewport: dark adaptation & Earth night airglow (t+2000 s)* |
| ![Istok optical photometer 900s eclipse series](docs/media/istok-photometer.jpg) | ![Night exterior overview of station Aurora](docs/media/station-overview.jpg) |
| *Istok optical rack: live 900 s direct solar & eclipse photometry* | *Aurora orbital station at night above sunlit/moonlit cloud decks* |

---

## Why This Project Exists

Most space games turn orbit into weightless fantasy: instant thruster turns, magical gravity, harmless impacts, and bright skyboxes. **Zero G Diary** aims for the opposite — **to bring the user closer to real low Earth orbit, physically, technically, and psychologically**:

- **Confronting Fear of the Void:** Space is deafening silence inside a pumping airlock, a 25-meter tether between you and drift, a helmet beam cutting through 40 minutes of orbital night, and finite oxygen and cold gas. The simulator lets you confront cosmic agoraphobia and learn how checklists, instruments, and engineering discipline turn panic into control.
- **The Greatness & Fragility of Orbit:** Inside the *Istok* observatory laboratory, dimming the room lights lets your eyes adapt until the ESO Milky Way dust lanes, green ~90 km airglow limb, and cataloged stars emerge above Earth.
- **Verifiable Real Physics:** 24 H1 RCS nozzles integrated via RK4, dual-chamber airlock thermodynamics, cabin gas and power buses, rotating-ring Coriolis motion, NASA/JPL Horizons ephemeris interpolation, and reproducible cross-language tests.

## Unified Symbiosis: Sandbox Simulator + Adaptive Story (*Kepler Shift*)

**Zero G Diary · Orbital Station Aurora (Kepler Shift)** fuses hard-science orbital simulation with a player-adaptive mystery campaign rather than keeping them on separate rails:

- **Two equal modes on one core:** **Free Flight / Observatory / Planetarium** stays unlocked without forced cutscenes; the **Adaptive Story Campaign (*Kepler Shift*)** runs on the exact same physics, spacecraft (`H1`), cabin systems (`VECTOR`), AI companion (**Miko**), and real station rooms (`Meridian`, `Istok`).
- **Scenario adapts to the player:** manual 6-DoF piloting or optional flight assists; organic discovery of Channel 14 (`104.5 MHz`) on the radio deck; real depressurization survival during the *Delta-4* breach; engineering, stealth, or direct investigation styles across **Prologue + 3 Acts** (*Aurora* / *Delta-4* → *Horizon* ring → *Atlant* Moon/Mars → *Ark* at Europa) leading to **4 adaptive endings**.

Read the unified plan & story assets: **[Symbiosis Plan (EN)](docs/SYMBIOSIS-PLAN-EN.md)** · **[План симбиоза (RU)](docs/SYMBIOSIS-PLAN-RU.md)** · **[Base Scenario (EN)](docs/narrative/KEPLER-SHIFT-EN.md)** · **[Сценарий (RU)](docs/narrative/KEPLER-SHIFT-RU.md)** · **[`prologue_scenes.json`](docs/narrative/prologue_scenes.json)** · **[`clues_database.json`](docs/narrative/clues_database.json)**.

---

## Try It Immediately on Any PC (No UE5 Required)

### 1. Run the Web / Laptop 3D Simulator (`Node.js 22+` / `>=20.19`)
```bash
git clone https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
npm ci
npm test        # orbital mechanics & time-control unit checks (astro-test.mjs)
npm run dev     # opens local Vite server at http://127.0.0.1:5173/
```

### 2. Build & Test the Portable C++17 Simulation Core (`CMake 3.16+`, Linux / macOS / Windows)
All core orbital physics, 24-thruster flight dynamics, airlocks, observatory interlocks, power buses, radio dialogue, medical transfer, radiator breach physics, and *Kepler Shift* narrative/clue/spectrum mechanics compile standalone with zero game-engine dependency:
```bash
cmake -S ue5 -B build
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure --no-tests=error
./build/drift-demo    # CSV comparing push-off drift in vacuum vs two cabin pressures
```

### 3. Install Prebuilt Binaries from GitHub Releases
Download ready-to-run builds and verify `SHA256SUMS.txt` on the **[Releases page](https://github.com/kenjaweallangels-gif/zero-g-diary/releases)**.

---

## Builds: What Is Available vs. What Is Not Yet Built

| Edition / Platform | Available Now | Not Yet Built / Pending |
|---|---|---|
| **Gen 1 · Laptop Edition `1.8.0-rc.4` (Linux x64)** | Ready in Releases: `orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage` (`497 MiB`, `SHA256SUMS.txt`) | Windows `.exe` and macOS `.dmg` prebuilt binaries not uploaded (build scripts `npm run dist:win` / `dist:mac` included) |
| **Gen 2 · Portable C++17 Core (Linux / Windows)** | Source included + automated GitHub Actions CI (`g++`, `clang++`, `MSVC`, 10/10 CTest + `drift-demo`) | Standalone packaged library/release tarball optional |
| **Gen 2 · UE5 Public Alpha `0.3.0-alpha.2` (Linux x64, Vulkan SM6)** | Ready in Releases (pre-release): `.deb` (`1.11 GB`), `.tar.gz` (`1.18 GB`), `SHA256SUMS.txt` | Owner visual acceptance of the body/eye fix still pending feedback |
| **Gen 2 · UE5 Public Alpha `0.3.0-alpha.2` (Windows x64, DX12/DX11)** | Packaging scripts ready (`ue5/tools/package-windows.ps1`, `installer-windows.nsi`, `release-alpha-windows.yml`) | **No prebuilt `.exe`/`.zip` yet** — requires a Windows 10/11 build host with UE 5.8.3 + VS 2022 + NSIS 3 |
| **UE5 macOS / OpenXR VR / `0.4.0`–`1.0.0` milestones** | Tracked in [ROADMAP.md](ROADMAP.md) and Issues | Planned, not yet built |

### Latest Verified UE5 `0.3.0-alpha.2` Metrics (RTX 3060, 1920×1080, Vulkan SM6)
- **Owner bug fix (`body separates from eye view`):** `CrewBody->SetAbsolute(true, true, false)` + 6-DoF quaternion zero-g torso limits + mode/zone attitude reset; 2 regression checks added (`1,140/1,140 PASS, 0 FAIL` runtime self-tests with network blocked).
- **Meridian (`interior-hab2`):** updated shadow maps `67 → 28` (−58%), `DrawCall/Lights` `207 → 99` (−52%), `DrawCall/ShadowDepths` `9,538 → 5,387`, median `GPUTime` `62.55 → 44.19 ms`, peak system VRAM `2,919 MiB`.
- **Exterior overview (`reference-overview`, t=2000 s):** median `44.86 FPS`, median `GPUTime` `29.97 ms`, peak system VRAM `2,863 MiB`.
- **Packaging optimization:** stripped debug info from `libcef.so` (`1.85 GiB → 348 MiB`), shrinking `.deb` (`1.36 → 1.11 GB`) and `.tar.gz` (`1.54 → 1.18 GB`).

---

## Repository Structure

```text
zero-g-diary/
├── README.md / README-RU.md       # Bilingual project cards (EN + RU)
├── ROADMAP.md                     # Phased plan: optics, EVA, H1 flight, disasters, story, co-op, VR
├── LICENSE / THIRD-PARTY-NOTICES.md # ISC license + NASA/JPL, ESO, Gaia, HYG, LRO/LOLA credits
├── CONTRIBUTING.md / SECURITY.md / CODE_OF_CONDUCT.md
├── .github/
│   ├── workflows/ci.yml           # Cross-platform CI (g++, clang++, Windows MSVC, Node 20)
│   └── ISSUE_TEMPLATE/            # Bug report & feature request templates
├── docs/
│   ├── SYMBIOSIS-PLAN-EN.md / SYMBIOSIS-PLAN-RU.md # Unified sandbox + adaptive story plan
│   ├── media/                     # 1080p screenshots from UE5 alpha
│   └── narrative/                 # Kepler Shift concept (EN/RU), scenes, clues, characters, art prompts
├── src/ + public/ + desktop/      # Gen 1: Three.js / WebGL 2 / Vite 8 / Electron 44
├── tools/astro-test.mjs           # Gen 1 orbital mechanics & clock test suite
└── ue5/
    ├── CMakeLists.txt             # Standalone C++17 build (no UE5 required)
    ├── Aurora/Source/Aurora/Public/ # 29 dependency-free C++17 simulation & narrative headers
    ├── tests/                     # 10 CTest parity, physics audit & narrative suites
    ├── reference/                 # Reference headers & JSON orbit fixtures
    ├── examples/drift.cpp         # Minimal CSV experiment comparing vacuum vs cabin air drag
    └── tools/                     # Linux .deb/.tar.gz & Windows NSIS packaging scripts
```

---

## Roadmap Highlights
See [ROADMAP.md](ROADMAP.md) for the full checklist:
- **`0.4.0`** — Seamless `1× → 10× → archive detail` telescope optics across 160 DSO plates & WebM capture.
- **`0.5.0`** — Full 42-zone hull/EVA loop, rotating ring Coriolis physics, dual airlocks, physical tether & SAFER rescue.
- **`0.6.0`** — Full manual H1 orbital flight & `4 cm / 1°` docking, multi-layer Earth atmosphere & LRO/LOLA Moon relief.
- **`0.7.0`** — Disaster survival (hull breach, power bus short, CO₂ scrubber failure, radiator R4 breach, debris conjunction, AI companion **Miko**).
- **`0.8.0–1.0.0`** — Creator's narrative campaign, planetary landings, **1–5 player co-op**, **OpenXR VR**, and open education/planetarium mode.

---

## License
Original source code and documentation are licensed under the **[ISC License](LICENSE)**. Third-party scientific catalogs, textures, and libraries are credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
