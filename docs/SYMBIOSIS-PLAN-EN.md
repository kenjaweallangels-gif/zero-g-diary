# Symbiosis Master Plan: Zero G Diary · Orbital Station Aurora (Kepler Shift)

**[Русская версия (SYMBIOSIS-PLAN-RU.md)](SYMBIOSIS-PLAN-RU.md)** · **[README](../README.md)** · **[ROADMAP](../ROADMAP.md)** · **[Base Scenario Concept](narrative/KEPLER-SHIFT-EN.md)**

> **Working Title:** all three names are intentionally kept together — **`Zero G Diary · Orbital Station Aurora (Kepler Shift)`** — while the unified symbiosis takes shape. A final title will be decided later.

**Status:** unified conceptual and engineering plan published; the portable C++17 foundation (`NarrativeCore.h`, `FlightCore.h`, `VectorEnvironment.h`, `RingDrift.h`) is already verified in cross-platform CI. The UE5 Prologue vertical slice (`ue5/Aurora`) is planned next on an isolated `feat/symbiosis-kepler-shift` branch.

---

## 1. Core Vision of the Symbiosis

Rather than building two separate projects — a sandbox simulator and a linear mystery — we fuse them into **one unified experience**:
- **Aurora (*Zero G Diary*)** contributes authentic orbital physics, real starfields and photometry, human vulnerability in vacuum, the living habitat, *Istok* optics, the `H1` spacecraft, `VECTOR` cabin systems, rotating-ring Coriolis motion, and AI companion **Miko**.
- ***Kepler Shift*** contributes a living crew, psychological mystery, the Channel 14 (`104.5 MHz`) anomaly, physical-vs-digital contradictions, the **LEO → GEO → Moon → Mars → Europa** arc, and memorable endings.

---

## 2. Player-First Principle: Adaptive Scenario, Not a Rigid Rail

The baseline script in [KEPLER-SHIFT-EN.md](narrative/KEPLER-SHIFT-EN.md) is a **flexible dramatic spine, not a locked movie**. Wherever player curiosity, skill, or engineering creativity matters, the scenario adapts:

1. **Two equal modes on the same core:**
   - **Free Flight / Observatory / Planetarium** — always accessible from the menu without forced cutscenes.
   - **Adaptive Story Campaign (*Kepler Shift*)** — runs inside the exact same physics, sky, spacecraft, and rooms.
2. **Flexible mastery & flight assists:**
   - Every docking and orbital scene supports **full manual control** (6-DoF / H1) as well as **optional autopilot/instrument guidance**, keeping the story accessible while rewarding hard-sim players.
3. **Organic discovery instead of quest arrows:**
   - Players uncover **Channel 14 (`104.5 MHz`)** directly on the handheld radio deck and detect *Delta-4* thermal anomalies via real telemetry and *Istok* instruments.
4. **Real emergencies instead of cutscenes:**
   - The *Delta-4* docking breach executes through `VectorEnvironment.h` (hatches, pressure drop, oxygen, suit seals), and player performance feeds straight into campaign flags.
5. **Multiple investigative styles:**
   - *Engineering forensics* (cross-checking telemetry checksums, `VECTOR` logs, and **Miko**'s local cache),
   - *Stealth exploration* (quietly accessing restricted terminals),
   - *Direct confrontation* (presenting physical evidence directly to Viktor).

---

## 3. Unified World, Locations & Cast

| Story Stage | Unified Location & Craft | Reused from Aurora | New Narrative Value |
|---|---|---|---|
| **Prologue (LEO)** | **Aurora** itself (**Meridian** habitat + **Istok** lab; *Zarya-2* becomes the old wing/callsign), **H1** spacecraft (replacing a duplicate *Sokol* tug), mothballed **Delta-4** module | Existing *Meridian* (doors, lights, stowage), *Istok* (dark adaptation, ESO Milky Way, 900 s photometer), `H1` cockpit & flight model, `VectorEnvironment.h` | Morning shift with Igor and Lena, **Memory Anchor** choice at the real *Istok* viewport, Channel 14 static, docking breach & real depressurization response. |
| **Narrative Bridge** | Local station AI **Miko** | Planned AI companion from Aurora's roadmap | **Miko** retains a local telemetry cache that **contradicts** Helios's official records (a new engineering clue) and later experiences signal drift near Jupiter. |
| **Act I (GEO)** | Corporate ring **Horizon** (**Helios** Consortium) | Artificial-gravity & Coriolis physics (`AuroraRingMovement`, `RingDrift.h`), `AuroraQuarters` doors/vents | Detective loop: Igor's broken watch vs death certificate vs cafeteria log #402 vs Miko cache checksum; adaptive confrontation with Viktor. |
| **Act II (Moon → Mars)** | Freighter **Atlant** (built on Roadmap's second winged craft) | Milestones `0.6.0–0.7.0`: **LRO/LOLA** lunar relief, landings, systemic emergencies | Tactile interplanetary runs, lunar clinic stealth investigation (Channel 14 returns), social thriller with Commander Sergey on Mars, first reality glitches. |
| **Act III (Europa / Jupiter)** | **Ark** station | Portal-aware lighting architecture & `NarrativeCore.h` | Seamless reality shifts via `World Partition Data Layers` (sterile corridor ↔ charred *Aurora* / *Delta-4* hull) and resolution of the signal mystery. |

### Adaptive Endings
The three baseline *Kepler Shift* endings remain, joined by a **4th engineering-forensics branch**:
1. **Protocol of Silence** — deorbit *Ark* into Jupiter's atmosphere; Earth is saved.
2. **Evacuation** — escape with Lena toward Earth, only for Channel 14 static to reappear.
3. **The Shift** — accept the signal and wake inside an idealized prologue orbiting Jupiter.
4. **Clean Telemetry** *(adaptive engineer branch)* — unlocked when the player preserves an intact **Miko** backup, collects the physical and digital contradictions, and holds safe-mode stability; isolates the carrier frequency and transmits verifiable proof to Earth.

### Cooperative Play (1–5 Players) & VR
- Campaign chapters scale from **solo play** (with NPC crew and **Miko**) to **1–5 player co-op roles** (*Commander, Flight Engineer, EVA Specialist, Observatory/Navigation, Medical/Life-Support*).
- Unlocked modules, ships, and optical modes remain available in **Free Flight**, **OpenXR VR**, and **Planetarium / Education Mode**.

---

## 4. Phased Engineering Plan (Mapped to `ue5/Aurora`)

### Stage 0 — Symbiosis Foundation & Portable C++17 Core
- Branch `feat/symbiosis-kepler-shift` in an isolated `git worktree` (without disrupting ongoing work).
- Extend `ue5/Aurora/Source/Aurora/Public/NarrativeCore.h` (pure C++17 STL):
  - player-adaptation flags (*Delta-4* breach outcome, **Miko** cache state, investigative style, guidance level);
  - unified JSON scene/clue loader/validator for cross-platform tests;
  - expanded `native-narrative-campaign` checks in `CTest`.

### Stage 1 — Prologue Vertical Slice Inside Existing UE5 Aurora
- `Json`, `JsonUtilities`, `UMG`, `Slate`, and `AudioExtensions` are **already enabled** in `Aurora.Build.cs` — no new plugins required.
- Wrap `NarrativeCore.h` under `AURORA_API` via composition (preserving existing classes):
  - `UAuroraNarrativeSubsystem` (`UGameInstanceSubsystem`) — scenes, flags, clue board, **Miko** cache state;
  - `UAuroraRadioDeckComponent` (`UActorComponent`) — `80–150 MHz` tuning wired to `AuroraWearerSound` and oscilloscope material parameter.
- Add mode toggle in `AuroraMenu`: **Free Flight** / **Campaign: Prologue (Kepler Shift)**.
- Stage the Prologue inside existing rooms: *Meridian* → *Istok* → *H1* → *Delta-4* connected to `VectorEnvironment.h` and `AuroraCockpit`.

### Stage 2 — Act I (*Horizon* GEO Ring & Clue Board)
- Build the *Horizon* promenade ring on `AuroraRingMovement` (`RingDrift.h`) and `AuroraQuarters`.
- Ship UMG clue board (`ClueBoard::activeContradictions()`) plus **Miko**'s telemetry-checksum clue.
- Implement adaptive Viktor confrontation responding to withheld vs revealed evidence.

### Stage 3 — Act II (*Atlant*, LRO/LOLA Moon, Mars & Emergencies)
- Integrate with milestones `0.6.0–0.7.0` (manual flight, planetary landings, radiator R4 repair, VECTOR bus shorts & CO₂ scrubbers).
- Build lunar clinic stealth sequence, Commander Sergey encounter on Mars, and early reality fractures.

### Stage 4 — Act III (*Ark* at Europa, Reality Shift, Endings, Co-op & VR)
- Wire `World Partition Data Layers` (`DL_CleanStation` ↔ `DL_AnomalyRuin`) with `0.3 s` transition post-process material.
- Implement all 4 adaptive endings (including *Clean Telemetry*).
- Scale crew roles for 1–5 player co-op and **OpenXR VR**.

---

## 5. Stage Acceptance Criteria

1. **Portable core & web:** green GitHub Actions CI (`Ubuntu g++`, `Ubuntu clang++`, `Windows MSVC`, `Node.js 22`).
2. **UE5 offline client:** `-AuroraSelfTest -AuroraFixedPortals` stays green (retaining existing `1,140/1,140` checks plus new narrative/radio/clue tests).
3. **1080p performance (RTX 3060):** hold FPS/GPUTime/VRAM budgets with no regressions in *Meridian*, *Istok*, or exterior overview.
4. **Interactive & owner review:** verify idle/active states, UI legibility, and seamless switching between *Free Flight ↔ Story*.
