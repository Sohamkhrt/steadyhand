import { useEffect, type RefObject } from 'react';
import type { SteadyEngine } from './steadyEngine';

interface StageHandlers {
  onPress?: () => void;
  onRelease?: (kind: { pointerType: string }) => void;
}

/**
 * Feeds a stage element's pointer input into the engine.
 *
 * Uses `pointerrawupdate` where the browser has it (full device rate, not limited to
 * display frames) and coalesced `pointermove` events everywhere. Both carry timestamps on
 * the performance.now() clock, and the engine drops duplicates.
 */
export function useStagePointer(ref: RefObject<HTMLElement | null>, engine: SteadyEngine, handlers: RefObject<StageHandlers>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inside = false;
    let activePointer: number | null = null;

    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left - el.clientLeft, y: e.clientY - r.top - el.clientTop };
    };

    const move = (event: Event) => {
      const e = event as PointerEvent;
      if (!e.isPrimary) return;
      if (!inside) {
        inside = true;
        const p = local(e);
        engine.jumpTo(p.x, p.y);
      }
      const batch = e.getCoalescedEvents?.() ?? [];
      for (const c of batch.length ? batch : [e]) {
        const p = local(c);
        engine.move(c.timeStamp, p.x, p.y);
      }
    };

    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      const p = local(e);
      if (!inside || e.pointerType === 'touch') {
        inside = true;
        engine.jumpTo(p.x, p.y);
        engine.touched = true;
      }
      engine.move(e.timeStamp, p.x, p.y);
      activePointer = e.pointerId;
      el.setPointerCapture(e.pointerId);
      engine.advanceTo(performance.now());
      handlers.current?.onPress?.();
      engine.notify();
    };

    const up = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      engine.advanceTo(performance.now());
      handlers.current?.onRelease?.({ pointerType: e.pointerType });
      engine.notify();
    };

    const leave = () => {
      inside = false;
    };

    // Chrome reports pointerrawupdate positions in the top page's coordinates inside an
    // iframe, so embedded pages rely on coalesced pointermove events alone.
    if (window === window.top) el.addEventListener('pointerrawupdate', move);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerrawupdate', move);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
    };
  }, [ref, engine, handlers]);
}
