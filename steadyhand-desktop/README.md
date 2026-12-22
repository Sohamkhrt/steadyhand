# SteadyHand for Mac and Linux

Takes hand tremor out of the mouse pointer in every program. It is the same app as [SteadyHand for Windows](../steadyhand-windows): the same filter, the same window, the same auto-click. It makes no network connections.

## Install on a Mac

For macOS 12 or later, on Apple silicon and Intel.

1. Open `steadyhand-mac.dmg` and drag **SteadyHand** into **Applications**.
2. Open SteadyHand. macOS says it cannot check the app, because it is not signed with a paid Apple certificate. Close that message, open **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**.
3. In SteadyHand, press **Allow access**, then switch SteadyHand on in **System Settings > Privacy & Security > Accessibility**. macOS needs this for any app that moves the pointer.
4. Press **Turn on**.

After you install a newer version, remove SteadyHand from the Accessibility list and allow it again. **Turn SteadyHand off before you take its permission away:** some versions of macOS can stop responding to the mouse when an app loses this permission while it is working. SteadyHand checks every second and lets go of the mouse if that happens.

## Install on Linux

There are two files. Both are for 64-bit PCs (`x86_64`) and also come for ARM (`arm64`).

- **Ubuntu 22.04, Debian 12, Linux Mint 21 or later:** open `steadyhand-linux-x86_64.deb`, or run `sudo apt install ./steadyhand-linux-x86_64.deb`. Then open SteadyHand from your apps and press **Turn on**.
- **Fedora, Arch, openSUSE and others:** download `steadyhand-linux-x86_64.AppImage`, allow it to run (file **Properties > Permissions**, or `chmod +x`), and open it. Press **Allow access** once and enter your password, then **Turn on**.

The permission lets the person sitting at the computer read its mice and create a virtual one. It does not cover keyboards. To take it back, delete `/etc/udev/rules.d/70-steadyhand.rules` and `/etc/modules-load.d/steadyhand.conf`.

## Use it

| Mac | Linux (X11) | |
| --- | --- | --- |
| **Control+Option+S** | **Ctrl+Alt+S** | Steadying on or off |
| **Control+Option+C** | **Ctrl+Alt+C** | Auto-click on or off |
| **Control+Option+Q** | **Ctrl+Alt+Q** | Quit and get the normal pointer back at once |

On **Wayland**, which most new Linux desktops use, programs may not watch the keyboard. In your desktop's keyboard settings, make your own shortcuts for `steadyhand --toggle`, `steadyhand --auto-click` and `steadyhand --quit`. With the AppImage, use its full path in place of `steadyhand`.

Auto-click is off until you choose 1, 1.5, 2 or 3 seconds. The shortcut starts at 2 seconds. Then rest the pointer on something: a ring fills around it and it left-clicks once. Moving away cancels. Wayland does not tell programs where the pointer is, so there it clicks without showing the ring.

To try SteadyHand with a steady hand, pick a practice tremor and switch it off and on.

## How it works

- **Both:** movement goes through the web app's filter 120 times a second. The pointer holds still while you press a button, until your hand clearly drags.
- **Mac:** an event tap sees each mouse movement first and moves it onto the steadied path. Trackpads are steadied too.
- **Linux:** SteadyHand takes the mouse from the desktop and plays the steadied movement through a virtual mouse. This is below the desktop, so it works the same in X11 and Wayland.

If SteadyHand ever crashes, the system goes back to the normal pointer by itself.

## Limits

- **Mac:** the shortcuts do not work while a menu is open, because macOS holds them back. Close the menu first.
- **Linux:** mice, trackballs and pointing sticks only. Trackpads pass through unchanged.
- **Linux:** tremor size is counted in mouse steps, because the desktop applies its pointer speed later. It equals screen pixels only when acceleration is off. Games are steadied too, so turn it off for those.
- **Linux:** if your mouse is set to left-handed, auto-click presses the wrong button.
- Touch and pen pass through unchanged. On a Mac, so do games that hide the pointer.
- It is an assistive tool, not a medical device. It has been tested with simulated tremor, not yet with people who have one.

## What has been tested

GitHub's Mac and Linux machines install the finished downloads and play a shaking hand (4.8 Hz) into the system's own mouse input. The hand then clicks eight targets, 28 pixels wide, in another program.

| | Targets hit without | Targets hit with | Tremor removed |
| --- | --- | --- | --- |
| macOS 15 and 26, Apple silicon | 3 of 8 | 8 of 8 | 97–98% |
| macOS 15, Intel | 3 of 8 | 7 of 8 | 60–71% |
| Ubuntu 24.04, X11 | 3 of 8 | 8 of 8 | 97–98% |
| Ubuntu 24.04, Wayland (Sway) | 3 of 8 | 8 of 8 | 87–89% |

These come from the last two runs and differ a little each time. The Intel test machine is slow and often stalls. Stalled Mac runs are repeated, up to three times.

The same tests check that auto-click clicks once and only once, that the shortcuts work (Mac and X11), that switching off gives back the untouched mouse, and that the mouse still works after the app is killed.

Not tested yet: a physical mouse or trackpad on either system, a person with tremor, GNOME and KDE desktops, the password prompt on Linux, the first-start messages on a Mac, macOS 12 to 14, and running the ARM build for Linux.

## Build

- **Mac:** install Qt 6, then `packaging/build_mac.sh <Qt folder> steadyhand-mac.dmg`.
- **Linux:** `apt install cmake g++ qt6-base-dev libx11-dev`, then `cmake -B build && cmake --build build`. `cpack` in `build/` makes the `.deb`, and `packaging/build_appimage.sh build SteadyHand.AppImage` the AppImage.

[`desktop.yml`](../.github/workflows/desktop.yml) does all of this on GitHub and keeps the files.

## Files

| Path | Purpose |
| --- | --- |
| `../steadyhand-windows/src/dsp`, `core` | The filter and cursor logic, shared with the Windows app |
| `src/session.*` | The 120 Hz clock, click hold and auto-click, the same on both systems |
| `src/mac/`, `src/linux/` | Reading and moving the mouse, permission, shortcuts |
| `src/window.*`, `trace_view.*`, `dwell_ring.*` | The window, live trace and auto-click ring |
| `packaging/` | Icons, permission rule, and scripts that make the downloads |
| `tests/` | `session_test` for the logic; `pointer_test` for the finished app |

SteadyHand for Mac and Linux uses [Qt](https://www.qt.io) under the LGPL v3. The Mac app and the AppImage contain its libraries, unchanged; you can replace them.
