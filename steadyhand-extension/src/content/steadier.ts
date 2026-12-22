import { WINDOW } from '../core/dsp/pipeline';
import { TREMOR_PRESETS } from '../core/dsp/tremorSimulator';
import { SteadyEngine } from '../core/engine/steadyEngine';
import type { RecentMovement } from '../shared/settings';
import { placeCaret, pressDefault, RangeDrag } from './defaults';
import { openBlockedTab, send, sendClick, type Point } from './dispatch';
import { DwellClicker } from './dwell';
import { Overlay } from './overlay';
import {
  ancestry,
  commonAncestor,
  controlOf,
  elementAt,
  isDisabled,
  isOpaque,
  isTextField,
  onScrollbar,
  wantsSteadyDrag,
} from './targets';

/** A press whose steadied position moves less than this is a click, not a drag, px. */
const CLICK_TOLERANCE = 24;
const DOUBLE_CLICK_MS = 500;
/** With no pointer events for this long, the filter has settled and the clock can stop. */
const IDLE_MS = 3000;
/** Movement older than this says little about the tremor now. */
const RECENT_MS = 10 * 60_000;

interface Press {
  /** 'native': the browser's own events reach the page. 'steady': the page gets steadied ones. */
  mode: 'native' | 'steady';
  start: Point;
  target: Element;
  control: Element | null;
  range: RangeDrag | null;
  count: number;
}

const noSelectionIn = (el: Element | null): boolean => !isTextField(el) || el.selectionStart === el.selectionEnd;

const MOVES = ['pointerrawupdate', 'pointermove', 'mousemove'] as const;
const HOVERS = [
  'pointerover', 'pointerout', 'pointerenter', 'pointerleave',
  'mouseover', 'mouseout', 'mouseenter', 'mouseleave',
] as const;

/**
 * Replaces the mouse pointer in one document with a steadied one.
 *
 * Scripts cannot move the system pointer, so this hides it, draws a filtered one, and
 * makes presses land where the filtered one is. If the hand and the filtered pointer agree
 * on the control, the browser's own events go through untouched. If they differ, the
 * original events are stopped and equivalent ones are sent to the right place.
 */
export class PointerSteadier {
  readonly engine = new SteadyEngine();
  private readonly overlay = new Overlay();
  private readonly dwell = new DwellClicker();
  private lastFrameAt = 0;
  private listeners: AbortController | null = null;
  private stopClock: (() => void) | null = null;

  /** Latest trusted event, for modifier keys and screen position. */
  private native: MouseEvent | null = null;
  private inside = false;
  private lastEventAt = 0;
  /** What is drawn on screen. Presses use this, so people click what they see. */
  private drawn: Point = { x: 0, y: 0 };
  private hovered: Element | null = null;
  private press: Press | null = null;
  private captured: Element | null = null;
  private lastClick: { at: number; point: Point; count: number } | null = null;
  /** Set after a steadied press, to swallow the browser's own click for it. */
  private swallowClick = false;

  constructor(private readonly onRest: () => void = () => {}) {
    this.setPracticeTremor(TREMOR_PRESETS[0]);
    this.engine.onFrame(() => this.frame());
  }

  get active(): boolean {
    return this.listeners !== null;
  }

  setPracticeTremor(p: (typeof TREMOR_PRESETS)[number]): void {
    this.engine.setTremor({ preset: p.id, frequencyHz: p.frequencyHz, amplitudePx: p.amplitudePx });
  }

  /** Seconds of rest before a click, or 0 for no auto-click. */
  setAutoClick(seconds: number): void {
    this.dwell.setTime(seconds, this.drawn);
  }

  // Carrying the tremor estimate between pages --------------------------------

  /** Replays recent movement through a fresh filter so it starts already tuned. */
  prime(recent: RecentMovement | null): void {
    if (!recent || this.engine.touched || Date.now() - recent.savedAt > RECENT_MS) return;
    for (let i = 0; i < recent.dx.length; i++) this.engine.pipeline.process(recent.dx[i], recent.dy[i]);
  }

  recentMovement(): RecentMovement | null {
    const { x, y } = this.engine.pipeline.raw.latest(WINDOW);
    const n = x.length;
    if (n < WINDOW) return null;
    const round = (v: number) => Math.round(v * 10) / 10;
    return {
      savedAt: Date.now(),
      dx: Array.from(x, (v) => round(v - x[n - 1])),
      dy: Array.from(y, (v) => round(v - y[n - 1])),
    };
  }

  // On and off ----------------------------------------------------------------

  start(): void {
    if (this.listeners) return;
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    // Capture on window at document_start runs before any of the page's own listeners.
    const on = (type: string, fn: (e: never) => void) =>
      window.addEventListener(type, fn as EventListener, { capture: true, signal, passive: type === 'wheel' });
    for (const type of MOVES) on(type, this.onMove);
    for (const type of HOVERS) on(type, this.onHover);
    on('pointerdown', this.onPointerDown);
    on('mousedown', this.onMouseDown);
    on('pointerup', this.onPointerUp);
    on('mouseup', this.onMouseUp);
    on('pointercancel', this.onCancel);
    on('click', this.onClick);
    on('dblclick', this.onClick);
    on('dragstart', this.onDragStart);
    on('dragend', this.onCancel);
    on('blur', this.onBlur);
    on('wheel', this.cancelDwell); // scrolling to read, not aiming
    on('pagehide', this.leave);
    on('fullscreenchange', () => this.overlay.raise());
    on('toggle', (e: Event) => {
      if (!this.overlay.owns(e.target)) this.overlay.raise();
    });
  }

  stop(): void {
    this.leave();
    this.listeners?.abort();
    this.listeners = null;
  }

  // Tracking ------------------------------------------------------------------

  private steers(e: MouseEvent): boolean {
    if (!e.isTrusted || document.pointerLockElement) return false;
    // Mouse events that follow a touch or a pen carry no type, so remember the pointer's.
    return e instanceof PointerEvent ? e.pointerType === 'mouse' : this.inside;
  }

  private track(e: MouseEvent): void {
    this.native = e;
    this.lastEventAt = performance.now();
    if (!this.inside) {
      this.inside = true;
      this.engine.jumpTo(e.clientX, e.clientY);
      this.drawn = { x: e.clientX, y: e.clientY };
      this.dwell.cancel(this.drawn); // a page that opens under a resting pointer gets no click
      this.overlay.show();
    }
    this.stopClock ??= this.engine.start();
    const batch = e instanceof PointerEvent ? (e.getCoalescedEvents?.() ?? []) : [];
    for (const c of batch.length ? batch : [e]) this.engine.move(c.timeStamp, c.clientX, c.clientY);
  }

  private readonly onMove = (e: MouseEvent): void => {
    if (document.pointerLockElement || (e instanceof PointerEvent && e.isTrusted && e.pointerType !== 'mouse')) {
      this.leave();
      return;
    }
    if (!this.steers(e)) return;
    e.stopImmediatePropagation();
    // Inside a frame, Chrome reports pointerrawupdate in the top page's coordinates.
    // pointermove is right everywhere and carries the same samples, one display frame later.
    if (e.type !== 'pointerrawupdate' || window === window.top) this.track(e);
  };

  private readonly onHover = (e: MouseEvent): void => {
    if (!this.steers(e)) return;
    // A hidden release outside the window would otherwise leave a press open.
    if (this.press && e.buttons === 0) this.press = null;
    if (e.type === 'mouseout' && e.relatedTarget === null && !this.press) this.leave();
    e.stopImmediatePropagation();
  };

  /** The pointer left this document, or steadying stopped. */
  private readonly leave = (): void => {
    if (!this.inside) return;
    this.hover(null);
    this.inside = false;
    this.press = null;
    this.captured = null;
    this.stopClock?.();
    this.stopClock = null;
    this.overlay.hide();
    this.onRest();
  };

  private readonly onBlur = (e: FocusEvent): void => {
    if (e.target !== window) return;
    this.press = null;
    this.cancelDwell();
  };

  private readonly cancelDwell = (): void => this.dwell.cancel(this.drawn);

  private readonly onCancel = (): void => {
    this.press = null;
    this.captured = null;
  };

  private frame(): void {
    if (!this.inside || !this.native) return;
    const { current, tremor } = this.engine;
    const previous = this.drawn;
    this.drawn = {
      x: Math.max(0, Math.min(innerWidth - 1, current.x)),
      y: Math.max(0, Math.min(innerHeight - 1, current.y)),
    };
    const under = elementAt(this.drawn.x, this.drawn.y);
    const moved = Math.hypot(this.drawn.x - previous.x, this.drawn.y - previous.y) > 0.2;
    if (!this.press) this.hover(under);
    if (moved) {
      const target = this.captureTarget() ?? under;
      if (target) send('move', target, this.drawn, this.native, { previous, buttons: this.press ? 1 : 0 });
      this.press?.range?.moveTo(this.drawn.x);
    }
    this.autoClick(under);
    if (!this.inside) return; // the click closed or left this page
    this.overlay.show();
    this.overlay.draw(
      this.drawn,
      tremor.amplitudePx > 0 ? { x: current.rawX, y: current.rawY } : null,
      this.press ? this.press.control : controlOf(under),
      this.dwell.progress,
    );
    if (performance.now() - this.lastEventAt > IDLE_MS && !this.press && !this.dwell.pending && tremor.amplitudePx === 0) {
      this.stopClock?.();
      this.stopClock = null;
    }
  }

  /** Tells the page the pointer moved from one element to another. */
  private hover(next: Element | null): void {
    const last = this.hovered;
    if (next === last || !this.native) return;
    this.hovered = next;
    const at = this.drawn;
    const native = this.native;
    const from = ancestry(last);
    const to = ancestry(next);
    if (last?.isConnected) {
      send('out', last, at, native, { related: next });
      for (const el of from) if (!to.includes(el)) send('leave', el, at, native, { related: next });
    }
    if (next) {
      send('over', next, at, native, { related: last });
      for (const el of to.reverse()) if (!from.includes(el)) send('enter', el, at, native, { related: last });
    }
  }

  /** The element a page's drag handler asked to receive every move. */
  private captureTarget(): Element | null {
    const id = this.native instanceof PointerEvent ? this.native.pointerId : 1;
    if (this.captured?.hasPointerCapture(id)) return this.captured;
    this.captured = this.press ? (ancestry(this.press.target).find((e) => e.hasPointerCapture(id)) ?? null) : null;
    return this.captured;
  }

  // Pressing ------------------------------------------------------------------

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.isTrusted && e.pointerType !== 'mouse') {
      this.leave();
      return;
    }
    if (!this.steers(e)) return;
    this.track(e);
    this.cancelDwell();
    this.swallowClick = false;
    this.press = null;
    if (e.button !== 0) return;

    const rawTarget = (e.composedPath()[0] as Element | undefined) ?? null;
    const target = elementAt(this.drawn.x, this.drawn.y);
    // Scrollbars, embedded documents and built-in media controls only accept the real pointer.
    if (!target || isOpaque(target) || (rawTarget instanceof Element && (isOpaque(rawTarget) || onScrollbar(rawTarget, e)))) return;

    const control = controlOf(target);
    const rawControl = rawTarget instanceof Element ? controlOf(rawTarget) : null;
    const agree = control !== null && control === rawControl && !wantsSteadyDrag(target);
    this.press = {
      mode: agree ? 'native' : 'steady',
      start: { ...this.drawn },
      target,
      control,
      range: RangeDrag.for(control),
      count: this.clickCount(),
    };
    if (!agree) e.stopImmediatePropagation();
  };

  private clickCount(): number {
    const last = this.lastClick;
    if (!last || performance.now() - last.at > DOUBLE_CLICK_MS || !this.near(last.point)) return 1;
    return last.count + 1;
  }

  private near(p: Point): boolean {
    return Math.hypot(this.drawn.x - p.x, this.drawn.y - p.y) <= CLICK_TOLERANCE;
  }

  private readonly onMouseDown = (e: MouseEvent): void => {
    const { press } = this;
    if (!this.steers(e) || e.button !== 0 || press?.mode !== 'steady') return;
    e.stopImmediatePropagation();
    if (isDisabled(press.target)) {
      e.preventDefault();
      return;
    }
    const allowed = send('down', press.target, press.start, e, { buttons: 1, detail: press.count });
    const rawControl = controlOf(e.composedPath()[0] as Element);
    // On plain text the browser's own reaction, starting a text selection, is still right.
    if (allowed && !press.control && !rawControl && !wantsSteadyDrag(press.target)) return;
    e.preventDefault();
    if (!allowed) return;
    if (press.range) {
      press.control instanceof HTMLElement && press.control.focus({ preventScroll: true });
      press.range.moveTo(press.start.x);
    } else {
      pressDefault(press.target, press.start);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.steers(e) || !this.press) return;
    this.track(e);
    if (this.press.mode === 'steady') e.stopImmediatePropagation();
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    const { press } = this;
    if (!this.steers(e) || e.button !== 0 || !press) return;
    this.press = null;
    const at = { ...this.drawn };
    const held = this.near(press.start);

    if (press.mode === 'native') {
      // The hand shook off the control before letting go, so the browser will not click it.
      const released = controlOf(e.composedPath()[0] as Element);
      if (held && released !== press.control && !isTextField(press.control) && press.control?.isConnected) {
        e.stopImmediatePropagation();
        this.swallow();
        send('up', press.target, at, e, { detail: press.count });
        this.finishClick(press, press.target, at, e);
      } else if (held && press.count === 1 && !e.shiftKey && getSelection()?.isCollapsed !== false && noSelectionIn(press.control)) {
        // The browser put the text cursor under the real pointer. Move it to the steadied one.
        placeCaret(ancestry(press.target), press.start);
      }
      return;
    }

    e.stopImmediatePropagation();
    this.swallow();
    if (isDisabled(press.target)) return;
    press.range?.end();
    const under = elementAt(at.x, at.y);
    const same = held || (press.control !== null && controlOf(under) === press.control);
    const target = same ? press.target : under;
    this.native = e;
    const receiver = this.captured?.isConnected ? this.captured : target;
    this.captured = null;
    if (receiver) send('up', receiver, at, e, { detail: press.count });
    const clicked = same ? press.target : commonAncestor(press.target, under);
    if (clicked?.isConnected) this.finishClick(press, clicked, at, e);
  };

  /** Clicks once the steadied pointer has rested long enough. */
  private autoClick(under: Element | null): void {
    const now = performance.now();
    // Time spent in a hidden or stalled tab is not time spent resting.
    const seconds = Math.min(0.1, (now - this.lastFrameAt) / 1000);
    this.lastFrameAt = now;
    if (this.press) this.cancelDwell();
    const clickable = under !== null && !isOpaque(under) && !isDisabled(under);
    if (!this.dwell.advance(this.drawn, seconds, controlOf(under), clickable) || !under || !this.native) return;

    const at = { ...this.drawn };
    const native = this.native;
    const control = controlOf(under);
    if (send('down', under, at, native, { buttons: 1, detail: 1 })) {
      const range = RangeDrag.for(control);
      pressDefault(under, at);
      range?.moveTo(at.x);
      range?.end();
    }
    send('up', under, at, native, { detail: 1 });
    if (!under.isConnected) return;
    this.onRest(); // the click may open a new page
    const link = ancestry(under).find((e) => e instanceof HTMLAnchorElement);
    const done = link ? openBlockedTab(link) : () => {};
    sendClick(under, at, native, 1);
    done();
  }

  private finishClick(press: Press, target: Element, at: Point, e: MouseEvent): void {
    this.lastClick = { at: performance.now(), point: at, count: press.count };
    this.onRest(); // the click may open a new page
    sendClick(target, at, e, press.count);
  }

  /** The browser sends its click right after mouseup, in the same task. */
  private swallow(): void {
    this.swallowClick = true;
    setTimeout(() => (this.swallowClick = false), 0);
  }

  private readonly onClick = (e: MouseEvent): void => {
    // Clicks made with the keyboard have no pointer type and must go through.
    if (!e.isTrusted || !this.swallowClick || (e instanceof PointerEvent && e.pointerType !== 'mouse')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  /** A tremor during a press looks like the start of a drag and would cancel the click. */
  private readonly onDragStart = (e: DragEvent): void => {
    if (!e.isTrusted || !this.press) return;
    this.engine.advanceTo(performance.now());
    const { x, y } = this.engine.current;
    if (Math.hypot(x - this.press.start.x, y - this.press.start.y) > CLICK_TOLERANCE) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
}
