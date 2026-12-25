# Contributing to Zero G Diary (Aurora)

Thank you for helping build an authentic, scientifically grounded orbital simulator!

## Repository Layout
- `src/`, `desktop/`, `tools/`, `public/` — **Gen 1 Laptop Edition** (Three.js + WebGL2 + Vite + Electron).
- `ue5/` — **Gen 2 Native Edition** (Unreal Engine 5.8.3, C++17 portable orbital/flight core + UE runtime + QA harnesses).
- `site/` — Static bilingual project landing page (`site/dist/`).
- `docs/` — Engineering parity audits, design specifications, and test matrices.

## Code & Language Conventions
- **Code, comments, and commit messages:** English.
- **In-game UI and user-facing guides:** Russian (with English localization/docs alongside where supported).
- **Architecture rule:** Keep orbital mechanics, rigid-body integration, airlock pressure logic, and observatory kinematics deterministic in C++17 headers under `ue5/Aurora/Source/Aurora/Public/` so they stay testable outside Unreal Engine via CTest and cross-checked against the JS core.

## Local Checks Before Opening a PR
1. Build and run the portable C++17 parity suite:
   ```bash
   cmake -S ue5 -B ue5/build
   cmake --build ue5/build --parallel 2
   ctest --test-dir ue5/build --output-on-failure
   ```
2. Run JS core / astrology tests if `src/` or `tools/` were modified:
   ```bash
   node tools/astro-test.mjs
   ```
3. Never commit binary `.pak`, `.ucas`, `.utoc`, `Binaries/`, `Intermediate/`, or `Saved/` artifacts into Git — attach compiled installers to GitHub Releases.

## What Contributions Are Welcome
- Bug reports with reproduction steps, GPU/OS details, and logs (`~/.local/share/Epic/Aurora/Saved/Logs/` on Linux).
- Physics & astronomy accuracy fixes (ephemeris, lighting photometry, atmospheric scattering, orbital mechanics).
- VR / OpenXR ergonomics, Linux/Windows packaging improvements, and English/Russian UI localization.
- Scenario & emergency-drill contributions grounded in real spacecraft procedures.
