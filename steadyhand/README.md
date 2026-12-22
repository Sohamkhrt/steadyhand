# SteadyHand

A cursor that cancels hand tremor in real time, and measures the tremor it removes. For people with Parkinson's disease and essential tremor. It runs entirely in the browser: no server, no account, no API keys, no data leaves the device.

## Run it

```
npm install
npm run dev           # development server
npm test              # DSP and task tests
npm run build         # static site in dist/
npm run build:single  # one self-contained file: dist-single/index.html
```

## How it works

```
pointer events (+ simulated tremor)
   -> resample to a uniform 120 Hz
   -> adaptive Kalman filter -> notch -> low-pass  = steadied cursor
   -> raw minus steadied                           = isolated tremor
        -> Hann window -> 1024-point FFT -> peak frequency, RMS size
             -> retunes the Kalman oscillator and the notch
```

- **Input.** `pointerrawupdate` where available, plus coalesced `pointermove`, with event timestamps on the `performance.now()` clock. Positions are interpolated onto a 120 Hz grid.
- **Kalman filter.** Each axis models intended motion (position, velocity) and tremor (an oscillator at the tracked frequency) as separate states. This is why it can remove a 5 Hz shake with far less delay than a low-pass filter alone. Process noise Q rises automatically when the hand moves faster than the model expects. The Steadiness slider sets Q, R and the low-pass cutoff; "Set Q and R" swaps it for the two Kalman settings.
- **Biquads.** A notch at the tracked frequency, then a low-pass. Both fade out when no tremor is present, so a steady hand gets a nearly direct cursor.
- **Spectrum.** x and y go through one complex FFT over the last 256 samples (2.13 s), zero-padded to 1024. Taking the FFT of the distance `sqrt(x² + y²)` would double the frequency of a straight-line tremor, so that is not used.

## Auto-click

Off when the page opens. When it is on, resting the steadied cursor for 2 seconds clicks once, for people who find pressing a button hard. It follows the same rules as the Windows app:

- A ring fills around the steadied cursor during the wait.
- Moving more than 14 px starts the wait again. A real press, scrolling or leaving the panel cancels it.
- After a click, nothing happens until the cursor has moved 32 px, so one rest never clicks twice.
- It clicks wherever the cursor rests, not only on buttons, so an auto-click can miss.
- In the click test, an auto-click is judged at both cursors at the same instant, exactly like a real press. The steadied cursor decides when to click, because a shaking raw cursor does not stay still for 2 seconds.
- In the spiral test it starts a trace but never stops one, so a pause does not end the test. The straight line needs a press and drag.

## What the numbers mean

| Reading | Definition |
| --- | --- |
| Peak tremor frequency | Strongest peak in the removed signal. Shown only if it is at least 1 px RMS and narrow enough to be rhythmic |
| Tremor size | RMS of the removed signal between 4 and 12 Hz, px |
| Tremor suppressed | `1 - steadied / raw`, comparing RMS between 4 and 12 Hz |
| Path length, vs. ideal | Tortuosity: traced length divided by the guide's length. 1.00 is ideal |
| Clicks on target | Each press is judged at both cursors, then the target moves on for both |
| Time to settle | From a button lighting up to the cursor staying on it for 0.3 s |

## Measured performance

From `npm test`, using known hand paths plus the simulator's tremor at the default Steadiness of 40. Lag and error compare the steadied cursor with the true, tremor-free hand path.

| Tremor | Hand path | Measured peak | Suppressed | Lag | Error after lag |
| --- | --- | --- | --- | --- | --- |
| Off | spiral | none | n/a | 17 ms | 0.2 px |
| Off | quick reaches | none | n/a | 17 ms | 0.6 px |
| Parkinsonian, 5 Hz, 32 px | spiral | 4.99 Hz | 98% | 75 ms | 1.0 px |
| Parkinsonian, 5 Hz, 32 px | quick reaches | 4.99 Hz | 98% | 83 ms | 5.0 px |
| Essential, 8 Hz, 22 px | spiral | 7.98 Hz | 99% | 58 ms | 0.4 px |
| Essential, 8 Hz, 22 px | quick reaches | 7.98 Hz | 99% | 58 ms | 2.6 px |
| Severe action, 6.5 Hz, 48 px | spiral | 6.49 Hz | 99% | 67 ms | 1.1 px |
| Severe action, 6.5 Hz, 48 px | quick reaches | 6.49 Hz | 99% | 75 ms | 5.9 px |

## Limits

- The simulator is more regular than a real hand. Expect lower suppression on real tremor.
- There is a delay, shown above. It grows with the Steadiness setting.
- On a touchscreen the finger's landing point already includes the tremor, and nothing earlier exists to filter it with.
- Distances are in CSS pixels, so compare results only from the same screen and pointer settings.
- This is an assistive measurement tool, not a medical device or a diagnosis.

## Files

**Signal processing, `src/dsp/`** (no browser or React code)

| File | Purpose |
| --- | --- |
| `fft.ts` | Radix-2 Cooley-Tukey FFT, Hann window, detrending, planar spectrum |
| `kalman.ts` | Adaptive Kalman filter with a tremor oscillator in its state |
| `biquad.ts` | Low-pass and notch sections |
| `metrics.ts` | Peak frequency, RMS, suppression, tortuosity, band classification |
| `pipeline.ts` | Joins the filters, ring buffers and FFT feedback; Steadiness mapping |
| `ringBuffer.ts` | Fixed-size sample history |
| `tremorSimulator.ts` | Seeded synthetic tremor and its presets |
| `spiral.ts` | Archimedes spiral geometry and trace progress |
| `recording.ts` | Scores a finished spiral; CSV and JSON export |

**Input and tasks, `src/engine/`**

| File | Purpose |
| --- | --- |
| `steadyEngine.ts` | 120 Hz clock, pointer resampling, shared sample stream |
| `useStagePointer.ts` | Pointer events to engine |
| `useEngineVersion.ts` | React subscription to engine updates |
| `dwellClicker.ts` | When a resting cursor should auto-click |
| `targetTask.ts` | Click accuracy and settle time |
| `traceTask.ts` | Line trace scoring |
| `spiralTask.ts` | Spiral recording lifecycle |
| `download.ts` | Saves a text file |

**Interface, `src/components/`**

| File | Purpose |
| --- | --- |
| `App.tsx`, `Header.tsx` | Shell and mode switch |
| `ControlBar.tsx`, `Slider.tsx` | Simulator and filter controls |
| `CompareView.tsx`, `ComparePanel.tsx` | Side-by-side mode |
| `SpiralView.tsx` | Spiral test mode |
| `ReportDialog.tsx` | Printable report and exports |
| `SpectrumChart.tsx`, `SignalStrip.tsx` | Live charts |
| `TremorReadout.tsx` | Live measurements |
| `Canvas.tsx`, `drawing.ts`, `theme.ts`, `format.ts` | Shared drawing, colours, number formats |

**The rest**

| File | Purpose |
| --- | --- |
| `src/main.tsx`, `index.html` | Entry points |
| `src/styles/tokens.css` | Colours, type steps and corner sizes, shared by CSS and canvas |
| `src/styles/app.css`, `src/styles/report.css` | Screen styles; report and print styles |
| `tests/*.test.ts`, `tests/helpers.ts` | 49 tests: FFT, biquad, full pipeline, tasks, auto-click and export |
| `vite.config.ts`, `tsconfig.json`, `package.json`, `package-lock.json`, `.gitignore` | Tooling |
