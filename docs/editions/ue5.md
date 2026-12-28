**English** · [Русский](ue5-RU.md) · [Zero G Diary](../../README.md) · [Laptop Edition](laptop.md)

# Unreal Engine 5 · 0.3.0-alpha.2

**Linux x86-64 · Vulkan SM6 · Tested on Ubuntu 24.04 · Mainly Russian interface**

Start in the Meridian living quarters, visit the optical bench in Istok and take a look inside the H1 cockpit. The application runs independently of the Unreal Editor.

## Download and launch

Both packages contain the same build. Choose one. Open a terminal in your download folder. The first command checks the SHA-256 digest. Continue only if it passes.

### Install with APT

[Download DEB · 1061 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/zero-g-diary_0.3.0.alpha.2_amd64.deb)

Installation adds a shortcut to your application menu. The original SHA256SUMS.txt uses a tilde before alpha. The command below uses the filename on GitHub with a dot.

```bash
printf '%s  %s\n' '6243f2199e4619a7efc50a026dd729d449a1799066d37e3a261c59ca144a293f' 'zero-g-diary_0.3.0.alpha.2_amd64.deb' | sha256sum -c -
```

```bash
sudo apt install ./zero-g-diary_0.3.0.alpha.2_amd64.deb
zero-g-diary
```

### Run without installing

[Download TAR.GZ · 1121 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz)

Extract the archive into a writable folder.

```bash
printf '%s  %s\n' '4577d9b76bb771fd8e9cc49aa231358b4bddce70ca19f62cbfa1a903b4996196' 'ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz' | sha256sum -c -
```

```bash
tar -xzf ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz
cd ZeroGDiary-0.3.0-alpha.2-linux-x64
./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed
```

After extraction, you can optionally install for the current user with `./install-linux.sh`. Use `./uninstall-linux.sh` to remove that installation.

![Meridian living quarters](../media/meridian.jpg)

## Your first few minutes on board

1. Press **L** in Meridian. Watch how the lighting changes along the walls and around the hatches.
2. Approach the optical bench in Istok. When prompted, press **E** to start a recording. The photometer measures illuminance at the window in lux.
3. Let the recording run for 900 seconds of simulation time. Compare the curve with the view of Earth. The shape depends on where the station was in its orbit when you started.

<table>
  <tr>
    <th width="50%">Optical bench</th>
    <th width="50%">H1 cockpit</th>
  </tr>
  <tr>
    <td><img src="../media/istok-photometer.jpg" alt="Photometer readings over 900 seconds"></td>
    <td><img src="../media/h1-cockpit.jpg" alt="H1 instruments"></td>
  </tr>
</table>

## Changes in alpha 2

The astronaut’s body now stays in place when you turn your head. The simulator skips lights in hidden compartments and reduces interior shadow resolution to lower GPU load.

On a test PC with an RTX 3060 at 1920 × 1080, median GPU frame time in Meridian fell from 62.55 to 44.19 ms. Performance varies with the scene, hardware and settings.

[Release notes](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/ue5-0.3.0-alpha.2) · [SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/SHA256SUMS.txt) · [Report a bug](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](../../CONTRIBUTING.md)
