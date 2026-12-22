# Store listing: copy and paste

Works for the Chrome Web Store and Microsoft Edge Add-ons.

**Name:** SteadyHand: steady pointer for hand tremor

**Short description (from the manifest):** Filters hand tremor out of your mouse or trackpad pointer on web pages, so you click what you mean to click.

**Category:** Accessibility  **Language:** English

## Description

SteadyHand is for people whose hands shake, including people with essential tremor or Parkinson's disease.

It separates the movement you intend from the shake, in real time, and draws a steadied pointer on the page. The button or link you are about to press gets a clear outline. When you click, the click goes to the steadied pointer, even if your hand is off the button at that moment.

What you can do
- Click small buttons, links, checkboxes and menus with a shaking hand
- Drag sliders and draw with a steadied path
- Click without pressing: rest the pointer for 1 to 3 seconds and it clicks for you (off by default)
- Set how strong the steadying is
- See the frequency and size of the tremor being removed, measured live
- Turn it off for one site, or everywhere with Alt+Shift+S
- Add a practice tremor, to show someone else what the filter does

What it cannot do
- It works on web pages only, not on the desktop, in other apps, or on browser menus and settings pages
- Built-in video controls, scrollbars and right-click use your real pointer
- Steadying adds a short delay, which grows with the steadiness setting
- Auto-click cannot open drop-down menus or file choosers, because browsers allow that only after a real press
- It is made for a mouse or trackpad, not a touchscreen

Private by design
Everything runs on your computer. There is no account and no server, and nothing is sent anywhere.

SteadyHand is an assistive tool. Its readings are not a medical diagnosis.

## Privacy tab

**Single purpose:** Steadies the mouse pointer on web pages for people with hand tremor.

**Permission: storage.** Saves the on/off setting, the steadiness level, the auto-click time and the sites the user turned it off for. Keeps about two seconds of recent pointer movement in memory so the filter is already tuned when the next page opens.

**Host access (http and https pages):** The steadied pointer replaces the system pointer, so it has to run on every page where the user points and clicks. The content script reads pointer events, draws the pointer, and redirects a click when the steadied position differs from the shaking one. It does not record page content, text or addresses, and makes no network requests.

**Remote code:** No. All code is in the package and is not minified.

**Data usage:** Google asks what the extension handles even when it stays on the device. Tick "User activity" (pointer movement and clicks) and "Health information" (the live tremor reading). Then tick all three certifications: not sold, not used for unrelated purposes, not used for creditworthiness.

**Privacy policy URL:** the public address where you host `privacy.html`.

## Notes for the reviewer (Chrome: Test instructions. Edge: Notes for certification)

No account is needed. After installing, a practice page opens. Press "Turn on SteadyHand". Choose "Parkinsonian, 5 Hz" under Practice tremor: an orange dot shows the simulated shaking hand and the teal pointer shows the steadied one. Press the sample buttons. To test auto-click, choose 2 s, then rest the pointer on a button without pressing. Then open any website, or reload one that was already open, and use it as normal. The toolbar popup has the on/off switch, steadiness and a per-site switch.

The extension stops the page's original pointer events and sends equivalent ones at the steadied position. This is its core function and happens only while the user has it turned on. It starts turned off.

## Images

| File | Use |
| --- | --- |
| `screenshot-1-page.png`, `screenshot-2-popup.png`, `screenshot-3-practice.png`, `screenshot-4-auto-click.png` | Screenshots, 1280 x 800 |
| `tile-440x280.png` | Small promotional tile |
| `edge-logo-300.png` | Edge store logo |
