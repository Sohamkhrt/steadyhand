# SteadyHand landing page

A static site: the pitch, a live demo, the Windows install sheet, both downloads and the web app at `app/`. It needs no server, keys or settings.

## Put it online

Nothing has been published yet. Pick one.

**Vercel, without Git.** Go to [vercel.com/drop](https://vercel.com/drop) and drop `steadyhand-site.zip` on it. Sign in first, or claim the site before the countdown ends, to keep it online.

**Vercel, from GitHub.** Import the repository. Set Root Directory to `steadyhand-site`. Vercel recognises Vite and needs nothing else.

**GitHub Pages.** In the repository's Settings, Pages, set Source to **GitHub Actions**. Then open the Actions tab and run **Deploy landing page** (`.github/workflows/deploy-site.yml`).

The "Source code" link in the footer comes from `src/links.ts`.

## Work on it

```
npm install
npm run dev      # development server
npm run build    # type-check, then build to dist/
npm run sync     # copy the newest apps and filter code from the folders beside this one
```

Run `npm run sync` after changing the web app, the Windows app or the extension, then build. To update the downloads too, first put the new `steadyhand-windows.zip` and `steadyhand-extension.zip` beside the folders. The download size and SHA-256 on the page are worked out at build time.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | All the words on the page |
| `src/styles.css` | Layout, and the print version of the install sheet |
| `src/demo.ts` | Hero demo: scripted hand or visitor's pointer, scoring, drawing |
| `src/spectrum.ts` | Live tremor chart and readings |
| `src/pictures.ts` | Button-size picture and spiral |
| `src/canvas.ts`, `src/main.ts` | Canvas helpers; start-up |
| `src/core/`, `src/tokens.css`, `public/app/`, `public/downloads/` | Copied by `npm run sync`. Do not edit here |

## What is real

The demo, chart and spiral run the web app's own filter in the page. Only the hand path and the tremor are simulated, and the page says so. The test figures come from the web app's and Windows app's READMEs. Prevalence figures link to their papers.

Update "What the tests show so far" once SteadyHand has run on a real Windows PC or been tried by someone with a tremor, and the extension section once a store lists it.
