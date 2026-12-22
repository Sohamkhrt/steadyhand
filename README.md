# SteadyHand

A cursor that cancels hand tremor in real time, and measures the tremor it removes. For people with Parkinson's disease and essential tremor. Everything runs on the user's own device: no server, no account, no API keys.

**[Website and downloads](https://sohamkhrt.github.io/steadyhand/)** · **[Open the web app](https://sohamkhrt.github.io/steadyhand/app/)**

![The SteadyHand Windows app](steadyhand-windows/screenshot.png)

## What is here

| Folder | What it is |
| --- | --- |
| [`steadyhand`](steadyhand) | Web app: raw and steadied cursors side by side, a spiral test, live tremor measurement and a printable report |
| [`steadyhand-extension`](steadyhand-extension) | Browser extension: steadies the pointer on web pages in Chrome, Edge and other Chromium browsers |
| [`steadyhand-windows`](steadyhand-windows) | Windows app: steadies the pointer across the whole PC, with optional auto-click |
| [`steadyhand-site`](steadyhand-site) | Landing page, with the downloads and install guide |

Each folder has its own README with the design, limits and tests.

## Try it

**Web app** (needs [Node.js](https://nodejs.org)):

```
cd steadyhand
npm install
npm run dev
```

**Windows app:** download [`steadyhand-windows.zip`](steadyhand-site/public/downloads/steadyhand-windows.zip), unzip it and open `SteadyHand.exe`. It is not code-signed, so Windows shows a warning first.

**Extension:** download [`steadyhand-extension.zip`](steadyhand-site/public/downloads/steadyhand-extension.zip), unzip it, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the unzipped folder.

## How it works

Pointer movement is resampled to 120 Hz and passed through an adaptive Kalman filter that models the intended movement and the tremor as separate states, then a notch and a low-pass filter. What the filter removes is the tremor. An FFT of that signal finds its frequency and size, and retunes the filter as the tremor changes. All versions use the same filter.

## Limits

- Tested with simulated tremor, which is more regular than a real hand. Not yet tested with people who have a tremor.
- The Windows app has been tested under Wine, not yet on a real Windows PC.
- SteadyHand is an assistive tool, not a medical device or a diagnosis.
