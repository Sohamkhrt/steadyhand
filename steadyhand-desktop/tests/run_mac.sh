#!/bin/sh
# Runs tests/pointer_test.cpp against the packed app. The terminal needs the Accessibility permission.
# Usage: tests/run_mac.sh steady|auto <steadyhand-mac.dmg> <mac-tests.tar>
set -e
cd "$(dirname "$0")/.."
volume=$(hdiutil attach -nobrowse "$2" | tail -1 | cut -f3)
rm -rf installed && mkdir installed
cp -R "$volume/SteadyHand.app" installed/
hdiutil detach "$volume" >/dev/null
tar xf "$3"
app=$PWD/installed/SteadyHand.app/Contents/MacOS/SteadyHand
sw_vers -productVersion
uname -m
"$app" &
sleep 4
screencapture -x window.png || true
DYLD_FRAMEWORK_PATH=$PWD/installed/SteadyHand.app/Contents/Frameworks \
QT_PLUGIN_PATH=$PWD/installed/SteadyHand.app/Contents/PlugIns build/pointer_test "$app" "$1"
