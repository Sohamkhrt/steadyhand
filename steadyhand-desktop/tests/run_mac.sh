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
press() { osascript -e "tell application \"System Events\" to key code $1 using {control down, option down}"; sleep 1; }
choose() { osascript -e "tell application \"System Events\" to tell process \"SteadyHand\" to click (first UI element of window 1 whose description is \"$1\" or title is \"$1\")"; }


look() { echo "SEEN $1: $("$app" --status)"; osascript -e 'tell application "System Events" to get name of first process whose frontmost is true' | sed 's/^/SEEN   front: /'
 osascript -l JavaScript -e 'ObjC.import("CoreGraphics"); "SEEN   flags hid " + $.CGEventSourceFlagsState(1) + " session " + $.CGEventSourceFlagsState(0)'
 ioreg -l -w 0 | grep -o 'SecureInput[^,}]*' | head -1 | sed 's/^/SEEN   /' || true; }
shot() { screencapture -x s.png; sips -Z 900 -s format jpeg -s formatOptions 45 s.png --out s.jpg >/dev/null; echo "SHOT $1 $(base64 -i s.jpg | tr -d '\n')"; }
"$app" & 
sleep 4
press 1; press 8; look "on, auto 2 s"
sleep 5; press 8; look "auto-click, no practice, key C"
"$app" --status | grep -q 'auto-click Off' || "$app" --auto-click
choose 'Practice tremor: Severe' >/dev/null; sleep 4; look "practice, no auto-click"; press 8; look "key C"
"$app" --status | grep -q 'auto-click Off' && "$app" --auto-click
shot before; sleep 5; look "practice and auto-click"; press 8; look "key C"; shot after
exit 1
export DYLD_FRAMEWORK_PATH=$PWD/installed/SteadyHand.app/Contents/Frameworks
export QT_PLUGIN_PATH=$PWD/installed/SteadyHand.app/Contents/PlugIns
for attempt in 1 2 3; do
    "$app" &
    sleep 4
    if "$app" --status | grep -q '^Turn off'; then "$app" --toggle; fi  # left on by the last attempt
    if ! "$app" --status | grep -q 'auto-click Off'; then "$app" --auto-click; fi
    result=0
    build/pointer_test "$app" "$1" || result=$?
    [ $result = 3 ] || break
    echo "The machine stalled during attempt $attempt."
    "$app" --quit || true
    sleep 1
done
exit $result
