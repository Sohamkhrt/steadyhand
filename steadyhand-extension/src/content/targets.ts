/** Finds what is under a point and what a press there should do. */

const CONTROL = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type=hidden])',
  'select',
  'textarea',
  'summary',
  'label',
  'option',
  '[contenteditable=""]',
  '[contenteditable=true]',
  '[contenteditable=plaintext-only]',
  '[onclick]',
  '[role=button]',
  '[role=link]',
  '[role=checkbox]',
  '[role=radio]',
  '[role=switch]',
  '[role=tab]',
  '[role=option]',
  '[role=menuitem]',
  '[role=menuitemcheckbox]',
  '[role=menuitemradio]',
  '[role=treeitem]',
  '[role=combobox]',
  '[role=textbox]',
  '[role=slider]',
].join(',');

const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

const shadowOf = (el: Element): ShadowRoot | null =>
  el instanceof HTMLElement && typeof chrome !== 'undefined' && chrome.dom ? chrome.dom.openOrClosedShadowRoot(el) : el.shadowRoot;

/** Deepest element at a viewport point, looking inside shadow roots. */
export function elementAt(x: number, y: number): Element | null {
  let el = document.elementFromPoint(x, y);
  while (el) {
    const inner = shadowOf(el)?.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}

export function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** The element and its ancestors, crossing shadow roots. */
export function ancestry(el: Element | null): Element[] {
  const list: Element[] = [];
  for (let e = el; e; e = parentOf(e)) list.push(e);
  return list;
}

export function commonAncestor(a: Element | null, b: Element | null): Element | null {
  const seen = new Set(ancestry(a));
  return ancestry(b).find((e) => seen.has(e)) ?? null;
}

/** The clickable thing that contains an element, if any. */
export function controlOf(el: Element | null): Element | null {
  return ancestry(el).find((e) => e.matches(CONTROL)) ?? null;
}

export const isDisabled = (el: Element | null): boolean => ancestry(el).some((e) => e.matches(':disabled'));

export const isTextField = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_TYPES.has(el.type));

export const isRange = (el: Element | null): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'range';

/** Things people drag precisely. These always get the steadied path, never the raw one. */
export const wantsSteadyDrag = (el: Element | null): boolean =>
  el instanceof HTMLCanvasElement || isRange(el) || (el?.closest('[role=slider]') ?? null) !== null;

/** Content a script cannot press for the user: other documents, plug-ins and built-in media controls. */
export const isOpaque = (el: Element | null): boolean =>
  el !== null && el.matches('iframe, frame, embed, object, video[controls], audio[controls]');

export function onScrollbar(el: Element | null, e: MouseEvent): boolean {
  const root = document.documentElement;
  if (e.clientX >= root.clientWidth || e.clientY >= root.clientHeight) return true;
  if (!(el instanceof HTMLElement) || el === root || el === document.body) return false;
  if (el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth) return false;
  const r = el.getBoundingClientRect();
  return e.clientX - r.left - el.clientLeft >= el.clientWidth || e.clientY - r.top - el.clientTop >= el.clientHeight;
}
