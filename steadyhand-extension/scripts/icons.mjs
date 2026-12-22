// Draws the extension icons from one SVG. Run after changing the theme: node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const svg = (size) => {
  const pad = size === 128 ? 16 : 0; // the store asks for 96 px art inside 128
  const thick = size <= 16 ? 9 : 7;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <g transform="translate(${pad} ${pad}) scale(${(size - 2 * pad) / 96})">
    <rect width="96" height="96" rx="22" fill="#1c2329"/>
    <path d="M8 30 q6 -20 12 0 t12 0" fill="none" stroke="#ff9d42" stroke-width="${thick}" stroke-linecap="round"/>
    <path d="M36 18 L36 76 L50 63 L59 83 L70 78 L61 59 L80 57 Z" fill="#45e0c4"/>
  </g></svg>`;
};
const out = new URL('../static/icons/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
for (const size of [16, 32, 48, 128, 300]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg(size)}`);
  const path = size === 300 ? new URL('../store/edge-logo-300.png', import.meta.url).pathname : `${out}${size}.png`;
  await page.screenshot({ path, omitBackground: true });
}
await browser.close();
