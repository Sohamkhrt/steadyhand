import { saveSettings } from './settings';

/** Seconds of rest before a click. The same choices as the Windows app. */
const TIMES = [0, 1, 1.5, 2, 3];

/**
 * Fills a fieldset with one button per choice. Buttons, not a menu, because auto-click
 * itself cannot open a menu, and it must be able to turn itself off.
 */
export function autoClickChoices(fieldset: HTMLElement): (seconds: number) => void {
  const inputs = TIMES.map((seconds) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'auto-click';
    input.value = String(seconds);
    input.addEventListener('change', () => void saveSettings({ autoClick: seconds }));
    label.append(input, seconds === 0 ? 'Off' : `${seconds} s`);
    fieldset.append(label);
    return input;
  });
  return (seconds) => {
    for (const input of inputs) input.checked = Number(input.value) === seconds;
  };
}
