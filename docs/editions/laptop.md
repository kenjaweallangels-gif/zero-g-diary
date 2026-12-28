**English** · [Русский](laptop-RU.md) · [Zero G Diary](../../README.md) · [UE5](ue5.md)

# Laptop Edition · 1.8.0-rc.4

**Linux x86-64 · WebGL 2 · Mainly Russian interface**

A single-file application for laptops and PCs with integrated graphics. The download still uses the original project name, Aurora.

## Download and launch

Open a terminal in your download folder. The first command checks the SHA-256 digest. Continue only if it passes.

### Run the AppImage

[Download AppImage · 497 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage)

```bash
printf '%s  %s\n' '81267a29f25109b5b52fa0fcfade4aad1fabc4cf39f18e51527255f450b47b44' 'orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage' | sha256sum -c -
```

```bash
chmod +x orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
./orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
```

![Orbital view from the public WebGL client.](../media/web-overview.png)

## Your first few minutes on board

1. Look around with the mouse. Use **W A S D** to move.
2. Float towards a handrail. When the prompt appears, press **G** to grab it, then **Space** to push off. Watch how long you keep moving without another push.
3. Press **F7** to explore with the free camera. Press it again to return to the astronaut. **H** opens the controls.

![Station modules and truss in the public WebGL client](../media/web-eva.png)

Both images come from the web client. [Run it from source](../../CONTRIBUTING.md#web) to change a scene and see the results in your browser.

[Release notes](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/laptop-1.8.0-rc.4) · [SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/SHA256SUMS.txt) · [Report a bug](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](../../CONTRIBUTING.md)
