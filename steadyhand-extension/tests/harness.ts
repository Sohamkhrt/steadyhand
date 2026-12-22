import { test as base, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';

/** A page that records every event it receives, so tests see what a real site would see. */
const PAGE = `<!doctype html><html><head><title>Test site</title><style>
  body { margin: 0; font: 16px sans-serif; height: 1400px; }
  .at { position: absolute; }
  button, a.box, select, input[type=text] { width: 90px; height: 40px; box-sizing: border-box; }
  a.box { display: block; background: #cde; }
</style></head><body>
  <button class="at" id="left"   style="left:300px;top:200px">Left</button>
  <button class="at" id="right"  style="left:396px;top:200px">Right</button>
  <button class="at" id="off" disabled style="left:492px;top:200px">Off</button>
  <button class="at" id="tiny"   style="left:700px;top:200px;width:24px;height:24px">x</button>
  <a class="at box" id="newtab" href="/tab" target="_blank" style="left:20px;top:200px">Tab</a>
  <a class="at box" id="link" href="/next" style="left:300px;top:300px">Link</a>
  <label class="at" id="label" style="left:420px;top:300px;padding:10px"><input type="checkbox" id="check"> Tick</label>
  <select class="at" id="select" style="left:560px;top:300px"><option>One<option>Two</select>
  <input class="at" type="text" id="text" value="hello steady world" style="left:300px;top:380px;width:200px">
  <input class="at" type="range" id="range" min="0" max="100" value="0" style="left:560px;top:380px;width:216px;margin:0">
  <canvas class="at" id="canvas" width="400" height="200" style="left:300px;top:460px;background:#eee"></canvas>
  <div class="at" id="host" style="left:760px;top:460px"></div>
  <iframe class="at" id="frame" src="/frame" style="left:20px;top:460px;width:240px;height:160px;border:0"></iframe>
  <p class="at" id="prose" style="left:20px;top:40px;width:900px">Plain text that a reader may want to select with the pointer.</p>
  <dialog id="dialog"><button id="indialog" style="margin:60px">In dialog</button></dialog>
<script>
  window.log = [];
  for (const type of ['pointerdown','mousedown','pointerup','mouseup','click','dblclick','input','change','pointermove','mousemove','mouseenter','mouseover'])
    document.addEventListener(type, (e) => {
      const t = e.composedPath()[0];
      log.push({ type, id: t.id || t.tagName || 'document', trusted: e.isTrusted, x: e.clientX, y: e.clientY, detail: e.detail });
    }, true);
  document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<button id="shadow" style="width:90px;height:40px">Shadow</button>';
</script></body></html>`;
const FRAME = `<!doctype html><body style="margin:0"><button id="inner" style="margin:50px 60px;width:110px;height:44px">Inner</button>
<script>window.log=[];document.addEventListener('click',(e)=>log.push(e.target.id),true)</script></body>`;

export interface Logged {
  type: string;
  id: string;
  trusted: boolean;
  x: number;
  y: number;
  detail: number;
}

export const test = base.extend<{ context: BrowserContext; worker: Worker; site: Page; url: string }>({
  url: async ({}, use) => {
    const server: Server = createServer((req, res) => {
      res.setHeader('content-type', 'text/html');
      // A strict policy, as on many real sites. It must not break the overlay.
      if (req.url === '/strict') res.setHeader('content-security-policy', "style-src 'self' 'unsafe-inline'; script-src 'unsafe-inline'; frame-src 'self'");
      res.end(req.url === '/frame' ? FRAME : PAGE);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as { port: number };
    await use(`http://127.0.0.1:${port}`);
    server.closeAllConnections();
    server.close();
  },
  context: async ({}, use) => {
    const dist = join(import.meta.dirname, '..', 'dist');
    const context = await chromium.launchPersistentContext('', {
      headless: false,
      executablePath: process.env.CHROMIUM,
      viewport: { width: 1000, height: 700 },
      args: ['--headless=new', `--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },
  site: async ({ context, worker, url }, use) => {
    await set(worker, { enabled: true });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForTimeout(150);
    await use(page);
  },
});
export { expect } from '@playwright/test';

export const set = (worker: Worker, change: Record<string, unknown>, area: 'local' | 'session' = 'local') =>
  worker.evaluate(([c, a]) => chrome.storage[a as 'local'].set(c as object), [change, area] as const);

export const logOf = (page: Page) => page.evaluate(() => (window as unknown as { log: Logged[] }).log);
export const clicks = async (page: Page) => (await logOf(page)).filter((e) => e.type === 'click').map((e) => e.id);

export interface Hand {
  /** Moves the aim point in a straight line while shaking. */
  to(x: number, y: number, ms: number): Promise<void>;
  /** Presses when the shaking hand is near the far end of its swing, the worst moment. */
  pressAtWorst(): Promise<{ x: number; y: number }>;
  press(): Promise<void>;
  release(): Promise<void>;
}

/** A hand with a known 5 Hz tremor, sent as real (trusted) browser mouse input in real time. */
export function shakyHand(page: Page, x: number, y: number, amplitude = 22, hz = 5): Hand {
  let aim = { x, y };
  const start = performance.now();
  const shake = () => amplitude * Math.sin((2 * Math.PI * hz * (performance.now() - start)) / 1000);
  const step = async () => {
    const s = shake();
    const at = { x: aim.x + s, y: aim.y + 0.4 * s };
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(4);
    return s;
  };
  return {
    async to(tx, ty, ms) {
      const from = aim;
      const t0 = performance.now();
      for (;;) {
        const u = Math.min(1, (performance.now() - t0) / ms);
        const m = u ** 3 * (10 - 15 * u + 6 * u * u);
        aim = { x: from.x + (tx - from.x) * m, y: from.y + (ty - from.y) * m };
        await step();
        if (u === 1) return;
      }
    },
    async pressAtWorst() {
      let s = await step();
      while (Math.abs(s) < 0.9 * amplitude) s = await step();
      await page.mouse.down();
      await page.mouse.up();
      return { x: aim.x + s, y: aim.y + 0.4 * s };
    },
    press: () => page.mouse.down(),
    release: () => page.mouse.up(),
  };
}
