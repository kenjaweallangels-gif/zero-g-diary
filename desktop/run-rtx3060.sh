#!/usr/bin/env bash
# Validated local profile: NVIDIA 595, Ubuntu 26.04, Wayland, RTX 3060 Laptop 6 GB.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# A desktop-wide GTK decoration shim can crash the AppImage runtime / Chromium GPU process.
if [[ "${LD_PRELOAD:-}" == *gtk-nocsd* ]]; then unset LD_PRELOAD; fi
extra=()
# Ubuntu restricts unprivileged user namespaces for unpackaged Electron binaries.
# This affects Chromium's process sandbox, not filesystem permissions of the game.
if command -v unshare >/dev/null && ! unshare -Ur true 2>/dev/null; then
  extra+=(--no-sandbox)
fi
exec "$ROOT/desktop/start-desktop.sh" --quality=high --angle=gl --platform=wayland "${extra[@]}" "$@"
