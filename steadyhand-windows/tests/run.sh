#!/bin/sh
# Checks the filter and cursor logic on Linux.
set -e
cd "$(dirname "$0")/.."
bin=$(mktemp)
trap 'rm -f "$bin"' EXIT
g++ -std=c++20 -O2 -Wall -Wextra tests/core_test.cpp src/dsp/*.cpp src/core/*.cpp -o "$bin"
"$bin" tests/reference.txt
