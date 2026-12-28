**English** · [Русский](README-RU.md) · [Linux downloads](https://github.com/kenjaweallangels-gif/zero-g-diary/releases) · [Roadmap](ROADMAP.md)

# Zero G Diary

A first-person orbital station simulator for **Linux x86-64**. Push off a handrail and drift through a module. Measure the sunlight at a laboratory window as the station orbits Earth.

| [WebGL · Outside the station](docs/editions/laptop.md) | [UE5 · Meridian living quarters](docs/editions/ue5.md) |
| --- | --- |
| [![Station truss, modules and Earth in the WebGL client](docs/media/web-eva.png)](docs/editions/laptop.md) | [![A view down the illuminated Meridian module in UE5](docs/media/meridian.jpg)](docs/editions/ue5.md) |

## Which version should I download?

**[Laptop Edition 1.8.0-rc.4 · Download and run](docs/editions/laptop.md)**

Choose this for a first tour or a laptop with integrated graphics. One **497 MiB AppImage** runs the original WebGL 2 simulator. Move along handrails and push off to drift through a module. Switch to the free camera to inspect the truss and solar arrays from outside.

**[Unreal Engine 5 0.3.0-alpha.2 · Download and install](docs/editions/ue5.md)**

Choose this for the station interiors and instruments. Change the lighting in Meridian, record a 15-minute light curve in the Istok lab and look around the H1 cockpit. Requires **Vulkan SM6**. Tested on Ubuntu 24.04. Choose the **DEB** for a menu shortcut or the **portable archive** to try it without installing.

Both applications run locally. The in-game interface is mainly in **Russian**. Each edition has its own version numbers. GitHub’s *Latest* label points to Laptop Edition.

## Your first experiment in UE5

**How much direct sunlight reaches the station window?** Go to the optical bench in Istok. Press **E** when prompted to start a recording. Compare the reading in lux with the view through the window. A run covers 900 seconds of simulation time.

| Window in Istok | Photometer after a recording |
| --- | --- |
| ![Earth at night through the window](docs/media/istok-night.jpg) | ![Photometer screen with a completed 900-second light curve](docs/media/istok-photometer.jpg) |

## Development plans

The next simulation milestone is **Istok-2**, a laboratory for assembling experiments, comparing fluid behaviour in orbit and on Earth, and servicing equipment on an attached exterior platform. Cooperative experiments are a longer-term goal.

[Roadmap and prototype screenshots](ROADMAP.md) · [Suggest an experiment](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md)

## Source code and support

The public repository includes the [WebGL client](CONTRIBUTING.md#web) and the [portable C++17 simulation core](CONTRIBUTING.md#cpp). The core includes a reproducible [drift experiment](ue5/examples/drift.cpp) and can be tested independently of Unreal. The UE5 application is distributed as a prebuilt Linux release.

[Report a problem](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](CONTRIBUTING.md) · [All releases](https://github.com/kenjaweallangels-gif/zero-g-diary/releases) · [License](LICENSE) · [Data and credits](THIRD-PARTY-NOTICES.md)
