#!/usr/bin/env bash
# Local review archive only. Never include history, engine assets or developer profiles.
set -euo pipefail
cd "$(dirname "$0")/../.."
rev=$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
files=(LICENSE ue5/CMakeLists.txt
  ue5/tests/{core,flight,observatory,pilot-radio,quarter,vector,vehicle}-test.cpp
  ue5/reference/{GondolaResources,Orbit,StationCoast,VectorEnvironment,Vehicle}Reference.h
  ue5/Aurora/Source/Aurora/Public/{ActuatorCore,ArchiveSampling,CabinCirculator,CommonStowageCore,EarthTileWindow,EvaTether,FlightCore,InteriorContact,LabPhotometer,LunarSurfaceCore,ObservatoryCore,OrbitalLightingCore,PilotRadio,PilotSealSection,QuarterDoorCore,QuarterVentilation,RoomLightingCircuit,SimCore,StationCoast,TelemetryCore,TrafficCore,VectorEnvironment,VectorPower,VehicleCore,WaterProcessor}.h)
if git cat-file -e "$rev:ue5/examples/drift.cpp" 2>/dev/null; then files+=(ue5/examples/drift.cpp); fi
git archive "$rev" "${files[@]}" | tar -x -C "$tmp"
if git cat-file -e "$rev:ue5/tools/public-core/README.md" 2>/dev/null; then
  git show "$rev:ue5/tools/public-core/README.md" > "$tmp/README.md"
else
  printf "%s\n" "# Zero G Diary · C++17" "cmake -S ue5 -B build" "cmake --build build --parallel 1" "ctest --test-dir build --output-on-failure" > "$tmp/README.md"
fi
if git cat-file -e "$rev:ue5/tools/public-core/CONTRIBUTING.md" 2>/dev/null; then
  git show "$rev:ue5/tools/public-core/CONTRIBUTING.md" > "$tmp/CONTRIBUTING.md"
  files+=(CONTRIBUTING.md)
fi
if git cat-file -e "$rev:ue5/tools/public-core/core.yml" 2>/dev/null; then
  mkdir -p "$tmp/.github/workflows"
  git show "$rev:ue5/tools/public-core/core.yml" > "$tmp/.github/workflows/core.yml"
  files+=(.github/workflows/core.yml)
fi
cd "$tmp"
for f in "${files[@]}" README.md; do
  [[ -f $f && ! -L $f ]] || exit 1
done
if grep -El '(/home/|/media/|@gmail[.]com|BEGIN .*PRIVATE KEY|github_pat_|ghp_)' "${files[@]}" README.md >&2; then
  exit 1
else
  [[ $? == 1 ]] || exit 1
fi
cmake -S ue5 -B build >&2
cmake --build build --parallel 1 >&2
ctest --test-dir build --output-on-failure --no-tests=error >&2
tar --owner=0 --group=0 --numeric-owner --mtime=@0 -czf - README.md "${files[@]}"
