import { afterEach, describe, expect, test, vi } from 'vitest';
import { actions, checkbox, folder, number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const buttons = (el: HTMLElement) => [...el.querySelectorAll('button')] as HTMLButtonElement[];

describe('actions', () => {
  test('sits at the bottom of the panel, after controls added later', () => {
    const p = makePanel();
    const a = actions(p);
    number(p, { v: 1 }, 'v');
    const panelEl = q(p.root, '.rg-panel');
    expect(panelEl.lastElementChild).toBe(a.element);
  });

  test('is disabled until something changes, and counts changes', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const a = checkbox(f, { a: false }, 'a');
    const b = checkbox(p, { b: false }, 'b');
    const bar = actions(p);
    const [copy, reset] = buttons(bar.element);
    expect(copy?.disabled).toBe(true);
    expect(reset?.disabled).toBe(true);
    q<HTMLInputElement>(a.element, 'input').click();
    expect(copy?.textContent).toBe('Copy 1 change');
    expect(reset?.disabled).toBe(false);
    q<HTMLInputElement>(b.element, 'input').click();
    expect(copy?.textContent).toBe('Copy 2 changes');
  });

  test('Reset all restores every value and disables the bar', () => {
    const p = makePanel();
    const obj = { a: false, n: 3 };
    const c = checkbox(p, obj, 'a');
    number(p, obj, 'n');
    const bar = actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    obj.n = 5;
    bar.refresh();
    const [copy, reset] = buttons(bar.element);
    expect(copy?.textContent).toBe('Copy 2 changes');
    reset?.click();
    expect(obj).toEqual({ a: false, n: 3 });
    expect(reset?.disabled).toBe(true);
  });

  test('Copy changes writes the changes as JSON to the clipboard', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
    const p = makePanel();
    const f = folder(p, 'Maze');
    const c = checkbox(f, { walls: false }, 'walls');
    const bar = actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    const [copy] = buttons(bar.element);
    copy?.click();
    await vi.waitFor(() => expect(copy?.textContent).toBe('Copied'));
    expect(write).toHaveBeenCalledWith('{\n  "Maze/walls": true\n}');
  });

  test('dispose removes the bar, and disposing the panel disposes it', () => {
    const p = makePanel();
    const bar = actions(p);
    bar.dispose();
    expect(bar.element.isConnected).toBe(false);
    const p2 = makePanel();
    const bar2 = actions(p2);
    p2.dispose();
    expect(bar2.element.isConnected).toBe(false);
  });

  test('each section with values gets a reset button that resets only that section', async () => {
    const p = makePanel();
    const physics = folder(p, 'Physics');
    const render = folder(p, 'Render');
    const empty = folder(p, 'Empty');
    const obj = { drag: false, scale: false };
    const drag = checkbox(physics, obj, 'drag');
    const scale = checkbox(render, obj, 'scale');
    actions(p);
    const undo = (f: typeof physics) =>
      f.element.querySelector<HTMLButtonElement>('.rg-undo[title^=Reset]');
    expect(undo(empty)).toBeNull();
    expect(undo(physics)?.disabled).toBe(true);
    q<HTMLInputElement>(drag.element, 'input').click();
    q<HTMLInputElement>(scale.element, 'input').click();
    expect(undo(physics)?.disabled).toBe(false);
    undo(physics)?.click();
    expect(obj).toEqual({ drag: false, scale: true });
    expect(undo(physics)?.disabled).toBe(true);
    expect(physics.element.open).toBe(true);
    const late = folder(p, 'Late');
    checkbox(late, { x: false }, 'x');
    await new Promise((r) => setTimeout(r));
    expect(undo(late)).not.toBeNull();
  });

  test('each section copy button copies only that section, by property name', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
    const p = makePanel();
    const physics = folder(p, 'Physics');
    const render = folder(p, 'Render');
    const drag = checkbox(physics, { drag: false }, 'drag');
    const scale = checkbox(render, { scale: false }, 'scale');
    actions(p);
    const copyBtn = physics.element.querySelector<HTMLButtonElement>('.rg-undo[title^=Copy]');
    expect(copyBtn?.disabled).toBe(true);
    q<HTMLInputElement>(drag.element, 'input').click();
    q<HTMLInputElement>(scale.element, 'input').click();
    expect(copyBtn?.disabled).toBe(false);
    copyBtn?.click();
    await vi.waitFor(() => expect(copyBtn?.classList.contains('rg-done')).toBe(true));
    expect(write).toHaveBeenCalledWith('{\n  "drag": true\n}');
    expect(physics.element.open).toBe(true);
  });

  test('duplicate paths are reported instead of throwing', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    checkbox(folder(p, 'Light'), { x: false }, 'x');
    checkbox(folder(p, 'Light'), { x: false }, 'x');
    expect(() => actions(p)).not.toThrow();
    expect(errors).toHaveBeenCalledWith('[vippa]', expect.any(Error));
  });

  test('a section copy check clears even when another copy follows', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const p = makePanel();
    const f = folder(p, 'Physics');
    const c = checkbox(f, { drag: false }, 'drag');
    const bar = actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    const sectionCopy = f.element.querySelector<HTMLButtonElement>('.rg-undo[title^=Copy]');
    sectionCopy?.click();
    await vi.waitFor(() => expect(sectionCopy?.classList.contains('rg-done')).toBe(true));
    buttons(bar.element)[0]?.click();
    await vi.waitFor(() => expect(sectionCopy?.classList.contains('rg-done')).toBe(false), {
      timeout: 2000,
    });
  });
});
