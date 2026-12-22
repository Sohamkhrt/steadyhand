const DASH = '–';

export const hz = (v: number | null) => (v === null ? DASH : `${v.toFixed(1)} Hz`);
export const px = (v: number | null) => (v === null ? DASH : `${v.toFixed(1)} px`);
export const percent = (v: number | null) => (v === null ? DASH : `${Math.round(v)}%`);
export const times = (v: number | null) => (v === null ? DASH : `${v.toFixed(2)}×`);
export const seconds = (ms: number | null) => (ms === null ? DASH : `${(ms / 1000).toFixed(2)} s`);
