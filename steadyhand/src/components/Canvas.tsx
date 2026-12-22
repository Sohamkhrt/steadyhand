import { useEffect, useRef } from 'react';
import type { SteadyEngine } from '../engine/steadyEngine';
import { readPalette, type Palette } from './theme';

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number, palette: Palette) => void;

interface CanvasProps {
  engine: SteadyEngine;
  draw: Draw;
  className?: string;
  label?: string;
}

/** A canvas that fills its box, stays sharp on high-density screens, and redraws every frame. */
export function Canvas({ engine, draw, className, label }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
    });
    observer.observe(canvas);
    const palette = readPalette(canvas);
    const stop = engine.onFrame(() => {
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      latest.current(ctx, width, height, palette);
    });
    return () => {
      stop();
      observer.disconnect();
    };
  }, [engine]);

  return <canvas ref={ref} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
