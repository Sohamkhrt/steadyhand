# SteadyHand for Windows

Takes hand tremor out of the mouse pointer everywhere in Windows: the desktop, every program, every browser. One 1 MB file, `SteadyHand.exe`, with nothing to install. It makes no network connections.

It uses the same filter as the SteadyHand web app: adaptive Kalman, notch and low-pass at 120 Hz, with an FFT that measures the tremor and retunes the filter.

## Use it

1. Open `SteadyHand.exe`. Windows warns about an unknown publisher because the file is not code-signed: choose **More info**, then **Run anyway**. If Smart App Control is on, Windows may refuse to run it at all.
2. Press **Turn on**.
3. To try it with a steady hand, pick a practice tremor and switch SteadyHand off and on.

| | |
| --- | --- |
| **Ctrl+Alt+S** | Steadying on or off |
| **Ctrl+Alt+C** | Auto-click on or off |
| **Ctrl+Alt+Q** | Quit and get the normal pointer back at once |

Closing the window leaves SteadyHand running; its icon is near the clock. If SteadyHand ever crashes, Windows goes back to the normal pointer by itself.

## Auto-click

Pressing a button can jolt a shaky hand, so SteadyHand can click for you. It is off until you choose a time (1, 1.5, 2 or 3 seconds) or press Ctrl+Alt+C. Then rest the pointer on something: a ring fills around it and it left-clicks once. Moving away cancels the click.

It clicks only where your hand has moved the pointer. It never clicks because you switched it on, pressed a button yourself, scrolled, or another program moved the pointer, and it does not click again until the pointer has travelled 32 px. It works while steadying is on, so Ctrl+Alt+S stops it too. Your choice is remembered next time. It does not do right-clicks, double-clicks or drags.

## How it works

1. A low-level mouse hook sees each movement before the pointer moves, and cancels it. Your Windows speed and acceleration settings still apply.
2. The filter runs on that movement 120 times a second and `SetCursorPos` puts the real pointer on the steadied path. Clicks, hover, menus and scrolling stay ordinary Windows input, so programs need no changes.
3. While a button is down the pointer holds still until the hand moves 4 to 24 px, depending on the size of the tremor. A shake during a click does not become a drag.

## Limits

- Programs run as administrator, such as Task Manager, hide the mouse from ordinary programs. The pointer is not steadied over them unless SteadyHand is also run as administrator. The lock screen and permission prompts are never steadied.
- Games that hide the pointer are left alone.
- Mouse and trackpad only. Touch and pen pass through unchanged.
- Sizes are in screen pixels, not millimetres, and depend on the mouse speed setting.
- It is an assistive tool, not a medical device. It has been tested with simulated tremor, not yet with people who have one.
- Needs 64-bit Windows 10 version 1709 or later.

## What has been tested

- `tests/run.sh`: the C++ filter gives the same numbers as the web app's TypeScript filter, to within 0.000001, over 12 runs. Also clicks, drags, auto-click timing, screen edges and two displays.
- `tests/run_windows.sh`: the real app under Wine 9, a Windows-compatible layer on Linux, with a second program playing a shake of about 5 Hz and 32 px and clicking 28 px targets. SteadyHand off: 3 of 8 hit. On: 8 of 8. Also shortcuts, dragging, practice tremor and quitting. `tests/run_windows.sh auto` checks auto-click: the same shaking hand rests on a target and clicks it exactly once, with no click when it is off, just switched on, after a real press, or when another program moves the pointer. That build accepts the test's simulated mouse input; it is otherwise the same code.
- **Not tested:** real Windows, a physical mouse or trackpad, mixed display scaling, games.

## Build

On Linux: `apt install g++-mingw-w64-x86-64`, then `./build.sh`. The result is `dist/SteadyHand.exe`.

## Files

| Path | Purpose |
| --- | --- |
| `src/dsp/` | The filter, FFT, measurements and practice tremor, ported from the web app |
| `src/core/steady_pointer.*` | Where the pointer should be: click hold, drags, screen edges. No Windows code |
| `src/core/dwell.h` | When a resting pointer should auto-click. No Windows code |
| `src/win/dwell_ring.*` | The ring that fills before an auto-click |
| `src/win/pointer_service.*` | Mouse hook and 120 Hz clock, on their own thread |
| `src/win/main.cpp` | Window, tray icon, shortcuts, saved settings (`HKCU\Software\SteadyHand`) |
| `src/win/trace_view.*`, `theme.h` | Live trace; colours from the web app |
| `src/win/app.rc`, `app.manifest`, `steadyhand.ico` | Icon, version and Windows settings |
| `tests/` | Tests, plus `make_reference.ts`, which records the web app's output for comparison |
