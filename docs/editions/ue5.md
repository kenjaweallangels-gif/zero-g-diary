**English**　/　[Русский](ue5-RU.md)　·　[Zero G Diary](../../README.md)　·　[Laptop Edition](laptop.md)

# Unreal Engine 5 · 0.3.0-alpha.2

**Linux x86-64  ·  Vulkan SM6  ·  Ubuntu 24.04**　/　[GitHub Release](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/ue5-0.3.0-alpha.2)

Explore Meridian, dim the lights and watch the Earth from Istok. This public alpha includes the optical photometer and a preview of the H1 cockpit.

![Meridian living quarters in UE5](../media/meridian.jpg)

### Ubuntu · [Download DEB · 1061 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/zero-g-diary_0.3.0.alpha.2_amd64.deb)

Use the filename shown in GitHub Assets. The original checksum manifest uses a tilde before “alpha”, while the GitHub download uses a dot. The digest below is the same. Run the check in the download folder and continue only if it passes.

```bash
printf '%s  %s\n' '6243f2199e4619a7efc50a026dd729d449a1799066d37e3a261c59ca144a293f' 'zero-g-diary_0.3.0.alpha.2_amd64.deb' | sha256sum -c -
```

```bash
sudo apt install ./zero-g-diary_0.3.0.alpha.2_amd64.deb
zero-g-diary
```

### Portable alternative · [TAR.GZ · 1121 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz)

Use this instead of the DEB to try the same build without installing it. Verify the archive before unpacking.

```bash
printf '%s  %s\n' '4577d9b76bb771fd8e9cc49aa231358b4bddce70ca19f62cbfa1a903b4996196' 'ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz' | sha256sum -c -
```

```bash
tar -xzf ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz
cd ZeroGDiary-0.3.0-alpha.2-linux-x64
./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed
```

Optional per-user install from this folder — `./install-linux.sh`. Remove with — `./uninstall-linux.sh`.

## First visit

In Meridian, press **L** and watch the light on the walls. Turn your head, then pause and resume. If the torso moves away from the viewpoint, report the rotation and room. In Istok, try the 900-second photometer series.

| H1 | Istok |
|---|---|
| ![H1 cockpit preview](../media/h1-cockpit.jpg) | ![Photometer readout](../media/istok-photometer.jpg) |

## What changed in alpha 2

- The body follows the astronaut independently of head rotation. Automated checks include a paused 180° turn.
- Lights behind closed sightlines are culled. Interior shadow resolution was reduced.
- On one RTX 3060 at 1920 × 1080, the median GPU time in Meridian fell from 62.55 to 44.19 ms. The exterior view reached a median 44.86 FPS. These were different scenes. Results vary by machine.
- The release passed 1,140 runtime checks and seven CTest suites at packaging time. Please report any remaining body or lighting issues.

## Scope

This package runs without the Unreal Editor. The public tree exposes portable headers and tests. The full UE project, unrestricted EVA, complete manual docking, the new Istok-2 lab and the story campaign are outside this release.

[SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/SHA256SUMS.txt) · [Report a bug](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](../../CONTRIBUTING.md)
