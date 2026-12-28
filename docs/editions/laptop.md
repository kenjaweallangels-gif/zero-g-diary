**English**　/　[Русский](laptop-RU.md)　·　[Zero G Diary](../../README.md)　·　[UE5](ue5.md)

# Laptop Edition · 1.8.0-rc.4

**Linux x86-64  ·  AppImage  ·  WebGL 2**　/　[GitHub Release](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/laptop-1.8.0-rc.4)

Explore the station in the original Three.js simulator. Pick this edition for an integrated GPU or to compare changes in a browser.

![Station overview rendered from the public WebGL source](../media/web-overview.png)

### AppImage · [Download · 497 MiB](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage)

In the folder containing the download, check the hash. Continue only if it matches.

```bash
printf '%s  %s\n' '81267a29f25109b5b52fa0fcfade4aad1fabc4cf39f18e51527255f450b47b44' 'orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage' | sha256sum -c -
```

```bash
chmod +x orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
./orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
```

## Another way in · WebGL 2

The same generation is available as source. With Node.js 22.12+ and npm, run the following in a fresh terminal. Open the local URL printed by Vite. Try `npm run desktop` for Electron if its desktop dependencies are installed.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
npm ci
npm run dev
```

![External view from the public web version](../media/web-eva.png)

## What to try

Find the station silhouette against the day side of Earth. Switch viewpoints and compare the edges of the solar panels. Report the viewpoint, time, GPU and browser if details vanish. The pictures here come from the public web source. The AppImage is a fixed release and can differ from current source.

The AppImage is the reference for the original station layout, not a way to run Unreal features. The distribution still uses the historical name Aurora. No Windows or macOS installers are attached.

[SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/SHA256SUMS.txt) · [Report a bug](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Contribute](../../CONTRIBUTING.md)
