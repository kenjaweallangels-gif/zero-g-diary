**English** · [Русский](lift-ru.md) · [Zero G Diary](../../README.md)

# A sideways force on a vertical trip

A climber moves along a tether that turns with Earth. Higher points on the tether travel east faster. The climber must gain that speed on ascent and lose it on descent. Compare both trips to see where the lateral force changes sign.

## Run on Linux

You need CMake 3.16 or later and a C++17 compiler. From the repository root, run the commands below.

```bash
cmake -S ue5 -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 1
ctest --test-dir build --output-on-failure
./build/lift-demo > up.csv
./build/lift-demo --descent > down.csv
./build/lift-demo --eco > slow.csv
```

Open the files in a spreadsheet using commas as separators and a decimal point. Plot `east_N` against `height_km`. The two curves mirror each other. At a stop, the correction falls to zero. The [example](../../ue5/examples/lift.cpp) includes the start, the finish and intermediate samples on the short acceleration ramps.

## Check your results

The default trip carries 16 passengers and four crew. Total mass is 19,553.1 kg. These are sample values from the model.

| Profile | Hours | Fastest vertical speed | Lateral force at that speed |
| --- | ---: | ---: | ---: |
| Ascent | 208.335 | +55 m/s | +156.84 N |
| Descent | 208.335 | −55 m/s | −156.84 N |
| Economy ascent | 231.483 | +49.5 m/s | +141.16 N |

The eastward reaction is `2 × mass × Earth rotation rate × vertical speed`. Positive values point east. Try `--passengers 0` and `--passengers 20`. The four crew stay aboard. Which columns change with mass?

- `seconds` measures time from departure. `speed_m_s` is positive upward.
- `axial_g` measures the load along the tether in units of standard gravity. It includes acceleration and the effect of Earth's rotation.
- `drive_MW` is electric power at the drive. Negative values indicate regeneration. `traction_kN` gives the axial force.
- `reserve_ratio` divides the assumed limiting load by the modeled load. It is dimensionless.

## Model boundaries

This is a hypothetical engineering scenario. The [tether model](../../ue5/Aurora/Source/Aurora/Public/EquatorialLift.h) assumes a tapered line, an equatorial anchor, a working stress of 30 GPa and a prescribed speed profile. The CSV describes nominal travel. The [test suite](../../ue5/tests/equatorial-lift.cpp) covers additional cases. Real tether oscillations, extreme weather and material qualification remain open research questions. The numbers are unsuitable for equipment design or flight planning.

The [sky test](../../ue5/tests/equator-sky.cpp) holds the cabin for 900 seconds. The climber stays at one altitude while Earth continues to rotate. The engine-independent code uses a spherical visual Earth and a separate equatorial radius for the dynamics.
