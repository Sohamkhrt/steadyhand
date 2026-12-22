/**
 * Adaptive Kalman filter that separates intended movement from tremor.
 *
 * Each axis has a four-element state:
 *   [ position, velocity, tremor, tremor quadrature ]
 * The first pair is a constant-velocity model of the intended path. The second pair
 * is a damped oscillator rotating at the current tremor frequency. The measurement is
 * what the pointer reports: position + tremor + noise. Because the shake has its own
 * place in the model, the filter does not have to buy smoothness with a long delay
 * the way a plain low-pass filter does.
 *
 * x and y share a model, so they share one covariance matrix and one gain.
 */

const N = 4;

export interface KalmanTuning {
  /** Process noise Q: standard deviation of intended acceleration, px/s^2. Higher follows faster. */
  q: number;
  /** Measurement noise R: variance of the pointer reading, px^2. Higher trusts the model more. */
  r: number;
}

export interface KalmanOutput {
  x: number;
  y: number;
}

export class TremorKalman {
  private readonly dt: number;
  private readonly sx = new Float64Array(N);
  private readonly sy = new Float64Array(N);
  private readonly P = new Float64Array(N * N);
  private readonly F = new Float64Array(N * N);
  private readonly tmp = new Float64Array(N * N);
  private readonly K = new Float64Array(N);
  private readonly out: KalmanOutput = { x: 0, y: 0 };

  private tuning: KalmanTuning;
  private tremorVariance = 1;
  private nis = 1;
  private scale = 1;

  /** Oscillator memory: how long the model expects a tremor to keep its phase, in seconds. */
  private static readonly COHERENCE_S = 0.6;
  /** Smoothing time for the innovation statistic that drives adaptation. */
  private static readonly ADAPT_S = 0.06;
  private static readonly MAX_SCALE = 40;

  constructor(sampleRate: number, tuning: KalmanTuning, tremorHz: number) {
    this.dt = 1 / sampleRate;
    this.tuning = tuning;
    this.setTremor(tremorHz, 1);
    this.reset(0, 0);
  }

  setTuning(tuning: KalmanTuning): void {
    this.tuning = tuning;
  }

  /** Re-centres the oscillator on the measured tremor. `variance` is per axis, px^2. */
  setTremor(hz: number, variance: number): void {
    const { dt, F } = this;
    const damping = Math.exp(-dt / TremorKalman.COHERENCE_S);
    const c = damping * Math.cos(2 * Math.PI * hz * dt);
    const s = damping * Math.sin(2 * Math.PI * hz * dt);
    F.fill(0);
    F[0] = 1;
    F[1] = dt;
    F[5] = 1;
    F[10] = c;
    F[11] = -s;
    F[14] = s;
    F[15] = c;
    this.tremorVariance = Math.max(variance, 0.05);
  }

  /** Current multiplier on Q. Rises when the hand moves faster than the model expects. */
  get adaptation(): number {
    return this.scale;
  }

  reset(x: number, y: number): void {
    this.sx.fill(0);
    this.sy.fill(0);
    this.sx[0] = x;
    this.sy[0] = y;
    this.P.fill(0);
    this.P[0] = 25;
    this.P[5] = 1e4;
    this.P[10] = 25;
    this.P[15] = 25;
    this.nis = 1;
    this.scale = 1;
  }

  update(zx: number, zy: number): KalmanOutput {
    this.predictState(this.sx);
    this.predictState(this.sy);
    this.predictCovariance();

    const { P, K, sx, sy, dt } = this;
    // H = [1 0 1 0]
    const s = P[0] + P[2] + P[8] + P[10] + this.tuning.r;
    for (let i = 0; i < N; i++) K[i] = (P[i * N] + P[i * N + 2]) / s;

    const ex = zx - (sx[0] + sx[2]);
    const ey = zy - (sy[0] + sy[2]);
    for (let i = 0; i < N; i++) {
      sx[i] += K[i] * ex;
      sy[i] += K[i] * ey;
    }

    // P = P - K * (H P), then symmetrise to stop round-off drift.
    const h0 = P[0] + P[8];
    const h1 = P[1] + P[9];
    const h2 = P[2] + P[10];
    const h3 = P[3] + P[11];
    for (let i = 0; i < N; i++) {
      P[i * N] -= K[i] * h0;
      P[i * N + 1] -= K[i] * h1;
      P[i * N + 2] -= K[i] * h2;
      P[i * N + 3] -= K[i] * h3;
    }
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const m = 0.5 * (P[i * N + j] + P[j * N + i]);
        P[i * N + j] = m;
        P[j * N + i] = m;
      }
    }

    // Innovation-based adaptation: the normalised squared error averages 1 when the
    // model fits. A sustained excess means a deliberate fast move, so open up Q.
    const a = 1 - Math.exp(-dt / TremorKalman.ADAPT_S);
    this.nis += a * ((ex * ex + ey * ey) / (2 * s) - this.nis);
    this.scale = Math.min(TremorKalman.MAX_SCALE, Math.max(1, this.nis));

    this.out.x = sx[0];
    this.out.y = sy[0];
    return this.out;
  }

  private predictState(s: Float64Array): void {
    const { F, dt } = this;
    s[0] += s[1] * dt;
    const a = F[10] * s[2] + F[11] * s[3];
    s[3] = F[14] * s[2] + F[15] * s[3];
    s[2] = a;
  }

  private predictCovariance(): void {
    const { P, F, tmp, dt } = this;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let sum = 0;
        for (let k = 0; k < N; k++) sum += F[i * N + k] * P[k * N + j];
        tmp[i * N + j] = sum;
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let sum = 0;
        for (let k = 0; k < N; k++) sum += tmp[i * N + k] * F[j * N + k];
        P[i * N + j] = sum;
      }
    }

    // White acceleration held over one step, scaled by the adaptation factor.
    const accel = this.tuning.q * this.tuning.q * this.scale;
    const dt2 = dt * dt;
    P[0] += (accel * dt2 * dt2) / 4;
    P[1] += (accel * dt2 * dt) / 2;
    P[4] += (accel * dt2 * dt) / 2;
    P[5] += accel * dt2;

    // Oscillator noise that holds its long-run variance at the measured tremor variance.
    const drive = this.tremorVariance * (1 - Math.exp((-2 * dt) / TremorKalman.COHERENCE_S));
    P[10] += drive;
    P[15] += drive;
  }
}
