#!/bin/sh
# Packs the built app and the Qt libraries it needs into one file that runs on most Linux systems.
# Usage: packaging/build_appimage.sh <build folder> <output file>
set -e
build=$(realpath "$1") out=$(realpath -m "$2")
cd "$(dirname "$0")"
arch=$(uname -m)
tools=$(mktemp -d)
trap 'rm -rf "$tools"' EXIT
get() {
    curl -sSfL -o "$tools/$(basename "$1")" "https://github.com/linuxdeploy/$1"
}
get "linuxdeploy/releases/download/1-alpha-20251107-1/linuxdeploy-$arch.AppImage"
get "linuxdeploy-plugin-qt/releases/download/1-alpha-20250213-1/linuxdeploy-plugin-qt-$arch.AppImage"
(cd "$tools" && sha256sum -c --ignore-missing) <<'SUMS'
c20cd71e3a4e3b80c3483cef793cda3f4e990aca14014d23c544ca3ce1270b4d  linuxdeploy-x86_64.AppImage
15106be885c1c48a021198e7e1e9a48ce9d02a86dd0a1848f00bdbf3c1c92724  linuxdeploy-plugin-qt-x86_64.AppImage
620095110d693282b8ebeb244a95b5e911cf8f65f76c88b4b47d16ae6346fcff  linuxdeploy-aarch64.AppImage
bf1c24aff6d749b5cf423afad6f15abd4440f81dec1aab95706b25f6667cdcf1  linuxdeploy-plugin-qt-aarch64.AppImage
SUMS
chmod +x "$tools"/*
DESTDIR=$tools/AppDir cmake --install "$build" --prefix /usr
export APPIMAGE_EXTRACT_AND_RUN=1 QMAKE=${QMAKE:-/usr/bin/qmake6} LDAI_OUTPUT="$out" OUTPUT="$out"
"$tools/linuxdeploy-$arch.AppImage" --appdir "$tools/AppDir" --plugin qt --output appimage
