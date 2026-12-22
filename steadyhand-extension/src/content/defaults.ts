/**
 * Browsers skip their built-in reaction to a press when a script sends the event:
 * focusing, placing the caret, opening a menu, dragging a slider. These functions do it.
 */
import { ancestry, isRange, isTextField } from './targets';
import type { Point } from './dispatch';

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';

export function pressDefault(target: Element, at: Point): void {
  const path = ancestry(target);
  const label = path.find((e) => e instanceof HTMLLabelElement);
  // A label's own click moves focus to its field.
  if (!label) {
    const focusable = path.find((e): e is HTMLElement => e instanceof HTMLElement && e.matches(FOCUSABLE));
    if (focusable) focusable.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  const select = path.find((e) => e instanceof HTMLSelectElement);
  if (select && !select.multiple && select.size <= 1) {
    try {
      select.showPicker();
    } catch {
      // The browser refused to open the menu. The field has focus, so the keyboard still works.
    }
    return;
  }
  placeCaret(path, at);
}

/** Puts the text cursor at a point, if there is text to edit there. */
export function placeCaret(path: Element[], at: Point): void {
  const field = path.find(isTextField);
  const editable = path.find((e) => e instanceof HTMLElement && e.isContentEditable);
  if (!field && !editable) return;
  const caret = document.caretPositionFromPoint?.(at.x, at.y);
  if (!caret) return;
  if (field) {
    if (caret.offsetNode !== field) return;
    try {
      field.setSelectionRange(caret.offset, caret.offset);
    } catch {
      // number and email fields have no selection API
    }
  } else {
    getSelection()?.collapse(caret.offsetNode, caret.offset);
  }
}

/** Follows a slider drag along the steadied path. */
export class RangeDrag {
  private readonly startValue: string;

  constructor(private readonly input: HTMLInputElement) {
    this.startValue = input.value;
  }

  static for(control: Element | null): RangeDrag | null {
    return isRange(control) && getComputedStyle(control).writingMode === 'horizontal-tb' ? new RangeDrag(control) : null;
  }

  moveTo(x: number): void {
    const { input } = this;
    const r = input.getBoundingClientRect();
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    // The thumb's centre stops half a thumb (8 px) short of each end.
    let u = Math.max(0, Math.min(1, (x - r.left - 8) / Math.max(1, r.width - 16)));
    if (getComputedStyle(input).direction === 'rtl') u = 1 - u;
    const before = input.value;
    input.value = String(min + u * (max - min)); // the browser rounds to the slider's step
    if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }

  end(): void {
    if (this.input.value !== this.startValue) this.input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
