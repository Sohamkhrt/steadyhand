#!/bin/sh
# Builds dist/SteadyHand.exe on Linux with MinGW-w64 (apt install g++-mingw-w64-x86-64).
# Usage: ./build.sh [output file] [extra compiler flags]
set -e
cd "$(dirname "$0")"
out=${1:-dist/SteadyHand.exe}
[ $# -gt 0 ] && shift
mkdir -p "$(dirname "$out")"
res=$(mktemp --suffix=.o)
trap 'rm -f "$res"' EXIT
x86_64-w64-mingw32-windres -I src/win src/win/app.rc "$res"
x86_64-w64-mingw32-g++-posix -std=c++20 -O2 -Wall -Wextra -DUNICODE -D_UNICODE -DNOMINMAX -D_WIN32_WINNT=0x0A00 \
  -DNTDDI_VERSION=0x0A00000C "$@" src/dsp/*.cpp src/core/*.cpp src/win/*.cpp "$res" -o "$out" \
  -municode -mwindows -static -s -lcomctl32 -lgdiplus -ldwmapi -lgdi32 -lshell32 -ladvapi32
echo "Built $out"
