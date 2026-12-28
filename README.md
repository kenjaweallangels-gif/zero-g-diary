**English**　/　[Русский](README-RU.md)　 · 　[All downloads](https://github.com/kenjaweallangels-gif/zero-g-diary/releases)　 · 　[Contribute](CONTRIBUTING.md)　 · 　[Concept art](docs/vision.md)

# Zero G Diary

**Life and experiments aboard an orbital station**

Orbit is quiet until you have a job to do. Follow a handrail into the station, watch Earth slip into darkness, then measure the change in light from the Istok lab.

![Istok above the Earth, seen from outside in WebGL](docs/media/web-eva.png)

[![CI](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml/badge.svg)](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml)　[ISC](LICENSE)　·　[Data credits](THIRD-PARTY-NOTICES.md)　·　[Open issues](https://github.com/kenjaweallangels-gif/zero-g-diary/issues)

## Choose a starting point

Two editions share a station. Each has its own version numbers. The **Latest** label points to the Laptop release. Both downloads run on Linux x86-64.

| I want to… | Start here | What you need |
|---|---|---|
| Visit Meridian and use the photometer | [**UE5 · 0.3.0-alpha.2**](docs/editions/ue5.md) | Vulkan SM6 · DEB / TAR.GZ |
| Explore on a laptop | [**Laptop · 1.8.0-rc.4**](docs/editions/laptop.md) | WebGL 2 · AppImage |
| Edit the 3D scene in a browser | [Three.js · Vite](CONTRIBUTING.md#web) | Node.js 22.12+ · npm |
| Run a physics experiment | [C++17 · drift-demo](CONTRIBUTING.md#cpp) | CMake 3.16+ · C++ compiler |

The game interface is primarily in Russian. There are no Windows or macOS installers in these releases.

| UE5 · Meridian living quarters | WebGL · Station overview |
|---|---|
| [![Interior](docs/media/meridian.jpg)](docs/editions/ue5.md) | [![Exterior](docs/media/web-overview.png)](docs/editions/laptop.md) |

## One push, three pressures

Push off at 2 m/s. How fast are you moving a minute later? The portable core compares a vacuum with two cabin pressures at 21 °C. With no wall impacts or further pushes, the model gives **2.000 m/s** in vacuum and **1.389 m/s** in still air at normal pressure. The drag area is an estimate.

![Drift speed plotted from the CSV example](docs/media/drift-en.svg)

Reproduce the chart on Linux with Git, CMake and a C++17 compiler. No Unreal Editor or graphics card is required.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
cmake -S ue5 -B build
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure
./build/drift-demo
```

[Example](ue5/examples/drift.cpp)　·　[Drag model](ue5/Aurora/Source/Aurora/Public/FlightCore.h)　·　[Tests](ue5/tests)　·　[First contribution](CONTRIBUTING.md)

> **What is open?** The WebGL client and portable C++17 simulation code are here. The UE5 download is a packaged application. This checkout lacks the full Unreal project and cannot rebuild that executable.

## In development · Istok-2

A larger round lab puts experiment rigs around the walls. The next question is how a drop spreads when it meets a wick in microgravity. These are development captures. The new hall and fluid rigs are outside both public downloads.

| Test hall | Water and a wick |
|---|---|
| ![Hall](docs/media/istok2-hall.png) | ![Wick experiment](docs/media/istok2-wick.png) |

## Beyond the simulator

**Kepler Shift** is a proposed story set on the same station. When two instruments disagree, which one do you trust? The script and narrative tests are public. The playable campaign, multiplayer and VR are planned.

[![Lunar courier · early AI-assisted concept art, not gameplay](docs/media/lunar-courier.png)](docs/vision.md)

*Lunar courier · AI-generated design study. No playable vehicle is implied.*

[Concept gallery](docs/vision.md)　·　[Story outline (spoilers)](docs/narrative/KEPLER-SHIFT-EN.md)　·　[Roadmap](ROADMAP.md)　·　[Propose an experiment](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md)

**English**　/　[Русский](README-RU.md)　·　[Report a bug](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md)　·　[Security](SECURITY.md)
