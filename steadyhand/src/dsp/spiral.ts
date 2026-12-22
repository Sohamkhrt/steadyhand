/** Geometry of the three-turn Archimedes spiral, r = b * theta, traced from the centre outward. */

export const TURNS = 3;
export const MAX_THETA = TURNS * 2 * Math.PI;

export interface Point {
  x: number;
  y: number;
}

export class SpiralTemplate {
  /** Radius gained per radian, px. */
  readonly b: number;

  constructor(
    readonly center: Point,
    readonly radius: number,
  ) {
    this.b = radius / MAX_THETA;
  }

  pointAt(theta: number): Point {
    const r = this.b * theta;
    return { x: this.center.x + r * Math.cos(theta), y: this.center.y + r * Math.sin(theta) };
  }

  /** Exact arc length from the centre to `theta`. */
  arcLength(theta: number): number {
    const root = Math.sqrt(1 + theta * theta);
    return (this.b / 2) * (theta * root + Math.asinh(theta));
  }

  polyline(steps = 540): Point[] {
    return Array.from({ length: steps + 1 }, (_, i) => this.pointAt((MAX_THETA * i) / steps));
  }

  /**
   * Position along the spiral of the arm nearest to a point, and the radial distance
   * from it. Distances cannot exceed half the gap between arms by construction, so a
   * very large tremor is under-reported here rather than over-reported.
   */
  nearest(p: Point): { theta: number; deviation: number } {
    const dx = p.x - this.center.x;
    const dy = p.y - this.center.y;
    const r = Math.hypot(dx, dy);
    let phi = Math.atan2(dy, dx);
    if (phi < 0) phi += 2 * Math.PI;
    const arm = Math.max(0, Math.min(TURNS - 1, Math.round((r / this.b - phi) / (2 * Math.PI))));
    const theta = phi + arm * 2 * Math.PI;
    const deviation = r - this.b * theta;
    // The spiral starts at the centre, so resting there is on the spiral at any angle.
    return r < Math.abs(deviation) ? { theta: 0, deviation: r } : { theta, deviation };
  }
}

/** Follows how far along the spiral the tracer has come. Jumps between arms are ignored. */
export class SpiralProgress {
  private reached = 0;

  constructor(private readonly template: SpiralTemplate) {}

  get theta(): number {
    return this.reached;
  }

  get complete(): boolean {
    return this.reached >= MAX_THETA - 0.25;
  }

  update(p: Point): void {
    const { theta } = this.template.nearest(p);
    if (theta <= this.reached) return;
    // Near the centre a small slip skips a large angle, so distance along the arm counts too.
    const gap = this.template.arcLength(theta) - this.template.arcLength(this.reached);
    if (theta - this.reached < 1.2 || gap < 0.35 * this.template.radius) this.reached = theta;
  }
}
