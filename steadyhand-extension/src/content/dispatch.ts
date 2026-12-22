/** Sends pointer and mouse events to the page at the steadied position. */

import type { OpenTab } from '../shared/messages';

export interface Point {
  x: number;
  y: number;
}

type Kind = 'over' | 'out' | 'enter' | 'leave' | 'move' | 'down' | 'up';

const modifiers = (e: MouseEvent) => ({
  ctrlKey: e.ctrlKey,
  shiftKey: e.shiftKey,
  altKey: e.altKey,
  metaKey: e.metaKey,
});

function init(at: Point, native: MouseEvent, previous: Point, extra: MouseEventInit): MouseEventInit {
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: at.x,
    clientY: at.y,
    screenX: native.screenX + at.x - native.clientX,
    screenY: native.screenY + at.y - native.clientY,
    movementX: at.x - previous.x,
    movementY: at.y - previous.y,
    ...modifiers(native),
    ...extra,
  };
}

/** Sends pointerX then mouseX. Returns false if the page cancelled the mouse event. */
export function send(
  kind: Kind,
  target: Element,
  at: Point,
  native: MouseEvent,
  options: { previous?: Point; related?: Element | null; buttons?: number; detail?: number } = {},
): boolean {
  const { previous = at, related = null, buttons = 0, detail = 0 } = options;
  const local = kind === 'enter' || kind === 'leave';
  const base = init(at, native, previous, { buttons, relatedTarget: related, bubbles: !local, cancelable: !local });
  const pointerId = native instanceof PointerEvent ? native.pointerId : 1;
  const pressed = kind === 'down' || kind === 'up';
  const pointerOk = target.dispatchEvent(
    new PointerEvent(`pointer${kind}`, {
      ...base,
      pointerId,
      pointerType: 'mouse',
      isPrimary: true,
      button: pressed ? 0 : -1,
      pressure: buttons ? 0.5 : 0,
    }),
  );
  // A cancelled pointerdown suppresses the matching mouse events, as it does natively.
  if (kind === 'down' && !pointerOk) return false;
  return target.dispatchEvent(new MouseEvent(`mouse${kind}`, { ...base, detail }));
}

/**
 * Without a recent real press, the browser blocks links that open a new tab. This lets the
 * page handle the click first, then opens the tab through the extension's worker.
 */
export function openBlockedTab(link: HTMLAnchorElement): () => void {
  const opensTab = link.target !== '' && !['_self', '_parent', '_top'].includes(link.target.toLowerCase());
  if (!opensTab || navigator.userActivation?.isActive || !/^https?:$/.test(link.protocol)) return () => {};
  const listener = (e: Event) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    const message: OpenTab = { openTab: link.href };
    chrome.runtime.sendMessage(message).catch(() => {});
  };
  window.addEventListener('click', listener);
  return () => window.removeEventListener('click', listener);
}

export function sendClick(target: Element, at: Point, native: MouseEvent, count: number): void {
  const base = init(at, native, at, { button: 0, detail: count });
  target.dispatchEvent(new PointerEvent('click', { ...base, pointerId: 1, pointerType: 'mouse' }));
  if (count === 2) target.dispatchEvent(new MouseEvent('dblclick', base));
}
