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

# The shortcuts, and a picture of the window at work.
"$app" &
sleep 4
press 1
press 8
"$app" --status
"$app" --status | grep -q '^Turn off; auto-click 2 s' || { echo "FAIL  Control+Option+S and C"; exit 1; }
choose 'Practice tremor: Severe' >/dev/null
sleep 5
"$app" --status
"$app" --status | grep -q 'Hz tremor; .* removed' || { echo "FAIL  practice tremor through accessibility"; exit 1; }
screencapture -x mac-window.png || true
export DYLD_FRAMEWORK_PATH=$PWD/installed/SteadyHand.app/Contents/Frameworks QT_PLUGIN_PATH=$PWD/installed/SteadyHand.app/Contents/PlugIns
echo "script while shaking"; press 8; "$app" --status
echo "keyboard while shaking"; build/pointer_test "$app" shortcut 8; sleep 1; "$app" --status
choose 'Practice tremor: Off' >/dev/null; sleep 1
echo "script at rest"; press 8; "$app" --status
echo "keyboard at rest"; build/pointer_test "$app" shortcut 8; sleep 1; "$app" --status
exit 1
press 1
press 8
"$app" --status
"$app" --status | grep -q '^Turn on; auto-click Off' || { echo "FAIL  switching off by shortcut"; exit 1; }
press 12
"$app" --status | grep -q 'not running' || { echo "FAIL  Control+Option+Q"; exit 1; }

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
