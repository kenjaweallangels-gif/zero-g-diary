**English** · [Русский](ROADMAP-RU.md) · [Zero G Diary](README.md)

# Development roadmap

[**Laptop Edition 1.8.0-rc.4**](docs/editions/laptop.md) and [**UE5 0.3.0-alpha.2**](docs/editions/ue5.md) are the two downloadable Linux releases. This page describes work towards future releases. The simulator comes first.

## In development · Istok-2

The public UE5 alpha has an optical bench in **Istok**. **Istok-2** is a separate laboratory under development. The aim is to let people build an experiment, change one condition and see the effect on the equipment itself.

<table>
  <tr>
    <th width="50%">Prototype · circular laboratory</th>
    <th width="50%">Prototype · water in contact with a wick</th>
  </tr>
  <tr>
    <td><img src="docs/media/istok2-hall.png" alt="Experiment stations around the perimeter of Istok-2"></td>
    <td><img src="docs/media/istok2-wick.png" alt="Water and wick test chamber"></td>
  </tr>
</table>

### What we want to verify before release

- **Assembly.** Fit a component by hand, change its position, save the setup and reproduce the same configuration after loading.
- **Fluids.** Compare how the same volume of water spreads along a wick in microgravity and under Earth gravity. Record the initial conditions so another player can repeat the test.
- **Exterior work.** Reach the platform from the station, isolate one fixture and service it while neighbouring equipment keeps running.
- **Performance.** Measure frame times inside the laboratory and on the platform. Publish the hardware, graphics settings and test route alongside the results.

[Propose an experiment](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md) · [Test the public simulation core](CONTRIBUTING.md#cpp)

## Equatorial lift

The [public C++17 experiment](docs/experiments/lift.md) models a hypothetical tether between an equatorial terminal and a geostationary hub. Its tests cover the rotating reference frame, the thermal response to losing two pumps, cabin movement and the sky during an emergency stop.

The UE5 prototype connects those calculations to the crew deck, passenger cabins and exterior observation cameras. Before a downloadable release, we plan to verify return trips, recovery after a stop and frame times on a dedicated test machine.

## Planned simulator milestones

These are development targets. The [release notes](https://github.com/kenjaweallangels-gif/zero-g-diary/releases) describe each shipped build.

| Area | Goal |
| --- | --- |
| Observation | Follow a target from the naked-eye view into a telescope, account for Earth blocking the view and record observations. |
| Spacewalks | Complete an airlock cycle, work along the truss with a tether and return using the suit propulsion unit. |
| H1 spacecraft | Undock, fly around the station manually and dock again in one session. |
| Station systems | Trace a leak or electrical fault, isolate the damaged section and restore service. |
| Cooperation | Share an experiment with other players, divide responsibilities and compare readings from the same setup. |

<details>
<summary>Technical goals by milestone</summary>

Version numbers are planning targets. Timing and scope may change.

- **0.4 · Optics.** Star catalogue, dark adaptation, 1× to 10× magnification, solar protection, PNG and WebM capture.
- **0.5 · Spacesuit.** Route and collision checks across 42 zones, motion in the rotating ring, two airlocks, a 25 m tether and a SAFER propulsion unit.
- **0.6 · H1 flight.** Pressure interlocks, hatch seal compression, leaving the seat in flight and manual docking.
- **0.7 · Emergencies.** Cabin pressure loss, power and air filtration failures, radiator damage, crew rescue and fault diagnosis.
- **0.8–1.0 · Teamwork and expeditions.** Split duties between up to five participants. Longer-term targets include a second spacecraft, the Moon, Mars, Venus, communication delays and surface operations.

</details>

## Longer-term projects

Teaching tools, OpenXR support and experiments in other orbital environments are longer-term goals. **Kepler Shift** is a separate story project about investigating contradictory station records. The narrative outline contains spoilers.

[Concept gallery](docs/vision.md) · [Story outline](docs/narrative/KEPLER-SHIFT-EN.md) · [Simulation and story design](docs/SYMBIOSIS-PLAN-EN.md)
