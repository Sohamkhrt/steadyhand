import theme from 'theme.css';
import type { Point } from './dispatch';

const STYLE = `
:host {
  all: initial !important;
  position: fixed !important; inset: 0 !important;
  width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important;
  margin: 0 !important; padding: 0 !important; border: 0 !important;
  background: none !important; overflow: hidden !important;
  pointer-events: none !important; z-index: 2147483647 !important;
}
:host([hidden]) { display: none !important; }
.pointer, .shake, .aim, .ring { position: absolute; left: 0; top: 0; will-change: transform; }
.pointer { width: 30px; height: 36px; margin: -2px 0 0 -3px; }
.pointer path { fill: var(--filtered); stroke: var(--cursor-edge); stroke-width: 2.4; stroke-linejoin: round; }
.shake { width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: var(--raw);
  box-shadow: 0 0 0 2px var(--cursor-edge); }
.aim { border-radius: var(--radius-control); box-shadow: 0 0 0 2px var(--cursor-edge), 0 0 0 5px var(--filtered); }
.ring { width: 52px; height: 52px; margin: -26px 0 0 -26px; }
.ring circle { fill: none; }
.ring .edge { stroke: var(--cursor-edge); stroke-width: 9; }
.ring .fill { stroke: var(--filtered); stroke-width: 5; }
[hidden] { display: none; }
`;

const ARROW = 'M3 2 L3 27 L9.4 21.2 L13.6 31 L18.4 29 L14.2 19.4 L23 18.8 Z';

/** Draws the steadied pointer and an outline around the control a press would hit. */
export class Overlay {
  private readonly host = document.createElement('div');
  private readonly pointer: HTMLElement;
  private readonly shake: HTMLElement;
  private readonly aim: HTMLElement;
  /** Fills before an auto-click. */
  private readonly ring: HTMLElement;
  private visible = false;

  constructor() {
    const root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `${theme}\n${STYLE}`;
    const svgNs = 'http://www.w3.org/2000/svg';
    this.aim = document.createElement('div');
    this.aim.className = 'aim';
    this.shake = document.createElement('div');
    this.shake.className = 'shake';
    this.pointer = document.createElement('div');
    this.pointer.className = 'pointer';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 30 36');
    const path = document.createElementNS(svgNs, 'path');
    path.setAttribute('d', ARROW);
    svg.append(path);
    this.pointer.append(svg);
    this.ring = document.createElement('div');
    this.ring.className = 'ring';
    this.ring.hidden = true;
    const ringSvg = document.createElementNS(svgNs, 'svg');
    ringSvg.setAttribute('viewBox', '-26 -26 52 52');
    for (const part of ['edge', 'fill']) {
      const circle = document.createElementNS(svgNs, 'circle');
      circle.setAttribute('class', part);
      circle.setAttribute('r', '21');
      circle.setAttribute('pathLength', '1');
      circle.setAttribute('transform', 'rotate(-90)');
      ringSvg.append(circle);
    }
    this.ring.append(ringSvg);
    root.append(style, this.aim, this.ring, this.shake, this.pointer);
    this.host.setAttribute('aria-hidden', 'true');
    this.host.setAttribute('popover', 'manual');
  }

  show(): void {
    if (this.visible && this.host.isConnected) return;
    this.visible = true;
    document.documentElement.append(this.host);
    document.documentElement.dataset.steadyhand = '';
    this.raise();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.host.remove();
    delete document.documentElement.dataset.steadyhand;
  }

  /** Puts the pointer back on top after the page opens a dialog or goes full screen. */
  raise(): void {
    if (!this.visible || !this.host.isConnected) return;
    try {
      if (this.host.matches(':popover-open')) this.host.hidePopover();
      this.host.showPopover();
    } catch {
      // Without the top layer the z-index still covers ordinary pages.
    }
  }

  owns(target: EventTarget | null): boolean {
    return target === this.host;
  }

  draw(steady: Point, raw: Point | null, control: Element | null, dwell: number): void {
    this.pointer.style.transform = `translate(${steady.x}px, ${steady.y}px)`;
    this.shake.hidden = raw === null;
    if (raw) this.shake.style.transform = `translate(${raw.x}px, ${raw.y}px)`;

    this.ring.hidden = dwell <= 0;
    if (dwell > 0) {
      this.ring.style.transform = `translate(${steady.x}px, ${steady.y}px)`;
      for (const circle of this.ring.querySelectorAll('circle')) circle.style.strokeDasharray = `${dwell} 1`;
    }

    const r = control?.getBoundingClientRect();
    const useful = r !== undefined && r.width > 0 && r.width * r.height < 0.4 * innerWidth * innerHeight;
    this.aim.hidden = !useful;
    if (useful) {
      this.aim.style.transform = `translate(${r.left - 3}px, ${r.top - 3}px)`;
      this.aim.style.width = `${r.width + 6}px`;
      this.aim.style.height = `${r.height + 6}px`;
    }
  }
}
