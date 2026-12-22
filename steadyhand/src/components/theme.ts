/**
 * Canvas drawing takes its colours from the same style tokens as the rest of the page.
 * They are read from the canvas element itself, so a panel that overrides a token in CSS
 * changes its canvas too. All values live in styles/tokens.css.
 */
export interface Palette {
  raw: string;
  filtered: string;
  miss: string;
  ink: string;
  muted: string;
  line: string;
  band: string;
  cursorEdge: string;
  /** Blur radius of the glow around the steadied cursor, px. 0 turns it off. */
  glow: number;
  font: string;
}

export function readPalette(el: Element): Palette {
  const style = getComputedStyle(el);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return {
    raw: get('--raw'),
    filtered: get('--filtered'),
    miss: get('--miss'),
    ink: get('--ink'),
    muted: get('--muted'),
    line: get('--line'),
    band: get('--band'),
    cursorEdge: get('--cursor-edge'),
    glow: Number(get('--cursor-glow')) || 0,
    font: get('--font') || 'system-ui, sans-serif',
  };
}

/** The report is always black on white, whatever theme the app wears. */
export const PAPER: Palette = {
  raw: '#c25a00',
  filtered: '#007a68',
  miss: '#c22a1c',
  ink: '#14191d',
  muted: '#4d5860',
  line: '#d5dcdf',
  band: 'rgba(20, 25, 29, 0.06)',
  cursorEdge: '#ffffff',
  glow: 0,
  font: 'system-ui, sans-serif',
};
