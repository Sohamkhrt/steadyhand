import type { Analysis } from '../core/dsp/pipeline';

export interface Reading {
  headline: string;
  detail: string;
}

/** Puts the live measurement into words. Every number comes from the FFT of the removed movement. */
export function describe(analysis: Analysis | null, touched: boolean): Reading {
  if (!touched || !analysis) return { headline: 'Move your pointer here', detail: 'It measures any tremor as you move.' };
  if (analysis.peakHz === null) return { headline: 'No tremor detected', detail: 'Your pointer passes through almost directly.' };
  const removed = analysis.suppression === null ? '' : `, ${Math.round(analysis.suppression)}% removed`;
  return {
    headline: `${analysis.peakHz.toFixed(1)} Hz tremor`,
    detail: `${analysis.tremorRms.toFixed(0)} px in size${removed}`,
  };
}
