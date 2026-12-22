/** Fixed-size history of planar samples. Oldest values are overwritten. */
export class PlanarRing {
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private head = 0;
  private count = 0;

  constructor(readonly capacity: number) {
    this.xs = new Float64Array(capacity);
    this.ys = new Float64Array(capacity);
  }

  get length(): number {
    return this.count;
  }

  push(x: number, y: number): void {
    this.xs[this.head] = x;
    this.ys[this.head] = y;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  /** The latest `n` samples in time order. */
  latest(n = this.count): { x: Float64Array; y: Float64Array } {
    const m = Math.min(n, this.count);
    const x = new Float64Array(m);
    const y = new Float64Array(m);
    let i = (this.head - m + this.capacity) % this.capacity;
    for (let k = 0; k < m; k++) {
      x[k] = this.xs[i];
      y[k] = this.ys[i];
      i = (i + 1) % this.capacity;
    }
    return { x, y };
  }
}
