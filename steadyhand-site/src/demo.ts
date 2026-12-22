import { color, prepare } from './canvas';
import { SAMPLE_RATE } from './core/dsp/pipeline';
import { TREMOR_PRESETS } from './core/dsp/tremorSimulator';
import { SteadyEngine, type EngineSample } from './core/engine/steadyEngine';
import { SIDES, TargetTask, type Side } from './core/engine/targetTask';
import { DwellClicker } from './dwell';

const MOVE_MS = 1100;
const REST_MS = 550;
/** How long the pointer stays with a visitor who stops using the demo. */
const HAND_BACK_MS = 4000;
const MARK_MS = 900;
/** How long a visitor rests on the lit button before it is clicked for them. */
const AUTO_CLICK_S = 2;
/** A pressed button stays this long, so the result can be seen, then moves. */
const STAY_MS = 450;
/** The arrow goes away for good once a visitor has pressed this many buttons. */
const HINT_CLICKS = 4;
/** Room the arrow and its label need above or below a button, px. */
const HINT_ROOM = 88;
/** Room kept for the note at the bottom of the stage, px. */
const NOTE_ROOM = 84;

/** Smooth start and stop, the usual shape of a deliberate reach. */
const reach = (u: number) => u * u * u * (10 + u * (6 * u - 15));

/**
 * The hero demo. One hand path plus a simulated tremor runs through the same filter the
 * products use, and every press is judged at both pointers. Until a visitor moves over the
 * stage, a scripted hand reaches for the buttons in turn. A red arrow points at the button to
 * press for a visitor's first few clicks, and each button moves somewhere new once it has been
 * pressed. Resting the steadied pointer on the button presses it too. Only the hand is
 * scripted: the tremor, the steadied path and the scores are computed.
 */
export class HeroDemo {
  readonly engine = new SteadyEngine();
  private readonly task = new TargetTask();
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#stage-canvas')!;
  private readonly stage = document.querySelector<HTMLElement>('#stage')!;
  private readonly note = document.querySelector<HTMLElement>('#stage-note')!;
  private readonly hint = document.querySelector<HTMLElement>('#hint')!;
  private readonly targets = [...this.stage.querySelectorAll<HTMLElement>('.target')];
  private readonly scores: Record<Side, HTMLElement> = {
    raw: document.querySelector<HTMLElement>('#score-raw')!,
    filtered: document.querySelector<HTMLElement>('#score-steady')!,
  };

  private visitor = false;
  private leftAt: number | null = null;
  private readonly dwell = new DwellClicker(AUTO_CLICK_S);
  private autoClick = true;
  private visitorClicks = 0;
  private from = { x: 0, y: 0 };
  private legStart = 0;
  /** The button that was just pressed and is about to move. */
  private leaving: { index: number; at: number } | null = null;
  private hand = { x: 0, y: 0 };

  constructor(private readonly reducedMotion: boolean) {
    // Opens on the strongest preset, where the difference is easiest to see.
    const severe = TREMOR_PRESETS[3];
    this.engine.setTremor({ preset: severe.id, frequencyHz: severe.frequencyHz, amplitudePx: severe.amplitudePx });
    this.engine.onSample((s) => {
      this.task.sample(s);
      this.timeRest(s);
    });
    new ResizeObserver(() => this.layout()).observe(this.stage);
    this.layout();
    this.buildPresets();
    this.listenForAutoClick();
    this.listen();
    this.restart(false);
  }

  /** Advances to `now` and draws. */
  frame(now: number): void {
    if (this.visitor && this.leftAt !== null && now - this.leftAt > HAND_BACK_MS && !this.reducedMotion) this.restart(false);
    if (!this.visitor && !this.reducedMotion) this.moveScriptedHand(now);
    this.engine.advanceTo(now);
    if (this.leaving && now >= this.leaving.at) this.relocate();
    this.draw(now);
  }

  /** Keeps the scripted reach in step after the page was paused or hidden. */
  resume(now: number): void {
    this.from = { ...this.hand };
    this.legStart = now;
  }

  private restart(visitor: boolean): void {
    this.visitor = visitor;
    this.leftAt = null;
    this.task.reset();
    this.showState();
    this.note.textContent = this.instruction(visitor);
    if (!visitor) {
      this.engine.jumpTo(this.stage.clientWidth / 2, this.stage.clientHeight / 2);
      this.hand = { x: this.stage.clientWidth / 2, y: this.stage.clientHeight / 2 };
      this.resume(performance.now());
    }
  }

  private instruction(visitor: boolean): string {
    const canTry = matchMedia('(any-hover: hover)').matches;
    if (visitor && canTry && this.autoClick) return `Click the button, or rest the teal pointer on it for ${AUTO_CLICK_S} seconds.`;
    if (visitor) return 'Both pointers follow your hand. Only the teal one is steadied.';
    if (this.reducedMotion) return canTry ? 'Move your pointer here to try it.' : 'Each tap gets a simulated shake.';
    return canTry ? 'A scripted hand is moving. Move your pointer here to take over.' : 'A scripted hand with a simulated tremor. Tap to take over.';
  }

  private layout(): void {
    this.task.setTargets(
      this.targets.map((el) => ({
        x: el.offsetLeft - el.offsetWidth / 2,
        y: el.offsetTop - el.offsetHeight / 2,
        w: el.offsetWidth,
        h: el.offsetHeight,
        label: el.textContent ?? '',
        done: '',
      })),
    );
    this.pointHint();
  }

  private moveScriptedHand(now: number): void {
    const goal = this.targets[this.task.active];
    const u = Math.min(1, (now - this.legStart) / MOVE_MS);
    const k = reach(u);
    this.hand = {
      x: this.from.x + k * (goal.offsetLeft - this.from.x),
      y: this.from.y + k * (goal.offsetTop - this.from.y),
    };
    this.engine.move(now, this.hand.x, this.hand.y);
    if (now - this.legStart >= MOVE_MS + REST_MS) {
      this.press();
      this.resume(now);
    }
  }

  private press(): void {
    if (this.leaving) this.relocate();
    if (this.visitor) this.visitorClicks++;
    const index = this.task.active;
    this.task.press(this.engine.current);
    this.dwell.cancel(this.engine.current);
    this.targets[index].classList.toggle('hit', this.task.marks.filtered!.hit);
    this.leaving = { index, at: performance.now() + STAY_MS };
    this.showState();
  }

  /** Presses the lit button once a visitor's steadied pointer has rested on it. */
  private timeRest(s: EngineSample): void {
    if (!this.visitor || this.leftAt !== null || !this.autoClick) return;
    const lit = this.targets[this.task.active];
    const onButton = Math.abs(s.x - lit.offsetLeft) <= lit.offsetWidth / 2 && Math.abs(s.y - lit.offsetTop) <= lit.offsetHeight / 2;
    if (this.dwell.advance(s, 1 / SAMPLE_RATE, onButton)) this.press();
  }

  private listenForAutoClick(): void {
    for (const input of document.querySelectorAll<HTMLInputElement>('#auto-click input'))
      input.addEventListener('change', () => {
        this.autoClick = input.value === 'on';
        this.dwell.cancel(this.engine.current);
        this.note.textContent = this.instruction(this.visitor);
      });
  }

  /** Moves the pressed button to a new place, well away from the others. */
  private relocate(): void {
    const el = this.targets[this.leaving!.index];
    this.leaving = null;
    const { clientWidth: w, clientHeight: h } = this.stage;
    const marginX = Math.max(el.offsetWidth / 2, 72) + 8;
    const marginY = el.offsetHeight / 2 + 12;
    const others = this.targets.filter((t) => t !== el).map((t) => ({ x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth }));
    const taken = [...others, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth }];
    let best = { x: w / 2, y: h / 2 };
    let bestRoom = -1;
    for (let i = 0; i < 24; i++) {
      const p = { x: marginX + Math.random() * (w - 2 * marginX), y: marginY + Math.random() * (h - marginY - NOTE_ROOM) };
      // In button sizes: below 1, the two would touch.
      const room = Math.min(
        ...taken.map((t) => Math.max(Math.abs(p.x - t.x) / ((el.offsetWidth + t.w) / 2 + 12), Math.abs(p.y - t.y) / (el.offsetHeight + 12))),
      );
      if (room > bestRoom) [best, bestRoom] = [p, room];
    }
    el.style.setProperty('--x', `${(100 * best.x) / w}%`);
    el.style.setProperty('--y', `${(100 * best.y) / h}%`);
    el.classList.remove('hit', 'moved');
    void el.offsetWidth; // restarts the fade
    el.classList.add('moved');
    this.layout();
  }

  /** Puts the arrow above the lit button, or below it when there is no room or a button is in the way. */
  private pointHint(): void {
    this.hint.hidden = this.visitorClicks >= HINT_CLICKS;
    if (this.hint.hidden) return;
    const el = this.targets[this.task.active];
    const blocked = this.targets.some((t) => {
      const up = el.offsetTop - t.offsetTop;
      return t !== el && up > 0 && up < HINT_ROOM + 14 && Math.abs(t.offsetLeft - el.offsetLeft) < 130;
    });
    const roomAbove = el.offsetTop - el.offsetHeight / 2 >= HINT_ROOM;
    const roomBelow = el.offsetTop + HINT_ROOM + 14 <= this.stage.clientHeight - 44;
    this.hint.classList.toggle('below', !roomAbove || (blocked && roomBelow));
    this.hint.style.left = `${el.offsetLeft}px`;
    this.hint.style.top = `${el.offsetTop}px`;
    const verb = matchMedia('(any-hover: hover)').matches ? 'clicking' : 'tapping';
    this.hint.firstElementChild!.textContent = this.visitor && this.visitorClicks > 0 ? 'Now this one' : `Try ${verb} here`;
  }

  private showState(): void {
    this.targets.forEach((el, i) => el.classList.toggle('lit', i === this.task.active));
    for (const side of SIDES) {
      const { hits, presses } = this.task.score(side);
      this.scores[side].textContent = presses ? `${hits} of ${presses} hit` : 'No clicks yet';
    }
    this.pointHint();
  }

  private buildPresets(): void {
    const box = document.querySelector<HTMLElement>('#presets')!;
    for (const p of TREMOR_PRESETS) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      const text = document.createElement('span');
      input.type = 'radio';
      input.name = 'preset';
      input.checked = p.id === this.engine.tremor.preset;
      text.textContent = p.id === 'severe' ? 'Severe' : p.label;
      input.addEventListener('change', () => {
        this.engine.setTremor({ preset: p.id, frequencyHz: p.frequencyHz, amplitudePx: p.amplitudePx });
        this.task.reset();
        this.showState();
        this.resume(performance.now());
      });
      label.append(input, text);
      box.append(label);
    }
  }

  private listen(): void {
    const { stage, engine } = this;
    let inside = false;
    const at = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const enter = (e: PointerEvent) => {
      if (inside) return;
      inside = true;
      this.leftAt = null;
      if (!this.visitor) this.restart(true);
      const p = at(e);
      engine.jumpTo(p.x, p.y);
      this.dwell.cancel(engine.current);
    };
    const move = (event: Event) => {
      const e = event as PointerEvent;
      if (!e.isPrimary || e.pointerType === 'touch') return;
      enter(e);
      const batch = e.getCoalescedEvents?.() ?? [];
      for (const c of batch.length ? batch : [e]) {
        const p = at(c);
        engine.move(c.timeStamp, p.x, p.y);
      }
    };
    const leave = () => {
      inside = false;
      this.leftAt = performance.now();
      this.dwell.cancel(engine.current);
    };

    // Chrome reports pointerrawupdate in the top page's coordinates inside an iframe.
    if (window === window.top) stage.addEventListener('pointerrawupdate', move);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerleave', leave);
    stage.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      if (e.pointerType === 'touch') return;
      enter(e);
      engine.advanceTo(performance.now());
      this.press();
    });
    // A finger has no hover, so each tap places both pointers there and presses.
    stage.addEventListener('click', (e) => {
      if ((e as PointerEvent).pointerType !== 'touch') return;
      if (!this.visitor) this.restart(true);
      const p = at(e as PointerEvent);
      engine.jumpTo(p.x, p.y);
      this.press();
      this.leftAt = performance.now();
    });
  }

  private draw(now: number): void {
    const { ctx } = prepare(this.canvas);
    const { trail, current } = this.engine;
    this.trail(ctx, trail, (s) => [s.rawX, s.rawY], color.raw, 2);
    this.trail(ctx, trail, (s) => [s.x, s.y], color.steady, 4);
    for (const side of SIDES) this.mark(ctx, side, now);
    this.ring(ctx, current.x, current.y, this.dwell.progress);
    this.cursor(ctx, current.rawX, current.rawY, color.raw);
    this.cursor(ctx, current.x, current.y, color.steady);
  }

  private trail(
    ctx: CanvasRenderingContext2D,
    trail: readonly EngineSample[],
    at: (s: EngineSample) => [number, number],
    stroke: string,
    width: number,
  ): void {
    const chunks = 12;
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    // Flat ends: round ones would overlap and show as dots along the fading line.
    ctx.lineCap = 'butt';
    for (let c = 0; c < chunks; c++) {
      const start = Math.floor((c * trail.length) / chunks);
      const end = Math.min(trail.length - 1, Math.floor(((c + 1) * trail.length) / chunks));
      ctx.globalAlpha = 0.85 * ((c + 1) / chunks) ** 1.4;
      ctx.beginPath();
      for (let i = start; i <= end; i++) ctx.lineTo(...at(trail[i]));
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Where the last press landed: a ring on target, a cross off it. */
  private mark(ctx: CanvasRenderingContext2D, side: Side, now: number): void {
    const m = this.task.marks[side];
    if (!m) return;
    const age = (now - m.t) / MARK_MS;
    if (age > 1) return;
    ctx.save();
    ctx.globalAlpha = 1 - age * age;
    ctx.lineWidth = 4;
    ctx.strokeStyle = m.hit ? (side === 'raw' ? color.raw : color.steady) : color.miss;
    ctx.beginPath();
    if (m.hit) ctx.arc(m.x, m.y, 14 + 14 * age, 0, 2 * Math.PI);
    else {
      ctx.moveTo(m.x - 10, m.y - 10);
      ctx.lineTo(m.x + 10, m.y + 10);
      ctx.moveTo(m.x + 10, m.y - 10);
      ctx.lineTo(m.x - 10, m.y + 10);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Fills around the steadied pointer before an automatic click. */
  private ring(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number): void {
    if (progress <= 0) return;
    const start = -Math.PI / 2;
    ctx.save();
    ctx.lineCap = 'butt';
    for (const [stroke, width, turn] of [[color.edge, 10, 1], [color.steady, 6, progress]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 25, start, start + 2 * Math.PI * turn);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.restore();
  }

  private cursor(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string): void {
    const outline = [[0, 0], [0, 21], [5.2, 16.4], [8.8, 24.4], [12.6, 22.7], [9.1, 14.9], [16, 14.9]];
    ctx.beginPath();
    for (const [dx, dy] of outline) ctx.lineTo(x + dx * 1.25, y + dy * 1.25);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color.edge;
    ctx.stroke();
  }
}
