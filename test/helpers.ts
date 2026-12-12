import { afterEach } from 'vitest';
import { type Panel, type PanelOptions, panel } from '../src/index.ts';

const panels: Panel[] = [];

/** Creates a panel that is disposed after the current test. */
export function makePanel(options?: PanelOptions): Panel {
  const p = panel(options);
  panels.push(p);
  return p;
}

afterEach(() => {
  for (const p of panels.splice(0)) p.dispose();
  for (const el of document.querySelectorAll('[data-test-node]')) el.remove();
  document.body.replaceChildren();
});

/** Resolves on the next animation frame. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function frames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await nextFrame();
}

/** Finds an element inside a panel's shadow root, failing the test when missing. */
export function q<E extends Element = HTMLElement>(root: ParentNode, selector: string): E {
  const el = root.querySelector<E>(selector);
  if (!el) throw new Error(`no element for ${selector}`);
  return el;
}

export function input(root: ParentNode, selector = 'input'): HTMLInputElement {
  return q<HTMLInputElement>(root, selector);
}

/** Sets a form field's value and dispatches an event, as a native widget would. */
export function setAndFire(
  el: HTMLInputElement | HTMLSelectElement,
  value: string,
  type: string,
): void {
  el.value = value;
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

/** Dispatches a synthetic pointer event (pointer input only; keys go through userEvent). */
export function pointer(
  el: Element,
  type: string,
  clientX: number,
  clientY: number,
  extra: PointerEventInit = {},
): void {
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX,
      clientY,
      ...extra,
    }),
  );
}
