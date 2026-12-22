// Takes the store screenshots from the real extension. Run: npm run assets
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const store = join(root, 'store');
const context = await chromium.launchPersistentContext('', {
  headless: false,
  executablePath: process.env.CHROMIUM,
  viewport: { width: 1280, height: 800 },
  args: ['--headless=new', `--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const id = new URL(worker.url()).host;
await worker.evaluate(() =>
  Promise.all([chrome.storage.local.set({ enabled: true }), chrome.storage.session.set({ practiceTremor: 'parkinsonian' })]),
);

/** Curves gently to a point, then rests, so the trail and the readings are real. */
async function move(page, from, to, ms = 3200) {
  const start = performance.now();
  for (let u = 0; u < 1; ) {
    u = Math.min(1, (performance.now() - start) / ms);
    await page.mouse.move(from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u + 50 * Math.sin(Math.PI * u));
    await page.waitForTimeout(8);
  }
}

const demo = await context.newPage();
await demo.route('https://refill.example/', (r) => r.fulfill({ contentType: 'text/html', body: readFileSync(join(root, 'scripts/demo-page.html'), 'utf8') }));
await demo.goto('https://refill.example/');
await move(demo, [700, 300], [155, 502]);
await demo.waitForTimeout(900);
await demo.screenshot({ path: join(store, 'screenshot-1-page.png') });

const popup = await context.newPage();
await popup.setViewportSize({ width: 340, height: 600 });
await popup.goto(`chrome-extension://${id}/popup.html`);
await move(popup, [30, 120], [290, 110], 2600);
await popup.evaluate(() => {
  document.getElementById('site-note').hidden = true;
  document.getElementById('site-row').hidden = false;
});
const height = await popup.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
await popup.setViewportSize({ width: 340, height });
await move(popup, [290, 80], [70, 75], 3000);
await popup.evaluate(() => {
  // Opened as a tab, the popup sees itself as the current page. Show the row as it looks on a site.
  document.getElementById('site-label').textContent = 'On refill.example';
  document.getElementById('site-note').hidden = true;
  Object.assign(document.getElementById('site'), { checked: true, disabled: false });
});
await popup.waitForTimeout(200); // the switch finishes sliding
const popupShot = (await popup.screenshot()).toString('base64');
await popup.screenshot({ path: '/tmp/popup.png' });
const pageShot = readFileSync(join(store, 'screenshot-1-page.png')).toString('base64');
const compose = await context.newPage();
await compose.setContent(`<body style="margin:0;position:relative;width:1280px;height:800px;overflow:hidden">
  <img src="data:image/png;base64,${pageShot}" style="display:block">
  <img src="data:image/png;base64,${popupShot}" style="position:absolute;right:20px;top:14px;border-radius:12px;box-shadow:0 6px 28px #0007">`);
await compose.waitForTimeout(200);
await compose.screenshot({ path: join(store, 'screenshot-2-popup.png') });

const welcome = await context.newPage();
await welcome.goto(`chrome-extension://${id}/welcome.html`);
await welcome.screenshot({ path: '/tmp/welcome.png', fullPage: true });
const box = await welcome.locator('[data-press="Confirm"]').boundingBox();
await move(welcome, [980, box.y - 30], [box.x + 40, box.y + 20], 3000);
await welcome.screenshot({ path: join(store, 'screenshot-3-practice.png') });

// Auto-click, caught with the ring part full
await worker.evaluate(() => chrome.storage.local.set({ autoClick: 2 }));
await demo.bringToFront();
await move(demo, [700, 300], [155, 502], 2600);
await demo.waitForTimeout(1300);
await demo.screenshot({ path: join(store, 'screenshot-4-auto-click.png') });

// 440 x 280 store tile
const icon = readFileSync(join(root, 'static/icons/128.png')).toString('base64');
await compose.setViewportSize({ width: 440, height: 280 });
await compose.goto('about:blank');
const font = readFileSync(join(dist, 'fonts/text.woff2')).toString('base64');
await compose.setContent(`<style>@font-face{font-family:T;src:url(data:font/woff2;base64,${font})}</style>
  <body style="margin:0;background:#1c2329;color:#eef2f4;font:700 44px/1 T;height:280px;display:flex;align-items:center;justify-content:center;gap:4px">
  <img src="data:image/png;base64,${icon}">SteadyHand`);
await compose.waitForTimeout(300);
await compose.screenshot({ path: join(store, 'tile-440x280.png') });
await context.close();
