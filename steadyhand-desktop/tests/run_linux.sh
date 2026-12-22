#!/bin/sh
# Runs tests/pointer_test.cpp against the app on a real Linux desktop session without a monitor.
# Needs root, /dev/uinput, and a machine whose mouse you do not mind losing for two minutes.
# Usage: tests/run_linux.sh x11|wayland steady|auto <SteadyHand program> <pointer_test program>
set -e
here=$(cd "$(dirname "$0")" && pwd)
session=$1 mode=$2 app=$3 test=$4
export XDG_RUNTIME_DIR=/tmp/steadyhand-run XDG_CONFIG_HOME=/tmp/steadyhand-config
rm -rf "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME"
mkdir -m 700 "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME"
if [ "$session" = x11 ]; then
    Xorg :9 -config "$here/xorg.conf" -noreset -novtswitch -sharevts >/tmp/session.log 2>&1 &
    export DISPLAY=:9
    unset WAYLAND_DISPLAY
    sleep 3
    openbox &
else
    WLR_BACKENDS=headless,libinput WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman LIBSEAT_BACKEND=builtin \
        sway -d -c "$here/sway.conf" >/tmp/session.log 2>&1 &
    for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; [ -s /tmp/sway-env ] && break; done
    export $(grep -E '^(DISPLAY|WAYLAND_DISPLAY)=' /tmp/sway-env)
fi
session_pid=$!
sleep 1
"$app" &
sleep 2
result=0
if [ "$session" = x11 ]; then
    # The shortcuts, and a picture of the window at work.
    "$test" "$app" plug &
    sleep 2
    xdotool key ctrl+alt+s; sleep 0.5; "$app" --status
    "$app" --status | grep -q '^Turn off; auto-click Off' || { echo "FAIL  Ctrl+Alt+S"; result=1; }
    xdotool key ctrl+alt+c; sleep 0.5
    "$app" --status | grep -q 'auto-click 2 s' || { echo "FAIL  Ctrl+Alt+C"; result=1; }
    window=$(xdotool search --name '^SteadyHand$' | tail -1)
    xdotool mousemove --window "$window" 342 464; sleep 0.3
    xdotool click 1; sleep 4
    import -window "$window" "$here/../linux-window.png"
    "$app" --status
    xdotool mousemove --window "$window" 58 464 click 1; sleep 0.3
    xdotool key ctrl+alt+c ctrl+alt+s; sleep 0.5
    "$app" --status | grep -q '^Turn on; auto-click Off' || { echo "FAIL  switching off by shortcut"; result=1; }
    wait $!
fi
"$test" "$app" "$mode" || result=1
kill $session_pid 2>/dev/null || true
exit $result
