import { userEvent } from 'vitest/browser';
import { q, setAndFire } from './helpers.ts';

/** Types `value` into a color control's text field and presses Enter. */
export async function typeColor(row: HTMLElement, value: string): Promise<HTMLInputElement> {
  const field = q<HTMLInputElement>(row, 'input[type=text]');
  field.focus();
  field.select();
  await userEvent.keyboard(`${value}{Enter}`);
  return field;
}

/** Opens the picker below a color row and returns its section. */
export function openPicker(row: HTMLElement): HTMLElement {
  q<HTMLButtonElement>(row, '.rg-swatch').click();
  return q(row, '.rg-picker');
}

export function slider(section: HTMLElement, label: string): HTMLInputElement {
  return q<HTMLInputElement>(section, `input[aria-label=${label}]`);
}

/** Moves a picker slider as a user drag would: input, then change. */
export function slide(section: HTMLElement, label: string, value: number): void {
  const el = slider(section, label);
  setAndFire(el, String(value), 'input');
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
