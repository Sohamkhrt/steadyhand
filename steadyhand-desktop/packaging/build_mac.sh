#!/bin/sh
# Builds SteadyHand.app for Apple silicon and Intel, with the Qt it needs inside, and packs it as a .dmg.
# Usage: packaging/build_mac.sh <Qt folder> <output .dmg>
set -e
qt=$1 out=$2
cd "$(dirname "$0")/.."
icons=$(mktemp -d)/steadyhand.iconset
mkdir "$icons"
for size in 16 32 128 256; do
    sips -z $size $size packaging/icon-1024.png --out "$icons/icon_${size}x${size}.png" >/dev/null
    sips -z $((size * 2)) $((size * 2)) packaging/icon-1024.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
cmake -B build -DCMAKE_PREFIX_PATH="$qt" -DCMAKE_OSX_ARCHITECTURES="arm64;x86_64"
cmake --build build -j4 --target steadyhand session_test pointer_test
app=build/SteadyHand.app
mkdir -p $app/Contents/Resources
iconutil -c icns "$icons" -o $app/Contents/Resources/steadyhand.icns
"$qt/bin/macdeployqt" $app -no-plugins 2>&1 | grep -v "^WARNING" || true
mkdir -p $app/Contents/PlugIns/platforms $app/Contents/PlugIns/styles
cp "$qt/plugins/platforms/libqcocoa.dylib" $app/Contents/PlugIns/platforms/
cp "$qt"/plugins/styles/*.dylib $app/Contents/PlugIns/styles/ 2>/dev/null || true
strip -x $app/Contents/MacOS/SteadyHand
# There is no Apple developer certificate, so this only seals the app; it does not name its maker.
codesign --force --deep --sign - $app
codesign --verify --deep --strict $app
folder=$(mktemp -d)
cp -R $app "$folder/"
ln -s /Applications "$folder/Applications"
hdiutil create -volname SteadyHand -srcfolder "$folder" -format UDZO -ov "$out"
