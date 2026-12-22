# SteadyHand browser extension

Cancels hand tremor out of the mouse pointer on web pages. Chrome, Edge, Brave and other Chromium browsers, version 120 or later. It makes no network requests and has no runtime dependencies.

## Try it

1. `npm install && npm run build`, or unzip `steadyhand-extension.zip`
2. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `dist/` or the unzipped folder
3. The practice page opens. Turn SteadyHand on. Reload any page that was already open.

## How it works

A script cannot move the system pointer. So on each page the extension:

1. reads pointer events before the page does (window, capture phase, `document_start`)
2. runs them through the same 120 Hz Kalman, notch, low-pass and FFT code as the SteadyHand web app
3. hides the system pointer, draws a steadied one, and outlines the control under it
4. on a press, compares the control under the steadied pointer with the one under the real pointer
   - **Same control:** the browser's own events go through, so sites see an ordinary click
   - **Different:** the original events are stopped and equivalent ones are sent to the steadied position. Focus, caret placement, menus and sliders, which browsers skip for scripted events, are handled in `defaults.ts`
5. ignores a drift of up to 24 px between press and release, so shaking off a button does not lose the click

When you change page, the last 2 seconds of movement are replayed through the new page's filter, so it starts tuned.

## Auto-click

For people who find pressing a button hard. It is off until you choose 1, 1.5, 2 or 3 seconds in the popup. Then rest the steadied pointer on something: a ring fills around it and it clicks once.

- Moving away cancels it. So do a real press, scrolling, and switching to another window.
- It does not click again until the pointer has travelled 32 px, and never just because a page opened under it.
- If the page puts a different control under a resting pointer, the time starts again.
- Browsers allow some things only after a real press, so it cannot open drop-down menus, file choosers or full screen. It gives a drop-down focus, and the arrow keys then change it. Links that open a new tab work.
- It does left clicks only: no right-clicks, double-clicks or drags.

The timing rules are in `src/content/dwell.ts` and match the Windows app.

## Limits

- Web pages only. No desktop, other apps, browser menus, `chrome://` pages, the Chrome Web Store or the built-in PDF viewer.
- CSS `:hover` styles follow the real pointer. Script-driven hover follows the steadied one.
- Redirected clicks are marked as scripted (`isTrusted` is false). A site that checks this can ignore them. The per-site switch turns SteadyHand off there.
- Scrollbars, right-click, middle-click, built-in media controls and drag-and-drop use the real pointer. Text selection starts and ends at the real pointer.
- Mouse and trackpad only. Touch and pen input pass through unchanged.
- Tested with a simulated tremor, not yet with people who have one.

## Commands

| Command | Does |
| --- | --- |
| `npm run build` | Type-checks and builds `dist/`. Colours, corners and type sizes come from `src/tokens.css` |
| `npm test` | Builds, then runs the real extension in Chromium (33 tests). Set `CHROMIUM` to a browser path, or run `npx playwright install chromium` first |
| `npm run assets` | Retakes the store screenshots |
| `npm run sync-core -- ../steadyhand` | Copies the filter code and style tokens from the web app |

## Files

| Path | Purpose |
| --- | --- |
| `src/content/steadier.ts` | Tracking, hover, press and release logic |
| `src/content/targets.ts` | Finds the control at a point |
| `src/content/dispatch.ts` | Sends events at the steadied position |
| `src/content/defaults.ts` | Focus, caret, menu and slider behaviour |
| `src/content/dwell.ts` | Auto-click timing |
| `src/content/overlay.ts` | Draws the pointer, outline and auto-click ring |
| `src/content/controller.ts`, `index.ts` | Follows settings; page entry point |
| `src/background.ts` | Shortcut, badge, first-run page |
| `src/popup/`, `src/welcome/` | Toolbar popup; practice page |
| `src/shared/` | Settings, live reading text, trace drawing |
| `src/core/dsp/`, `src/tokens.css` | Copied unchanged from the web app |
| `src/core/engine/steadyEngine.ts` | The web app's engine without its warm-up on simulated tremor, so readings only ever come from the user's hand (or practice mode) |
| `static/` | Manifest, HTML, CSS, icons |
| `store/` | Listing text, privacy policy, images |
| `tests/` | Browser tests |
