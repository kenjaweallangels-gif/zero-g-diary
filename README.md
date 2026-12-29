**English** · [Русский](README-RU.md) · [Linux downloads](https://github.com/kenjaweallangels-gif/zero-g-diary/releases) · [Roadmap](ROADMAP.md)

# Zero G Diary

A first-person orbital station simulator for **Linux x86-64**. Push off a handrail and drift through a module. Measure the sunlight at a laboratory window as the station orbits Earth.

<table>
  <tr>
    <th width="50%"><a href="docs/editions/laptop.md">Laptop Edition · WebGL</a></th>
    <th width="50%"><a href="docs/editions/ue5.md">Unreal Engine 5 · Meridian</a></th>
  </tr>
  <tr>
    <td><a href="docs/editions/laptop.md"><img src="docs/media/web-eva.png" alt="Station truss, modules and Earth in the WebGL client"></a></td>
    <td><a href="docs/editions/ue5.md"><img src="docs/media/meridian.jpg" alt="A view down the illuminated Meridian module in UE5"></a></td>
  </tr>
</table>

## Which version should I download?

**[Laptop Edition 1.8.0-rc.4 · Download and run](docs/editions/laptop.md)**

Choose this for a first tour or a laptop with integrated graphics. One **497 MiB AppImage** runs the original WebGL 2 simulator. Move along handrails and push off to drift through a module. Switch to the free camera to inspect the truss and solar arrays from outside.

**[UE5 0.3.0-alpha.2 · Download and install](docs/editions/ue5.md)**

Choose this for the station interiors and instruments. Change the lighting in Meridian, record a 15-minute light curve in the Istok lab and look around the H1 cockpit. Requires **Vulkan SM6**. Tested on Ubuntu 24.04. Choose the **DEB** for a menu shortcut or the **portable archive** to try it without installing.

Both applications run locally. The in-game interface is mainly in **Russian**. Each edition has its own version numbers. GitHub’s *Latest* label points to Laptop Edition.

## Your first experiment in UE5

**How much direct sunlight reaches the station window?** Go to the optical bench in Istok. Press **E** when prompted to start a recording. Compare the reading in lux with the view through the window. A run covers 900 seconds of simulation time.

<table>
  <tr>
    <th width="50%">Window in Istok</th>
    <th width="50%">Photometer after a recording</th>
  </tr>
  <tr>
    <td><img src="docs/media/istok-night.jpg" alt="Earth at night through the window"></td>
    <td><img src="docs/media/istok-photometer.jpg" alt="Photometer screen with a completed 900-second light curve"></td>
  </tr>
</table>

## Try a space elevator experiment

Why does a climber need a sideways force even when it travels straight up? The [C++17 experiment](docs/experiments/lift.md) lets you compare an ascent and a descent with the same passenger load. Export the force, apparent weight and drive power at 131 points along each trip.

The experiment runs from source. The two Linux downloads above have their own feature lists.

## Development plans

The next simulation milestone is **Istok-2**, a laboratory for assembling experiments, comparing fluid behaviour in orbit and on Earth, and servicing equipment on an attached exterior platform. Cooperative experiments are a longer-term goal.

[Roadmap and prototype screenshots](ROADMAP.md) · [Suggest an experiment](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md)

## Source code and support

The public repository includes the [WebGL client](CONTRIBUTING.md#web) and the [portable C++17 simulation core](CONTRIBUTING.md#cpp). The core includes a reproducible [drift experiment](ue5/examples/drift.cpp) and can be tested independently of Unreal. The UE5 application is distributed as a prebuilt Linux release.

[Report a problem](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](CONTRIBUTING.md) · [All releases](https://github.com/kenjaweallangels-gif/zero-g-diary/releases) · [License](LICENSE) · [Data and credits](THIRD-PARTY-NOTICES.md)
