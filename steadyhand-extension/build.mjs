// Builds the extension into dist/.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/** The web app's style tokens, usable on a page and in a shadow root. Edit src/tokens.css to change the look. */
const tokens = readFileSync('src/tokens.css', 'utf8').replace(':root {', ':root, :host {');

const themeModule = {
  name: 'theme',
  setup(b) {
    b.onResolve({ filter: /^theme\.css$/ }, () => ({ path: 'theme.css', namespace: 'theme' }));
    b.onLoad({ filter: /.*/, namespace: 'theme' }, () => ({ contents: tokens, loader: 'text' }));
  },
};

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/fonts', { recursive: true });
cpSync('static', 'dist', { recursive: true });
const font = 'atkinson-hyperlegible-next';
cpSync(`node_modules/@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`, 'dist/fonts/text.woff2');
const family = /--font:\s*'([^']+)'/.exec(tokens)[1];
writeFileSync(
  'dist/theme.css',
  `@font-face { font-family: '${family}'; src: url(fonts/text.woff2) format('woff2'); font-weight: 200 900; }\n${tokens}`,
);

await build({
  entryPoints: {
    background: 'src/background.ts',
    content: 'src/content/index.ts',
    popup: 'src/popup/popup.ts',
    welcome: 'src/welcome/welcome.ts',
  },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  // Readable output. Store reviewers read it, and minified code slows them down.
  minify: false,
  plugins: [themeModule],
});
console.log('Built dist/.');
