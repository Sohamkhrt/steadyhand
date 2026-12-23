<div align="center">

<img src="docs/images/logo.svg" width="150" alt="">

# SteadyHand

**A steady pointer for a hand that shakes.**

SteadyHand takes hand tremor out of the mouse pointer in real time, and measures the tremor it removes.<br>
Built for people with Parkinson's disease and essential tremor.

[![Website](https://img.shields.io/badge/website-live-45e0c4?style=flat-square&labelColor=1c2329)](https://sohamkhrt.github.io/steadyhand/)
[![Latest release](https://img.shields.io/github/v/release/Sohamkhrt/steadyhand?style=flat-square&label=release&color=45e0c4&labelColor=1c2329)](https://github.com/Sohamkhrt/steadyhand/releases/latest)
[![Site deploy](https://img.shields.io/github/actions/workflow/status/Sohamkhrt/steadyhand/deploy-site.yml?style=flat-square&label=site%20deploy&labelColor=1c2329)](https://github.com/Sohamkhrt/steadyhand/actions/workflows/deploy-site.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-web%20%2B%20extension-3178c6?style=flat-square&labelColor=1c2329)
![C++20](https://img.shields.io/badge/C%2B%2B20-Windows%20%2B%20Mac%20%2B%20Linux-ff9d42?style=flat-square&labelColor=1c2329)

[**Try the web app**](https://sohamkhrt.github.io/steadyhand/app/) &nbsp;·&nbsp;
[**Website**](https://sohamkhrt.github.io/steadyhand/)

Download for [**Windows**](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-windows.zip) &nbsp;·&nbsp;
[**Mac**](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-mac.dmg) &nbsp;·&nbsp;
[**Linux**](#get-started) &nbsp;·&nbsp;
[**Chrome and Edge**](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-extension.zip)

<img src="docs/images/demo.gif" width="960" alt="Two panels driven by the same hand. On the left the orange raw cursor shakes around small buttons and scribbles over a line. On the right the green steadied cursor moves smoothly and traces the line cleanly.">

<sub>Recorded in the web app with a scripted hand and a simulated 5 Hz tremor. Both cursors get the same input.</sub>

</div>

## Why

A tremor can shake the pointer right off a small button, so clicking, dragging and choosing from menus become a matter of luck. SteadyHand separates the movement you meant from the shake, so the pointer goes where you were aiming. The shake is not thrown away: SteadyHand reports its frequency and size.

Everything runs on your own device. There is no server and no account, and no pointer data leaves your computer.

## Ways to use it

| | Works on | Best for |
| --- | --- | --- |
| **[Web app](steadyhand)** | Any modern browser | Seeing the effect, and measuring a tremor |
| **[Browser extension](steadyhand-extension)** | Web pages in Chrome, Edge, Brave and other Chromium browsers | Steadier browsing |
| **[Windows app](steadyhand-windows)** | The whole PC, on 64-bit Windows 10 and 11 | Everyday use in every program |
| **[Mac and Linux app](steadyhand-desktop)** | The whole computer, on macOS 12 or later and most Linux desktops | Everyday use in every program |

<table>
<tr>
<td width="68%" valign="top">
<img src="steadyhand-extension/store/screenshot-2-popup.png" alt="The extension on a pharmacy refill form. The steadied green pointer and an outline sit on the Send request button, and the popup reads 4.9 Hz tremor, 97% removed.">
<p><b>Browser extension.</b> Outlines the control you are aiming at, and sends the click there even when the real pointer has shaken off it. It has auto-click too.</p>
</td>
<td width="32%" valign="top">
<img src="steadyhand-windows/screenshot.png" alt="The Windows app window, with a live trace, a steadiness slider, auto-click times and practice tremors.">
<p><b>Windows app.</b> Optional auto-click: rest the pointer and it clicks for you. The Mac and Linux app works the same way.</p>
</td>
</tr>
</table>

## Measure a tremor

Trace a spiral, a test clinicians also use to look at tremor. SteadyHand scores the raw and steadied paths against the ideal one and finds the tremor's frequency. The report can be printed, or exported as CSV or JSON.

<img src="docs/images/spiral-test.png" alt="The spiral test. The raw orange trace wobbles around the spiral, and the steadied green trace follows it. A chart shows a peak at 5.2 Hz, with 98% of the tremor suppressed.">

<details>
<summary><b>See the printable report</b></summary>
<br>
<img src="docs/images/report.png" width="760" alt="The spiral tremor report, with the dominant frequency, tremor size, suppression, spiral picture, spectrum and a table of scores.">
</details>

## How it works

```mermaid
flowchart TB
    A([Pointer input, resampled to 120 Hz]) --> B[Adaptive Kalman filter, notch, low-pass]
    B --> C([Steadied pointer])
    B -- what was removed --> D[FFT]
    D --> E([Tremor frequency and size])
    D -. retunes .-> B
```

1. **Two motions, modelled separately.** The Kalman filter tracks the intended movement and the tremor as separate states, so it can remove a 5 Hz shake with less delay than a low-pass filter alone.
2. **It tunes itself.** An FFT of the removed signal finds the tremor's frequency, then retunes the Kalman filter and the notch as it changes.
3. **It backs off.** With no tremor present, the notch and low-pass fade out and the pointer is nearly direct.

The web app and extension share the same TypeScript filter. The Windows, Mac and Linux apps share a C++ port that matches it to within 0.000001 in tests. The full design is in the [web app README](steadyhand/README.md#how-it-works).

## Results

Simulated tremor at the default Steadiness, compared with the true, tremor-free hand path. Reproduce them with `npm test` in `steadyhand`.

| Tremor | Hand path | Measured | Suppressed | Lag |
| --- | --- | ---: | ---: | ---: |
| Parkinsonian, 5 Hz, 32 px | Spiral | 4.99 Hz | **98%** | 75 ms |
| | Quick reaches | 4.99 Hz | **98%** | 83 ms |
| Essential, 8 Hz, 22 px | Spiral | 7.98 Hz | **99%** | 58 ms |
| | Quick reaches | 7.98 Hz | **99%** | 58 ms |
| Severe action, 6.5 Hz, 48 px | Spiral | 6.49 Hz | **99%** | 67 ms |
| | Quick reaches | 6.49 Hz | **99%** | 75 ms |

The desktop apps were also tested with a scripted shaking hand clicking eight small targets in another program:

| System | Hit without | Hit with |
| --- | ---: | ---: |
| Windows app, under Wine | 3 of 8 | **8 of 8** |
| macOS 15 and 26, Apple silicon | 3 of 8 | **8 of 8** |
| macOS 15, Intel | 3 of 8 | **7 of 8** |
| Ubuntu 24.04, X11 and Wayland (Sway) | 3 of 8 | **8 of 8** |

> [!IMPORTANT]
> All results come from **simulated** tremor, which is more regular than a real hand. SteadyHand has not yet been tested with people who have a tremor, and no desktop app has been tested with a physical mouse. The Windows app has only run under Wine, not on a real Windows PC, and the Mac and Linux app only on GitHub's test machines. It is an assistive tool, not a medical device or a diagnosis.

## Get started

All downloads, with notes and checksums, are on the [releases page](https://github.com/Sohamkhrt/steadyhand/releases/latest).

**Web app.** [Open it](https://sohamkhrt.github.io/steadyhand/app/). There is nothing to install.

**Windows app**

1. Download and unzip [`steadyhand-windows.zip`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-windows.zip).
2. Open `SteadyHand.exe`. It is not code-signed, so Windows warns first: choose **More info**, then **Run anyway**.
3. Press **Turn on**. <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>S</kbd> switches it on or off, and <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Q</kbd> quits.

**Mac** (macOS 12 or later)

1. Open [`steadyhand-mac.dmg`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-mac.dmg) and drag **SteadyHand** into **Applications**.
2. Open it. The app is not signed with a paid Apple certificate, so macOS blocks it first: go to **System Settings > Privacy & Security** and choose **Open Anyway**.
3. Press **Allow access**, switch SteadyHand on under **Accessibility**, then press **Turn on**. <kbd>Control</kbd>+<kbd>Option</kbd>+<kbd>S</kbd> switches it on or off, and <kbd>Control</kbd>+<kbd>Option</kbd>+<kbd>Q</kbd> quits.

**Linux**

| | 64-bit PC | ARM |
| --- | --- | --- |
| Ubuntu 22.04, Debian 12, Linux Mint 21 or later | [`.deb`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-linux-x86_64.deb) | [`.deb`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-linux-arm64.deb) |
| Fedora, Arch, openSUSE and others | [`.AppImage`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-linux-x86_64.AppImage) | [`.AppImage`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-linux-arm64.AppImage) |

Install the `.deb` and open SteadyHand from your apps, or allow the `.AppImage` to run and open it. Press **Allow access** if it asks, then **Turn on**. Trackpads are not steadied on Linux. The [Mac and Linux README](steadyhand-desktop/README.md) covers shortcuts on Wayland and other limits.

**Browser extension**

1. Download and unzip [`steadyhand-extension.zip`](https://github.com/Sohamkhrt/steadyhand/releases/latest/download/steadyhand-extension.zip).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the unzipped folder.

No tremor? Each version has a practice tremor, so you can feel the difference with a steady hand.

## Build from source

You need [Node.js](https://nodejs.org) for the web app, extension and site, MinGW-w64 on Linux for the Windows app, and Qt 6 for the Mac and Linux app.

```bash
git clone https://github.com/Sohamkhrt/steadyhand.git
cd steadyhand/steadyhand
npm install
npm run dev
```

| Folder | Build | Test |
| --- | --- | --- |
| [`steadyhand`](steadyhand) | `npm run build` | `npm test` |
| [`steadyhand-extension`](steadyhand-extension) | `npm run build` | `npm test` |
| [`steadyhand-windows`](steadyhand-windows) | `./build.sh` | `tests/run.sh` |
| [`steadyhand-desktop`](steadyhand-desktop) | [See its README](steadyhand-desktop/README.md#build) | `tests/` |
| [`steadyhand-site`](steadyhand-site) | `npm run build` | |

Each folder's README covers its design, limits and files.
