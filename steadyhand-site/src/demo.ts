import { color, prepare } from './canvas';
import { TREMOR_PRESETS } from './core/dsp/tremorSimulator';
import { SteadyEngine, type EngineSample } from './core/engine/steadyEngine';
import { SIDES, TargetTask, type Side } from './core/engine/targetTask';

const MOVE_MS = 1100;
const REST_MS = 550;
/** How long the pointer stays with a visitor who stops using the demo. */
const HAND_BACK_MS = 4000;
const MARK_MS = 900;

/** Smooth start and stop, the usual shape of a deliberate reach. */
const reach = (u: number) => u * u * u * (10 + u * (6 * u - 15));

/**
 * The hero demo. One hand path plus a simulated tremor runs through the same filter the
 * products use, and every press is judged at both pointers. Until a visitor moves over the
 * stage, a scripted hand reaches for the buttons in turn. Only the hand is scripted: the
 * tremor, the steadied path and the scores are computed.
 */
export class HeroDemo {
  readonly engine = new SteadyEngine();
  private readonly task = new TargetTask();
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#stage-canvas')!;
  private readonly stage = document.querySelector<HTMLElement>('#stage')!;
  private readonly note = document.querySelector<HTMLElement>('#stage-note')!;
  private readonly targets = [...this.stage.querySelectorAll<HTMLElement>('.target')];
  private readonly scores: Record<Side, HTMLElement> = {
    raw: document.querySelector<HTMLElement>('#score-raw')!,
    filtered: document.querySelector<HTMLElement>('#score-steady')!,
  };

  private visitor = false;
  private leftAt: number | null = null;
  private from = { x: 0, y: 0 };
  private legStart = 0;
  private hand = { x: 0, y: 0 };

  constructor(private readonly reducedMotion: boolean) {
    // Opens on the strongest preset, where the difference is easiest to see.
    const severe = TREMOR_PRESETS[3];
    this.engine.setTremor({ preset: severe.id, frequencyHz: severe.frequencyHz, amplitudePx: severe.amplitudePx });
    this.engine.onSample((s) => this.task.sample(s));
    new ResizeObserver(() => this.layout()).observe(this.stage);
    this.layout();
    this.buildPresets();
    this.listen();
    this.restart(false);
  }

  /** Advances to `now` and draws. */
  frame(now: number): void {
    if (this.visitor && this.leftAt !== null && now - this.leftAt > HAND_BACK_MS && !this.reducedMotion) this.restart(false);
    if (!this.visitor && !this.reducedMotion) this.moveScriptedHand(now);
    this.engine.advanceTo(now);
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
    if (visitor) return 'Click the lit button. Both pointers follow your hand.';
    const canTry = matchMedia('(any-hover: hover)').matches;
    if (this.reducedMotion) return canTry ? 'Move your pointer here to try it.' : 'Try this on a computer with a mouse.';
    return canTry ? 'A scripted hand is moving. Move your pointer here to take over.' : 'A scripted hand with a simulated tremor.';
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
    this.task.press(this.engine.current);
    this.showState();
  }

  private showState(): void {
    this.targets.forEach((el, i) => el.classList.toggle('lit', i === this.task.active));
    for (const side of SIDES) {
      const { hits, presses } = this.task.score(side);
      this.scores[side].textContent = presses ? `${hits} of ${presses} hit` : 'No clicks yet';
    }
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
  }

  private draw(now: number): void {
    const { ctx } = prepare(this.canvas);
    const { trail, current } = this.engine;
    this.trail(ctx, trail, (s) => [s.rawX, s.rawY], color.raw, 2);
    this.trail(ctx, trail, (s) => [s.x, s.y], color.steady, 4);
    for (const side of SIDES) this.mark(ctx, side, now);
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
