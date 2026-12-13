import { afterEach, describe, expect, test, vi } from 'vitest';
import { actions, checkbox, folder, number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const panelButton = (p: ReturnType<typeof makePanel>, title: string): HTMLButtonElement =>
  q<HTMLButtonElement>(p.root, `.rg-panel>summary>[title="${title}"]`);

describe('actions', () => {
  test('puts copy and reset in the panel header; reset is disabled until something changes', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const a = checkbox(f, { a: false }, 'a');
    actions(p);
    const copy = panelButton(p, 'Copy all values');
    const reset = panelButton(p, 'Reset all');
    expect(copy.parentElement).toBe(q(p.root, '.rg-panel>summary'));
    expect(copy.disabled).toBe(false);
    expect(reset.disabled).toBe(true);
    q<HTMLInputElement>(a.element, 'input').click();
    expect(copy.disabled).toBe(false);
    expect(reset.disabled).toBe(false);
  });

  test('Reset all restores every value, including ones changed from code', () => {
    const p = makePanel();
    const obj = { a: false, n: 3 };
    const c = checkbox(p, obj, 'a');
    number(p, obj, 'n');
    const bar = actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    obj.n = 5;
    bar.refresh();
    const reset = panelButton(p, 'Reset all');
    reset.click();
    expect(obj).toEqual({ a: false, n: 3 });
    expect(reset.disabled).toBe(true);
  });

  test('Copy all values writes every value as JSON keyed by full path', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
    const p = makePanel();
    const f = folder(p, 'Maze');
    const c = checkbox(f, { walls: false }, 'walls');
    number(p, { n: 3 }, 'n');
    actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    const copy = panelButton(p, 'Copy all values');
    copy.click();
    await vi.waitFor(() => expect(copy.classList.contains('rg-done')).toBe(true));
    expect(write).toHaveBeenCalledWith('{\n  "Maze/walls": true,\n  "n": 3\n}');
  });

  test('dispose removes the buttons, and disposing the panel disposes it', () => {
    const p = makePanel();
    checkbox(p, { a: false }, 'a');
    const bar = actions(p);
    bar.dispose();
    expect(p.root.querySelector('.rg-undo')).toBeNull();
    const p2 = makePanel();
    checkbox(p2, { a: false }, 'a');
    actions(p2);
    p2.dispose();
    expect(p2.root.querySelector('.rg-undo')).toBeNull();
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

  test('each section copy button copies all of that section, by property name', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
    const p = makePanel();
    const physics = folder(p, 'Physics');
    const render = folder(p, 'Render');
    const drag = checkbox(physics, { drag: false }, 'drag');
    number(physics, { mass: 2 }, 'mass');
    const scale = checkbox(render, { scale: false }, 'scale');
    actions(p);
    const copyBtn = physics.element.querySelector<HTMLButtonElement>('.rg-undo[title^=Copy]');
    expect(copyBtn?.disabled).toBe(false);
    q<HTMLInputElement>(drag.element, 'input').click();
    q<HTMLInputElement>(scale.element, 'input').click();
    copyBtn?.click();
    await vi.waitFor(() => expect(copyBtn?.classList.contains('rg-done')).toBe(true));
    expect(write).toHaveBeenCalledWith('{\n  "drag": true,\n  "mass": 2\n}');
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
    actions(p);
    q<HTMLInputElement>(c.element, 'input').click();
    const sectionCopy = f.element.querySelector<HTMLButtonElement>('.rg-undo[title^=Copy]');
    sectionCopy?.click();
    await vi.waitFor(() => expect(sectionCopy?.classList.contains('rg-done')).toBe(true));
    panelButton(p, 'Copy all values').click();
    await vi.waitFor(() => expect(sectionCopy?.classList.contains('rg-done')).toBe(false), {
      timeout: 2000,
    });
  });
});

test("the panel's Copy and Reset are text buttons, hidden while the panel is closed", () => {
  const p = makePanel();
  number(p, { v: 1 }, 'v');
  actions(p);
  const copy = panelButton(p, 'Copy all values');
  const reset = panelButton(p, 'Reset all');
  expect([copy.textContent, reset.textContent]).toEqual(['Copy', 'Reset']);
  expect(getComputedStyle(copy).display).not.toBe('none');
  p.open(false);
  expect(getComputedStyle(copy).display).toBe('none');
  expect(getComputedStyle(reset).display).toBe('none');
});
