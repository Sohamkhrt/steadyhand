import type { Page } from '@playwright/test';
import { clicks, expect, logOf, set, shakyHand, test } from './harness';

/** Travels to a point with a steady hand and stays there. */
async function rest(page: Page, x: number, y: number, ms: number): Promise<void> {
  await page.mouse.move(x - 80, y - 40);
  await page.mouse.move(x, y, { steps: 12 });
  await page.waitForTimeout(ms);
}

test('off by default', async ({ site }) => {
  await rest(site, 345, 220, 3500);
  expect(await clicks(site)).toEqual([]);
});

test('clicks once after 2 seconds, and not again until the pointer travels', async ({ site, worker }) => {
  await set(worker, { autoClick: 2 });
  await rest(site, 345, 220, 1600);
  expect(await clicks(site)).toEqual([]);
  await site.waitForTimeout(900);
  expect(await clicks(site)).toEqual(['left']);
  await site.waitForTimeout(2600);
  await site.mouse.move(355, 225, { steps: 3 }); // a nudge is not a journey
  await site.waitForTimeout(2600);
  expect(await clicks(site)).toEqual(['left']);
  await rest(site, 441, 220, 2600);
  expect(await clicks(site)).toEqual(['left', 'right']);
  const press = (await logOf(site)).filter((e) => e.id === 'left' && /down|up|click/.test(e.type));
  expect(press.map((e) => e.type)).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
});

test('a shaking hand clicks a tiny button without pressing', async ({ site, worker }) => {
  await set(worker, { autoClick: 2 });
  const hand = shakyHand(site, 600, 300);
  await hand.to(712, 212, 2500);
  await hand.to(712, 212, 5500);
  expect(await clicks(site)).toEqual(['tiny']);
});

test('moving away, scrolling, pressing or turning it on does not click', async ({ site, worker }) => {
  await rest(site, 345, 220, 300);
  await set(worker, { autoClick: 1 });
  await site.waitForTimeout(1500);
  expect(await clicks(site), 'switched on while resting').toEqual([]);

  await rest(site, 345, 220, 600);
  await site.mouse.move(345, 290, { steps: 4 });
  await site.mouse.move(180, 290, { steps: 4 });
  await site.mouse.wheel(0, 10);
  await site.waitForTimeout(1500);
  expect(await clicks(site), 'moved away, then scrolled').toEqual([]);

  await site.evaluate(() => scrollTo(0, 0));
  await rest(site, 345, 220, 500);
  await site.mouse.down();
  await site.mouse.up();
  await site.waitForTimeout(1500);
  expect(await clicks(site), 'one real press only').toEqual(['left']);
});

test('a different button appearing under a resting pointer restarts the time', async ({ site, worker }) => {
  await set(worker, { autoClick: 2 });
  await rest(site, 345, 220, 1500);
  await site.evaluate(() => {
    document.getElementById('left')!.style.top = '600px';
    document.getElementById('right')!.style.left = '300px';
  });
  await site.waitForTimeout(1200);
  expect(await clicks(site)).toEqual([]);
  await site.waitForTimeout(1200);
  expect(await clicks(site)).toEqual(['right']);
});

test('a page that opens under a resting pointer is not clicked', async ({ site, worker }) => {
  await set(worker, { autoClick: 1 });
  await rest(site, 345, 320, 300);
  await expect(site).toHaveURL(/\/next$/);
  for (let i = 0; i < 25; i++) {
    await site.mouse.move(345 + (i % 2) * 3, 320);
    await site.waitForTimeout(80);
  }
  expect(await clicks(site)).toEqual([]);
});

test('fields, checkboxes, sliders and disabled buttons', async ({ site, worker }) => {
  await set(worker, { autoClick: 1 });
  await rest(site, 537, 220, 1500);
  expect(await clicks(site), 'disabled').toEqual([]);
  await rest(site, 470, 320, 1500);
  expect(await site.locator('#check').isChecked()).toBe(true);
  await rest(site, 668, 390, 1500);
  expect(Math.abs(Number(await site.locator('#range').inputValue()) - 50)).toBeLessThan(5);
  await rest(site, 370, 400, 1500);
  await site.keyboard.type('!');
  expect(await site.locator('#text').inputValue()).toMatch(/^.{4,14}!/);
});

test('a link that opens a new tab', async ({ context, site, worker }) => {
  await set(worker, { autoClick: 1 });
  await site.waitForTimeout(5200); // no real press in the last 5 s
  const opened = context.waitForEvent('page');
  await rest(site, 65, 220, 1500);
  expect((await opened).url()).toMatch(/\/tab$/);
  await site.waitForTimeout(300);
  expect(context.pages().filter((p) => p.url().endsWith('/tab'))).toHaveLength(1);
});

test('inside an iframe', async ({ site, worker }) => {
  await set(worker, { autoClick: 1 });
  await rest(site, 135, 532, 1600);
  const log = await site.frame({ url: /\/frame$/ })!.evaluate(() => (window as unknown as { log: string[] }).log);
  expect(log).toEqual(['inner']);
});

test('auto-click can turn itself on in the popup, and off again without a press', async ({ context, worker }) => {
  await set(worker, { enabled: true });
  const popup = await context.newPage();
  const errors: string[] = [];
  popup.on('pageerror', (e) => errors.push(e.message));
  await popup.setViewportSize({ width: 340, height: 680 });
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  const saved = () => worker.evaluate(() => chrome.storage.local.get('autoClick'));
  await popup.getByText('1 s', { exact: true }).click();
  await expect.poll(saved).toEqual({ autoClick: 1 });
  const off = (await popup.getByText('Off', { exact: true }).first().boundingBox())!;
  await rest(popup, off.x + off.width / 2, off.y + off.height / 2, 1600);
  await expect.poll(saved).toEqual({ autoClick: 0 });
  expect(await popup.evaluate(() => document.body.scrollHeight), 'fits without scrolling').toBeLessThanOrEqual(600);
  expect(errors).toEqual([]);
});
