import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { REPOSITORY_URL } from './src/links.ts';

/** Fills the download's real size and fingerprint into index.html, so they can never go stale. */
function downloadFacts(): Plugin {
  const zip = new URL('./public/downloads/steadyhand-windows.zip', import.meta.url);
  return {
    name: 'download-facts',
    transformIndexHtml(html) {
      const code = REPOSITORY_URL ? `<a href="${REPOSITORY_URL}">Source code</a>` : '';
      return html
        .replaceAll('%WINDOWS_SIZE%', `${Math.round(statSync(zip).size / 1000)} KB`)
        .replaceAll('%WINDOWS_SHA256%', createHash('sha256').update(readFileSync(zip)).digest('hex'))
        .replaceAll('%SOURCE_LINK%', code);
    },
  };
}

// Relative paths, so the same build works at a domain root (Vercel) and in a
// sub-folder (username.github.io/repository).
export default defineConfig({ base: './', plugins: [downloadFacts()] });
