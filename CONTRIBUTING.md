**English**　/　[Русский](CONTRIBUTING-RU.md)　·　[Zero G Diary](README.md)

# Make your first change

Start with a small question you can reproduce. For example, how much speed does a push lose in thin air? You can answer that with the public core before opening a 3D scene.

| Task | Start with | Check |
|---|---|---|
| Motion and drag | [FlightCore.h](ue5/Aurora/Source/Aurora/Public/FlightCore.h) | [flight-test.cpp](ue5/tests/flight-test.cpp) |
| Station systems | [VectorEnvironment.h](ue5/Aurora/Source/Aurora/Public/VectorEnvironment.h) | [vector-test.cpp](ue5/tests/vector-test.cpp) |
| Orbit and camera | [Orbit.js](src/core/Orbit.js) · [Renderer.js](src/core/Renderer.js) | [astro-test.mjs](tools/astro-test.mjs) + visual check |
| Story logic | [NarrativeCore.h](ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) | [narrative-test.cpp](ue5/tests/narrative-test.cpp) |

Fork the repository for a pull request. Clone your fork or use the following public checkout to explore. All commands below run from the project root.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
```

## CPP

**C++17 · CMake 3.16+ · GCC / Clang / MSVC**　No Unreal dependencies.

```bash
cmake -S ue5 -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel 2
ctest --test-dir build -C Release --output-on-failure
./build/drift-demo
```

For a multi-configuration Visual Studio build, the last command is `.\build\Release\drift-demo.exe`.

Expect 15 passing suites and seven CSV samples plus a header. The last row is `60,2.000000,1.639338,1.388880`.

**Try a change.** In [drift.cpp](ue5/examples/drift.cpp), change only the middle pressure from 50.6625 to 25.33125 kPa and rename that CSV column. Rebuild. After 60 seconds the middle speed should move closer to 2 m/s. The other columns should stay fixed. For a useful PR, add a test of this ordering and keep the original example reproducible.

![Drift speed at three different pressures](docs/media/drift-en.svg)

### Equatorial lift

The [CSV exercise](docs/experiments/lift.md) uses the same build. Start with [lift.cpp](ue5/examples/lift.cpp) for the numerical profile, [equator-walk.cpp](ue5/tests/equator-walk.cpp) for cabin controls or [equator-sky.cpp](ue5/tests/equator-sky.cpp) for the local horizon. Include initial conditions, units and a failing case when proposing a change to the physics.

## Web

**Node.js 22.12+ · npm · WebGL 2**

```bash
npm ci
npm test
npm run build
npm run dev
```

Open the local address printed by Vite. Capture the same camera, simulation time, resolution and quality preset before and after a visual change. The optional Electron host lives in [desktop](desktop). The browser build may show an internal milestone from [release-plan.json](docs/release/release-plan.json). Identify downloads by their release tags and report the commit for source builds.

## Submit a change

1. Pick an [issue](https://github.com/kenjaweallangels-gif/zero-g-diary/issues) or [propose an experiment](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md). Describe the initial conditions, units and a comparison case.
2. Keep one subject per branch. Use English for code, comments and commits. Keep public guides in sync across languages. Use Russian for in-game text.
3. Test the affected path. Include commands, results and any limitations. For new assets, provide origin, author and redistribution terms. Keep installers, engine files, credentials, personal logs and build directories out of Git.
4. Open a pull request against `main`. Review the [CI jobs](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml). CI covers C++ and the web build. It does not launch the standalone Unreal binary.

[Code of conduct](CODE_OF_CONDUCT.md) · [Private security reports](SECURITY.md) · [ISC](LICENSE) · [Credits](THIRD-PARTY-NOTICES.md)
