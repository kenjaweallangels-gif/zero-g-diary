#!/usr/bin/env bash
set -euo pipefail

# Build distributable public Alpha packages for Linux x64:
#   - ZeroGDiary-<version>-linux-x64.tar.gz (portable archive + user install/uninstall scripts)
#   - zero-g-diary_<deb_version>_amd64.deb (Debian/Ubuntu package installing into /opt/zero-g-diary)
#   - SHA256SUMS.txt

version="${1:?Usage: build-public-alpha-linux.sh <version> <packaged_linux_dir> <output_dir>}"
src_dir="${2:?Usage: build-public-alpha-linux.sh <version> <packaged_linux_dir> <output_dir>}"
out_dir="${3:?Usage: build-public-alpha-linux.sh <version> <packaged_linux_dir> <output_dir>}"

tools_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$tools_dir/../.." && pwd)"

src_dir="$(cd -- "$src_dir" && pwd)"
test -x "$src_dir/Aurora.sh"
if [[ ! -s "$src_dir/Aurora/Binaries/Linux/Aurora" && ! -s "$src_dir/Aurora/Binaries/Linux/Aurora-Linux-Shipping" ]]; then
  printf 'Packaged Linux binary not found under %s/Aurora/Binaries/Linux/\n' "$src_dir" >&2
  exit 1
fi

mkdir -p "$out_dir"
out_dir="$(cd -- "$out_dir" && pwd)"
deb_version="${version//-/\~}"
bundle_name="ZeroGDiary-${version}-linux-x64"
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/zgd-alpha-linux.XXXXXX")"
trap 'rm -rf -- "$work_dir"' EXIT

bundle_dir="$work_dir/$bundle_name"
mkdir -p "$bundle_dir"
cp -a "$src_dir/." "$bundle_dir/"

# Reduce packaged footprint cleanly inside the staging copy (never modifying the UE5 install):
# 1) strip unstripped DWARF debug info from third-party shared libs (e.g. ~1.85 GB libcef.so -> ~200 MB);
# 2) keep only ru / en-US / en-GB CEF3 Chromium locales.
if command -v strip >/dev/null 2>&1 && [[ -d "$bundle_dir/Engine/Binaries/ThirdParty" ]]; then
  find "$bundle_dir/Engine/Binaries/ThirdParty" -type f -name '*.so*' -exec chmod u+w {} + -exec strip --strip-debug {} + 2>/dev/null || true
fi
for loc_dir in "$bundle_dir"/Engine/Binaries/ThirdParty/CEF3/Linux/*/Resources/locales; do
  if [[ -d "$loc_dir" ]]; then
    find "$loc_dir" -maxdepth 1 -type f -name '*.pak' ! -name 'ru.pak' ! -name 'en-US.pak' ! -name 'en-GB.pak' -delete
  fi
done

icon_src="$repo_root/desktop/build/icon.png"
if [[ -f "$icon_src" ]]; then
  install -m 644 "$icon_src" "$bundle_dir/zero-g-diary.png"
fi

cat > "$bundle_dir/README-RU.txt" <<EOF
Zero G Diary («Аврора») — публичная альфа ${version} (Linux x64, Vulkan)
=======================================================================

Быстрый запуск без установки (portable):
  ./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed

Установка в профиль пользователя (ярлык в меню, команда zero-g-diary):
  ./install-linux.sh
Удаление из профиля пользователя:
  ./uninstall-linux.sh

Системные требования:
  - ОС: Ubuntu 22.04 / 24.04 x86-64 или совместимый дистрибутив Linux
  - GPU: поддержка Vulkan SM6 (ориентир приёмки: RTX 3060, 1920x1080)
  - Зависимости системы: libvulkan1, libx11-6, libasound2 (или libasound2t64)
  - ОЗУ: минимум 16 ГБ системной ОЗУ (ориентир)
  - Место на диске: ~4 ГБ свободного места

Где хранятся сохранения:
  ~/.local/share/Epic/Aurora/Saved/SaveGames/  (при запуске с -SaveToUserDir)
  или рядом со сборкой в Aurora/Saved/SaveGames/ (без -SaveToUserDir).

Основное управление:
  W/A/S/D           — движение / поступательная тяга
  Пробел / Ctrl     — вверх / вниз (или отталкивание)
  Мышь              — обзор; E — действие / панель / кресло / переключатели
  G                 — захват поручня; V — торможение
  L / Shift+L       — свет в отсеке / фонарь шлема
  F4                — скрыть / показать HUD
  F5 / F9           — быстрое сохранение / загрузка
  Esc / Tab         — меню; F1 — подсказки; - / + — ход времени; P — пауза

Известные ограничения публичной альфы:
  - Текущая публичная альфа ориентирована на знакомство со станцией («ИСТОК»,
    «МЕРИДИАН», каюты, фотометр) и кабиной H1.
  - Часть маршрутов следующих вех (полная кампания выхода в космос по 42 зонам,
    ручной перелёт и стыковка H1, обсерватория, второй корабль и посадки)
    продолжают дорабатываться к последующим выпускам.
EOF

cat > "$bundle_dir/README-EN.txt" <<EOF
Zero G Diary (Aurora) — Public Alpha ${version} (Linux x64, Vulkan)
================================================================

Portable launch (no system install required):
  ./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed

User-local install (adds application menu entry and zero-g-diary command):
  ./install-linux.sh
User-local uninstall:
  ./uninstall-linux.sh

System requirements:
  - OS: Ubuntu 22.04 / 24.04 x86-64 (or compatible Linux distro)
  - GPU: Vulkan SM6 capable GPU (reference profile: RTX 3060, 1920x1080)
  - System libs: libvulkan1, libx11-6, libasound2 (or libasound2t64)
  - RAM: 16 GB system RAM recommended
  - Disk: ~4 GB free space

Save location:
  ~/.local/share/Epic/Aurora/Saved/SaveGames/  (when launched with -SaveToUserDir)
  or Aurora/Saved/SaveGames/ inside the extracted directory.

Core controls:
  W/A/S/D           — move / translation thrust
  Space / Ctrl      — up / down / push off
  Mouse             — look; E — interact / console / seat / switches
  G                 — grab handrail; V — brake
  L / Shift+L       — room lighting / suit headlamp
  F4                — toggle HUD
  F5 / F9           — quick save / quick load
  Esc / Tab         — menu; F1 — controls help; - / + — time warp; P — pause

Known public alpha limits:
  - Focused on exploring the station interior (Istok, Meridian, quarters, photometer)
    and previewing the H1 cockpit.
  - Extended EVA across all 42 compartments, full manual H1 orbital flight & docking,
    observatory workflows, second craft, and surface landings are in active development.
EOF

{
  echo "Zero G Diary Public Alpha ${version} — Third-Party & Data Licenses"
  echo "================================================================"
  echo "Built with Unreal Engine 5. See NOTICES.txt and Engine third-party notices."
  echo
  for notice in NOTICES.txt Credits/STAR-CATALOG-LICENSE.txt Credits/LICENSE-HYG.txt Credits/TEXTURE-CREDITS.md Credits/OBSERVATORY-CREDITS.md Credits/PILOT-VOICE-CREDITS.md; do
    if [[ -f "$bundle_dir/$notice" ]]; then
      echo "--- $notice ---"
      cat "$bundle_dir/$notice"
      echo
    fi
  done
  for bin_lic in "$bundle_dir/Aurora/Binaries/Linux/Licenses/"*; do
    if [[ -f "$bin_lic" ]]; then
      echo "--- $(basename "$bin_lic") ---"
      cat "$bin_lic"
      echo
    fi
  done
} > "$bundle_dir/THIRD-PARTY-LICENSES.txt"

cat > "$bundle_dir/install-linux.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
install_dir="$data_home/zero-g-diary"
bin_dir="$HOME/.local/bin"
app_dir="$data_home/applications"
icon_dir="$data_home/icons/hicolor/512x512/apps"

mkdir -p "$install_dir" "$bin_dir" "$app_dir" "$icon_dir"
rm -rf -- "$install_dir.tmp"
mkdir -p "$install_dir.tmp"
cp -a "$here/." "$install_dir.tmp/"
rm -rf -- "$install_dir"
mv -- "$install_dir.tmp" "$install_dir"

icon_ref="zero-g-diary"
if [[ -f "$install_dir/zero-g-diary.png" ]]; then
  install -m 644 "$install_dir/zero-g-diary.png" "$icon_dir/zero-g-diary.png"
  icon_ref="$icon_dir/zero-g-diary.png"
fi

cat > "$bin_dir/zero-g-diary" <<RUNEOF
#!/usr/bin/env bash
set -euo pipefail
cd -- "$install_dir"
exec ./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed "\$@"
RUNEOF
chmod 755 "$bin_dir/zero-g-diary"

cat > "$app_dir/zero-g-diary.desktop" <<DESKEOF
[Desktop Entry]
Type=Application
Name=Zero G Diary
GenericName=Orbital Simulator
Comment=Orbital station and manned flight simulator (Unreal Engine 5)
Comment[ru]=Орбитальная станция «Аврора» — публичная альфа (UE5)
Exec=$bin_dir/zero-g-diary
TryExec=$bin_dir/zero-g-diary
Icon=$icon_ref
Terminal=false
Categories=Game;Simulation;
StartupNotify=true
DESKEOF
chmod 644 "$app_dir/zero-g-diary.desktop"

desktop_dir="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
if [[ -n "$desktop_dir" && -d "$desktop_dir" ]]; then
  cp -- "$app_dir/zero-g-diary.desktop" "$desktop_dir/zero-g-diary.desktop"
  chmod 755 "$desktop_dir/zero-g-diary.desktop"
  gio set "$desktop_dir/zero-g-diary.desktop" metadata::trusted true 2>/dev/null || true
fi
update-desktop-database "$app_dir" 2>/dev/null || true

printf 'Installed Zero G Diary into %s\n' "$install_dir"
printf 'Run with: %s/zero-g-diary\n' "$bin_dir"
EOF
chmod 755 "$bundle_dir/install-linux.sh"

cat > "$bundle_dir/uninstall-linux.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
rm -rf -- "$data_home/zero-g-diary"
rm -f -- "$HOME/.local/bin/zero-g-diary"
rm -f -- "$data_home/applications/zero-g-diary.desktop"
rm -f -- "$data_home/icons/hicolor/512x512/apps/zero-g-diary.png"
desktop_dir="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
if [[ -n "$desktop_dir" ]]; then
  rm -f -- "$desktop_dir/zero-g-diary.desktop"
fi
update-desktop-database "$data_home/applications" 2>/dev/null || true
printf 'Zero G Diary user installation removed. Saves under ~/.local/share/Epic/Aurora were preserved.\n'
EOF
chmod 755 "$bundle_dir/uninstall-linux.sh"

tar_path="$out_dir/${bundle_name}.tar.gz"
tar -C "$work_dir" -czf "$tar_path" "$bundle_name"

deb_root="$work_dir/deb"
mkdir -p "$deb_root/DEBIAN" "$deb_root/opt/zero-g-diary" "$deb_root/usr/bin" \
         "$deb_root/usr/share/applications" "$deb_root/usr/share/icons/hicolor/512x512/apps" \
         "$deb_root/usr/share/doc/zero-g-diary"

cp -a "$bundle_dir/." "$deb_root/opt/zero-g-diary/"
rm -f "$deb_root/opt/zero-g-diary/install-linux.sh" "$deb_root/opt/zero-g-diary/uninstall-linux.sh"
if [[ -f "$bundle_dir/zero-g-diary.png" ]]; then
  install -m 644 "$bundle_dir/zero-g-diary.png" "$deb_root/usr/share/icons/hicolor/512x512/apps/zero-g-diary.png"
fi
install -m 644 "$bundle_dir/THIRD-PARTY-LICENSES.txt" "$deb_root/usr/share/doc/zero-g-diary/copyright"

cat > "$deb_root/usr/bin/zero-g-diary" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
cd /opt/zero-g-diary
exec ./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed "$@"
EOF
chmod 755 "$deb_root/usr/bin/zero-g-diary"

cat > "$deb_root/usr/share/applications/zero-g-diary.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Zero G Diary
GenericName=Orbital Simulator
Comment=Orbital station and manned flight simulator (Unreal Engine 5)
Comment[ru]=Орбитальная станция «Аврора» — публичная альфа (UE5)
Exec=/usr/bin/zero-g-diary
TryExec=/usr/bin/zero-g-diary
Icon=zero-g-diary
Terminal=false
Categories=Game;Simulation;
StartupNotify=true
EOF
chmod 644 "$deb_root/usr/share/applications/zero-g-diary.desktop"

installed_kb="$(du -sk "$deb_root/opt/zero-g-diary" | awk '{print $1}')"
cat > "$deb_root/DEBIAN/control" <<EOF
Package: zero-g-diary
Version: ${deb_version}
Section: games
Priority: optional
Architecture: amd64
Installed-Size: ${installed_kb}
Maintainer: Zero G Diary <noreply@zerogdiary.com>
Depends: libc6, libvulkan1, libasound2t64 | libasound2, libx11-6
Description: Zero G Diary — orbital space station simulator (Public Alpha)
 Explore the orbital station Aurora (Istok laboratory, Meridian modules),
 inspect working instruments and hatches, and enter the H1 pilot seat.
 Built natively with Unreal Engine 5 (Vulkan SM6).
EOF

deb_path="$out_dir/zero-g-diary_${deb_version}_amd64.deb"
dpkg-deb --root-owner-group --build "$deb_root" "$deb_path"
dpkg-deb -I "$deb_path"

(
  cd "$out_dir"
  sha256sum "${bundle_name}.tar.gz" "$(basename "$deb_path")" > SHA256SUMS.txt
)
cat "$out_dir/SHA256SUMS.txt"
