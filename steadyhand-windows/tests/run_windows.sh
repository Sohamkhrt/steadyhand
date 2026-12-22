#!/bin/sh
# Runs the real app and tests/windows_test.cpp against it, under Wine. On Linux without a
# display, start one first: Xvfb :9 -screen 0 1600x900x24 & export DISPLAY=:9
# Usage: tests/run_windows.sh [auto]   steadying, or auto-click
# The app ignores simulated input, so this uses a build that accepts input carrying a test tag.
set -e
cd "$(dirname "$0")/.."
tag=-DSTEADYHAND_TEST_INPUT=0x57EAD1
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
./build.sh "$dir/SteadyHand.exe" $tag
x86_64-w64-mingw32-g++-posix -std=c++20 -O2 -Wall -Wextra -D_WIN32_WINNT=0x0A00 $tag tests/windows_test.cpp src/dsp/*.cpp -static -o "$dir/test.exe"
export WINEDEBUG=${WINEDEBUG:--all}
wine reg delete 'HKCU\Software\SteadyHand' /f >/dev/null 2>&1 || true
wine "$dir/SteadyHand.exe" &
sleep 4
wine "$dir/test.exe" "$@"
