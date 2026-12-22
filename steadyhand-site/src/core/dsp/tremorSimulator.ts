/**
 * Synthetic tremor, added to the raw pointer stream before anything else sees it.
 *
 * Real tremor is close to, but not exactly, a sine wave: its rate wanders by a few
 * tenths of a hertz, its strength waxes and wanes, it carries a second harmonic, and it
 * traces a slowly turning ellipse. All of that comes from a seeded generator, so a given
 * seed always produces the same tremor.
 */

export type PresetId = 'off' | 'parkinsonian' | 'essential' | 'severe' | 'custom';

export interface TremorSettings {
  preset: PresetId;
  frequencyHz: number;
  /** Peak displacement along the main axis, px. */
  amplitudePx: number;
}

export interface TremorPreset {
  id: Exclude<PresetId, 'custom'>;
  label: string;
  range: string;
  frequencyHz: number;
  amplitudePx: number;
}

export const TREMOR_PRESETS: readonly TremorPreset[] = [
  { id: 'off', label: 'Off', range: 'your own hand', frequencyHz: 5, amplitudePx: 0 },
  { id: 'parkinsonian', label: 'Parkinsonian', range: '4–6 Hz', frequencyHz: 5, amplitudePx: 32 },
  { id: 'essential', label: 'Essential', range: '6–10 Hz', frequencyHz: 8, amplitudePx: 22 },
  { id: 'severe', label: 'Severe action', range: '5–8 Hz', frequencyHz: 6.5, amplitudePx: 48 },
];

export const FREQUENCY_RANGE = { min: 3, max: 12, step: 0.1 } as const;
export const AMPLITUDE_RANGE = { min: 0, max: 60, step: 1 } as const;

/** Mulberry32: small, fast, seedable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mean-reverting random walk with unit long-run variance. */
class Wander {
  private value = 0;
  private readonly keep: number;
  private readonly kick: number;

  constructor(
    private readonly gaussian: () => number,
    dt: number,
    timeConstantS: number,
  ) {
    this.keep = Math.exp(-dt / timeConstantS);
    this.kick = Math.sqrt(1 - this.keep * this.keep);
  }

  next(): number {
    this.value = this.value * this.keep + this.kick * this.gaussian();
    return Math.max(-2.5, Math.min(2.5, this.value));
  }
}

export class TremorSimulator {
  private phase = 0;
  private angle = 0.6;
  private readonly dt: number;
  private readonly frequencyWander: Wander;
  private readonly amplitudeWander: Wander;
  private readonly angleWander: Wander;
  private readonly out = { x: 0, y: 0 };

  constructor(sampleRate: number, seed = 20261226) {
    this.dt = 1 / sampleRate;
    const random = seededRandom(seed);
    const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    this.frequencyWander = new Wander(gaussian, this.dt, 1.5);
    this.amplitudeWander = new Wander(gaussian, this.dt, 0.8);
    this.angleWander = new Wander(gaussian, this.dt, 2);
  }

  /** Displacement for the next sample. */
  next(settings: TremorSettings): { x: number; y: number } {
    const { dt } = this;
    const hz = settings.frequencyHz * (1 + 0.025 * this.frequencyWander.next());
    const gain = settings.amplitudePx * (1 + 0.14 * this.amplitudeWander.next());
    this.angle += 0.5 * this.angleWander.next() * dt;
    this.phase = (this.phase + 2 * Math.PI * hz * dt) % (2 * Math.PI);

    const major = gain * (Math.sin(this.phase) + 0.12 * Math.sin(2 * this.phase + 0.7));
    const minor = gain * 0.35 * Math.sin(this.phase + 1.2);
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    this.out.x = major * c - minor * s;
    this.out.y = major * s + minor * c;
    return this.out;
  }
}
