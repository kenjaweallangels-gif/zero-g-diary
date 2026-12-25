# Story Campaign Concept: *Kepler Shift* («Сдвиг Кеплера»)

**[Русская версия (KEPLER-SHIFT-RU.md)](KEPLER-SHIFT-RU.md)** · **[Symbiosis Plan (SYMBIOSIS-PLAN-EN.md)](../SYMBIOSIS-PLAN-EN.md)** · **[README](../../README.md)** · **[ROADMAP](../../ROADMAP.md)**

> **Symbiosis & Scenario Flexibility:** this document serves as the baseline dramatic spine of ***Kepler Shift*** inside the unified project **`Zero G Diary · Orbital Station Aurora (Kepler Shift)`**. The script intentionally adapts to player agency (Prologue staged inside Aurora's existing *Meridian*, *Istok*, and `H1`; AI companion **Miko** as an engineering clue; multiple investigative styles; and a 4th *Clean Telemetry* ending). See the full [Symbiosis Master Plan](../SYMBIOSIS-PLAN-EN.md).

> *The campaign opens as a warm, tactile slice-of-life simulator on a 2030s low Earth orbit station — complete with crew banter, routine chores, and floating coffee — then turns the exact same instruments (radio deck, 6-DoF thrusters, physical grab) into tools of survival and forensic investigation.*

**Status:** narrative specification and data-driven JSON/YAML assets are published here; the dependency-free C++17 core [`NarrativeCore.h`](../../ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) is verified by `native-narrative-campaign` in CI. The UE5 vertical slice (UMG dialogue/clue UI, MetaSounds wiring, World Partition Data Layers) is tracked in [Issue #5](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/5).

---

## 1. Core Concept (Ludonarrative Harmony)

**Genre:** hard-science detective mystery, psychological thriller, and cosmic horror grounded in realistic orbital operations.

Every survival and mystery mechanic builds on tools the player already mastered during peaceful shifts. When docking goes wrong and official records stop matching physical reality, there are no magical quest markers — only the handheld radio analyzer, cabin gauges, physical artifacts, and logs.

---

## 2. Act Structure

| Act | Locations | Core Gameplay & Dramatic Arc |
|---|---|---|
| **Prologue** | LEO: **Zarya-2** station, Cupola, **Sokol** tug, mothballed **Delta-4** module | Morning routine, orbital debris cleanup, rapport with Lena, **Memory Anchor** choice (`anchor_nut`, `anchor_song`, `anchor_nickname`), and early static anomalies on **Channel 14 (104.5 MHz)**. Docking with Delta-4 triggers unexplained internal overheating, impact, depressurization, and hypoxia. |
| **Act I** | GEO: **Horizon** corporate hub (**Helios** Consortium) | Survivors are rescued into a spotless habitat — until colleagues begin vanishing from official records as "killed in the accident." Staff remain calm and sympathetic, attributing the player's memories to *post-traumatic confabulation*. Physical and digital clues contradict the record: Igor's broken mechanical watch, his death certificate, and Cafeteria Log #402. |
| **Act II** | Courier run **Moon → Mars** aboard freighter **Atlant** | Tactile interplanetary transit loops punctuated by a stealth investigation inside a closed wing of a lunar clinic (where Channel 14 static returns) and a tense social thriller with Commander Sergey on Mars. First seamless reality fractures. |
| **Act III** | Europa orbit (Jupiter): **Ark** station | Resolution: the Jovian signal acts as an informational "memory mirror" reshaping perception and electronics around carriers. Helios genuinely quarantined the crew to protect Earth. Final choice. |

### Three Endings
1. **Protocol of Silence** — deorbit station Ark into Jupiter's atmosphere. Earth is saved.
2. **Evacuation** — escape with Lena toward Earth, only for Channel 14 white noise to return on the instruments.
3. **The Shift** — accept the signal and wake inside an idealized prologue, except Jupiter rotates outside the porthole instead of Earth.

---

## 3. Cast & Data-Driven Campaign Assets

Full Russian-language profiles and behavioral markers live in [`Characters.yaml`](Characters.yaml):

| Character | Role | Age | Key Behavioral Marker / Arc |
|---|---|---|---|
| **Alexey** | Flight Engineer (Player) | 32 | Dry-humored pragmatist who trusts gauges and physical facts; checks his wrist manometer. |
| **Lena** | Telemetry & Drone Specialist | 29 | Sharp, ironic, guards her feelings; spins an old metal keychain in zero-g. Arc: banter → post-breach bond → corporate isolation → signal carrier at Jupiter. |
| **Igor** | Senior Mechanic | 51 | Station "dad" who dislikes corporate slogans and repairs old mechanical watches. Key clue: broken watch handed to Alexey *after* his official death date. |
| **Sergey** | Crew Commander | 44 | Disciplined, by-the-book; locks his feet in restraints before speaking. |
| **Viktor** | Helios Security Curator | 47 | Soft-spoken crisis manager who never raises his voice and acts logically. |

### Repository Data Assets
- [`prologue_scenes.json`](prologue_scenes.json) — 4 vertical-slice scenes (`scene_01_morning`, `scene_02_cupola`, `scene_03_docking_breach`, `scene_04_horizon_viktor`) with branching flags.
- [`clues_database.json`](clues_database.json) — physical, digital, and audio clues (`clue_igor_watch`, `clue_igor_death_cert`, `clue_cafeteria_log`, `clue_channel_14`) and contradiction links.
- [`Characters.yaml`](Characters.yaml) — character sheets and behavioral tells.
- [`Art_Prompts.md`](Art_Prompts.md) — look-dev and environment art prompts (Zarya-2, Horizon, handheld radio deck, Jupiter corridor glitch).

---

## 4. Technical Mechanics Specification

### 4.1. Zero-G Movement (6-DoF)
- Inside pressurized modules (air): target linear damping `0.15`, angular damping `0.4`.
- Exterior EVA (vacuum): linear damping `0.0`, angular damping `0.05`.
- Thruster impulses and roll torque consume finite `EVA_Fuel`.

### 4.2. Depressurization (Docking Breach)
- Pressure drop $\Delta P = 101.3\text{ kPa} \rightarrow 0\text{ Pa}$, flow velocity estimate $v = \sqrt{2 \Delta P / \rho}$.
- Normalized `CabinPressure` in `[0.0, 1.0]` drives both directional suction toward the breach and the MetaSounds low-pass filter so sound fades as air escapes.

### 4.3. Handheld Radio Spectrum Analyzer
- Target source frequency $f_0$ (Channel 14: `104.5 MHz`), bandwidth sigma $\sigma$ (`0.8 MHz`).
- Signal clarity:
  $$S(f) = \exp\!\left(-\frac{(f - f_0)^2}{2\sigma^2}\right) \in [0, 1]$$
- Drives voice-vs-white-noise mixing in MetaSounds and waveform amplitude on the monochrome green OLED oscilloscope.

### 4.4. Seamless Reality Shift
- Uses UE5 **World Partition Data Layers** (`DL_CleanStation` / `DL_AnomalyRuin`).
- A `0.3 s` post-process material (chromatic aberration + radial noise) masks the layer swap.

---

## 5. Integration Map with Existing Aurora / Zero G Diary Core

Rather than duplicating already-verified simulation systems, *Kepler Shift* composes cleanly on top of Aurora:

| Subsystem | Already in Zero G Diary / Aurora | Added by *Kepler Shift* |
|---|---|---|
| **6-DoF physics & air/vacuum damping** | `FlightCore.h`, `VehicleCore.h`, `StationCoast.h` (RK4, 24 H1 nozzles — supersedes the standalone prototype `ZeroGMovementComponent`). | Story damping presets and mission profiles for *Sokol* tug and *Atlant* freighter. |
| **Pressure & breach physics** | `VectorEnvironment.h`, `QuarterVentilation.h` (multi-room cabin atmosphere & VECTOR breach gas-loss clamp). | Local suction vector toward the Delta-4 breach plus MetaSounds low-pass pressure coupling. |
| **Radio & diagnostics** | `PilotRadio.h` (docking phase radio callouts). | **`RadioSpectrumDeck`** in [`NarrativeCore.h`](../../ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) (`80–150 MHz` tuning, Gaussian clarity for Channel 14) + future UE5 component & MetaSounds oscilloscope. |
| **Branching dialogue & story flags** | — | **`DialogueSession`** in [`NarrativeCore.h`](../../ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) (flag-setting choice graph + `END_SCENE`) + future UE5 `UDialogueSubsystem` & UMG widget. |
| **Clue board & contradictions** | — | **`ClueBoard`** in [`NarrativeCore.h`](../../ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) (deduplicated symmetric & directed contradiction detection) + future UE5 `UClueBoardSubsystem`. |
| **Reality transitions** | Aurora portal-aware visibility & dynamic lighting. | World Partition Data Layers (`DL_CleanStation` / `DL_AnomalyRuin`) + transition post-process material. |

The portable C++17 mechanics are verified on Linux (`g++`, `clang++`) and Windows (`MSVC`) by [`narrative-test.cpp`](../../ue5/tests/narrative-test.cpp) (`native-narrative-campaign` in CTest).
