import { clicks, expect, logOf, set, shakyHand, test } from './harness';

test('a shaking hand presses a tiny button it would otherwise miss', async ({ site, worker }) => {
  const hand = shakyHand(site, 600, 300);
  await hand.to(712, 212, 2500);
  await hand.to(712, 212, 700);
  for (let i = 0; i < 6; i++) {
    const at = await hand.pressAtWorst();
    expect(Math.abs(at.x - 712), 'the real pointer is off the button').toBeGreaterThan(12);
    await hand.to(712, 212, 600);
  }
  expect(await clicks(site)).toEqual(Array(6).fill('tiny'));

  // Same hand with SteadyHand off.
  await set(worker, { enabled: false });
  await site.evaluate(() => ((window as unknown as { log: unknown[] }).log.length = 0));
  for (let i = 0; i < 6; i++) {
    await hand.pressAtWorst();
    await hand.to(712, 212, 600);
  }
  expect(await clicks(site)).not.toContain('tiny');
});

test('never presses the neighbouring button', async ({ site }) => {
  const hand = shakyHand(site, 345, 300, 40);
  await hand.to(345, 220, 2500);
  await hand.to(345, 220, 700);
  for (let i = 0; i < 6; i++) {
    await hand.pressAtWorst();
    await hand.to(345, 220, 600);
  }
  expect(new Set(await clicks(site))).toEqual(new Set(['left']));
});

test('a click survives the hand shaking off the button before release', async ({ site }) => {
  const hand = shakyHand(site, 712, 212, 22);
  await hand.to(712, 212, 2500);
  await site.mouse.move(712, 212); // pressed on target
  await hand.press();
  await site.mouse.move(735, 221); // released off it
  await hand.release();
  await site.waitForTimeout(50);
  expect(await clicks(site)).toEqual(['tiny']);
});

test("a steady hand gets the browser's own events", async ({ site }) => {
  await site.mouse.move(340, 218);
  await site.mouse.move(345, 220, { steps: 5 });
  await site.waitForTimeout(400);
  await site.mouse.down();
  await site.mouse.up();
  const events = (await logOf(site)).filter((e) => ['pointerdown', 'mousedown', 'mouseup', 'click'].includes(e.type));
  expect(events.map((e) => [e.type, e.id, e.trusted])).toEqual([
    ['pointerdown', 'left', true],
    ['mousedown', 'left', true],
    ['mouseup', 'left', true],
    ['click', 'left', true],
  ]);
});

/** Jumps and presses in one burst, before the steadied pointer has time to follow. */
const jerk = (page: import('@playwright/test').Page, x: number, y: number) =>
  Promise.all([page.mouse.move(x, y), page.mouse.down(), page.mouse.up()]);

/** Rests the steadied pointer on a point, then presses with the real pointer 60 px away. */
async function pressAway(page: import('@playwright/test').Page, x: number, y: number, dy = 0): Promise<void> {
  await page.mouse.move(x - 3, y);
  await page.mouse.move(x, y, { steps: 3 });
  await page.waitForTimeout(500);
  await jerk(page, x - 60, y + dy);
  await page.waitForTimeout(60);
}

test.describe('when hand and steadied pointer disagree', () => {
  test('checkbox label', async ({ site }) => {
    await pressAway(site, 470, 320, 60);
    expect(await site.locator('#check').isChecked()).toBe(true);
  });
  test('link', async ({ site }) => {
    await pressAway(site, 345, 320);
    await expect(site).toHaveURL(/\/next$/);
  });
  for (const [where, dy] of [['inside', 0], ['outside', 60]] as const)
  test(`text field gets focus and the caret, real pointer ${where} it`, async ({ site }) => {
    await pressAway(site, 370, 400, dy);
    const state = await site.locator('#text').evaluate((e: HTMLInputElement) => [document.activeElement === e, e.selectionStart]);
    expect(state[0]).toBe(true);
    expect(state[1]).toBeGreaterThan(3);
    expect(state[1]).toBeLessThan(16);
    await site.keyboard.type('!');
    expect(await site.locator('#text').inputValue()).toContain('!');
  });
  test('menu opens', async ({ site }) => {
    await pressAway(site, 600, 320, 60);
    expect(await site.locator('#select').evaluate((e) => document.activeElement === e && e.matches(':open'))).toBe(true);
  });
  test('disabled button stays dead', async ({ site }) => {
    await pressAway(site, 537, 220);
    expect(await clicks(site)).toEqual([]);
  });
  test('button in a shadow root', async ({ site }) => {
    await pressAway(site, 800, 480);
    expect(await clicks(site)).toEqual(['shadow']);
  });
  test('empty space does not press the button under the real pointer', async ({ site }) => {
    await pressAway(site, 285, 220); // aim left of "Left"
    await site.mouse.move(285, 260);
    await site.waitForTimeout(500);
    await jerk(site, 345, 220);
    await site.waitForTimeout(60);
    expect(await clicks(site)).not.toContain('left');
  });
});

test('slider follows the steadied path and reports changes', async ({ site }) => {
  const hand = shakyHand(site, 570, 390, 20);
  await hand.to(570, 390, 2500);
  await hand.press();
  await hand.to(668, 390, 1200);
  await hand.to(668, 390, 500);
  await hand.release();
  const value = Number(await site.locator('#range').inputValue());
  expect(Math.abs(value - 50)).toBeLessThan(5);
  const types = (await logOf(site)).filter((e) => e.id === 'range').map((e) => e.type);
  expect(types).toContain('input');
  expect(types.filter((t) => t === 'change')).toHaveLength(1);
});

test('drawing on a canvas is steadied', async ({ site }) => {
  const hand = shakyHand(site, 330, 560, 20);
  await hand.to(330, 560, 2500);
  await hand.press();
  await hand.to(660, 560, 2000);
  await hand.release();
  const log = await logOf(site);
  const down = log.findIndex((e) => e.type === 'mousedown');
  const path = log.slice(down).filter((e) => e.type === 'mousemove' && e.id === 'canvas');
  expect(path.length).toBeGreaterThan(40);
  // The hand swings 8 px above and below the line.
  expect(Math.max(...path.map((e) => Math.abs(e.y - 560)))).toBeLessThan(4);
});

test('double click', async ({ site }) => {
  await site.mouse.move(711, 212);
  await site.mouse.move(712, 212);
  await site.waitForTimeout(500);
  for (let i = 0; i < 2; i++) {
    await jerk(site, 675 + i, 212);
    await site.mouse.move(712, 212);
    await site.waitForTimeout(150);
  }
  const log = await logOf(site);
  expect(log.filter((e) => e.type === 'dblclick').map((e) => e.id)).toEqual(['tiny']);
});

test('works inside an iframe', async ({ site }) => {
  const frame = site.frame({ url: /\/frame$/ })!;
  const hand = shakyHand(site, 135, 532, 40);
  await hand.to(135, 532, 2600);
  for (let i = 0; i < 4; i++) {
    await hand.pressAtWorst();
    await hand.to(135, 532, 600);
  }
  expect(await frame.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual(Array(4).fill('inner'));
});

test('text can still be selected', async ({ site }) => {
  await site.mouse.move(30, 65);
  await site.mouse.move(24, 66, { steps: 4 });
  await site.waitForTimeout(300);
  await site.mouse.down();
  await site.mouse.move(240, 66, { steps: 10 });
  await site.waitForTimeout(200);
  await site.mouse.up();
  expect((await site.evaluate(() => getSelection()!.toString())).length).toBeGreaterThan(8);
});

test('keyboard presses still work', async ({ site }) => {
  await site.mouse.move(100, 300);
  await site.mouse.move(110, 300);
  await site.locator('#left').focus();
  await site.keyboard.press('Enter');
  expect(await clicks(site)).toEqual(['left']);
});

test('the real pointer comes back when paused for the site or turned off', async ({ site, worker }) => {
  const hidden = () => site.evaluate(() => getComputedStyle(document.body).cursor === 'none');
  await site.mouse.move(100, 300);
  await site.mouse.move(110, 300);
  await expect.poll(hidden).toBe(true);
  await set(worker, { pausedSites: ['127.0.0.1'] });
  await expect.poll(hidden).toBe(false);
  await set(worker, { pausedSites: [] });
  await site.mouse.move(120, 300);
  await expect.poll(hidden).toBe(true);
  await set(worker, { enabled: false });
  await expect.poll(hidden).toBe(false);
});

test('the pointer is drawn above a modal dialog, under a strict content policy', async ({ site, url }) => {
  await site.goto(`${url}/strict`);
  await site.mouse.move(500, 350);
  await site.mouse.move(501, 350);
  await site.waitForTimeout(200);
  await site.evaluate(() => (document.getElementById('dialog') as HTMLDialogElement).showModal());
  await site.waitForTimeout(200);
  const box = (await site.locator('#indialog').boundingBox())!;
  await site.mouse.move(box.x + 20, box.y + 10, { steps: 4 });
  await site.waitForTimeout(400);
  const shot = await site.screenshot({ clip: { x: box.x + 15, y: box.y + 5, width: 60, height: 60 } });
  const teal = await site.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    c.drawImage(image, 0, 0);
    const d = c.getImageData(0, 0, image.width, image.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x45) < 12 && Math.abs(d[i + 1] - 0xe0) < 12) n++;
    return n;
  }, shot.toString('base64'));
  expect(teal).toBeGreaterThan(60);
});

test('a new page starts already tuned to the tremor', async ({ site, url }) => {
  const hand = shakyHand(site, 500, 640, 22);
  await hand.to(500, 640, 3000);
  await site.goto(`${url}/again`);
  await site.waitForTimeout(150);
  await hand.to(712, 212, 900);
  await hand.to(712, 212, 500);
  await hand.pressAtWorst();
  expect(await clicks(site)).toEqual(['tiny']);
});

test('popup measures the tremor and changes settings', async ({ context, worker, site }) => {
  await site.bringToFront();
  const id = new URL(worker.url()).host;
  const popup = await context.newPage();
  const errors: string[] = [];
  popup.on('pageerror', (e) => errors.push(e.message));
  popup.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await popup.setViewportSize({ width: 340, height: 560 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.waitForTimeout(200);
  const hand = shakyHand(popup, 170, 120, 22);
  await hand.to(172, 120, 3500);
  const text = (await popup.locator('#reading').textContent())!;
  expect(Number(/([\d.]+) Hz/.exec(text)![1])).toBeCloseTo(5, 0);
  expect(Number(/(\d+)% removed/.exec(text)![1])).toBeGreaterThan(80);

  await popup.locator('#steadiness').focus();
  await popup.keyboard.press('ArrowRight');
  await expect.poll(() => worker.evaluate(() => chrome.storage.local.get('steadiness'))).toEqual({ steadiness: 45 });
  await popup.locator('#practice').selectOption('severe');
  await expect.poll(() => worker.evaluate(() => chrome.storage.session.get('practiceTremor'))).toEqual({ practiceTremor: 'severe' });
  expect(errors).toEqual([]);
});

test('practice tremor shows on a page and buttons still press', async ({ site, worker }) => {
  await set(worker, { practiceTremor: 'parkinsonian' }, 'session');
  await site.mouse.move(600, 260);
  await site.mouse.move(712, 212, { steps: 20 });
  for (let i = 0; i < 25; i++) {
    await site.mouse.move(712 + (i % 2), 212);
    await site.waitForTimeout(100);
  }
  for (let i = 0; i < 5; i++) {
    await site.mouse.down();
    await site.mouse.up();
    await site.waitForTimeout(570);
  }
  expect(await clicks(site)).toEqual(Array(5).fill('tiny'));
});
