import { describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { button, checkbox, folder, fps, number, search } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

const flush = (): Promise<void> => new Promise((r) => setTimeout(r));

async function type(p: ReturnType<typeof makePanel>, keys: string): Promise<void> {
  q<HTMLInputElement>(p.root, '.rg-search input').focus();
  await userEvent.keyboard(keys);
}

/** Replaces the whole query. */
async function retype(p: ReturnType<typeof makePanel>, text: string): Promise<void> {
  await userEvent.fill(q<HTMLInputElement>(p.root, '.rg-search input'), text);
}

describe('search', () => {
  test('is opt-in, and shows a count of controls', async () => {
    const p = makePanel();
    number(p, { a: 1 }, 'a');
    expect(p.root.querySelector('.rg-search')).toBeNull();
    search(p);
    checkbox(p, { b: true }, 'b');
    await flush();
    expect(q<HTMLInputElement>(p.root, '.rg-search input').placeholder).toBe('Search 2 controls');
  });

  test('filters rows by label, property name and folder title, and restores on clear', async () => {
    const p = makePanel();
    search(p);
    const physics = folder(p, 'Physics', { open: false });
    const obj = { drag: 1, gravity: 2, speed: 3 };
    const drag = number(physics, obj, 'drag');
    const gravity = number(physics, obj, 'gravity', { label: 'Pull' });
    const speed = number(p, obj, 'speed');
    const go = button(p, { go() {} }, 'go', { label: 'Rebuild' });
    await flush();
    await type(p, 'dra');
    expect(drag.element.hidden).toBe(false);
    expect(gravity.element.hidden).toBe(true);
    expect(speed.element.hidden).toBe(true);
    expect(physics.element.open).toBe(true);

    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}gravity');
    expect(gravity.element.hidden).toBe(false);
    expect(drag.element.hidden).toBe(true);

    await retype(p, 'physics pull');
    expect(gravity.element.hidden).toBe(false);
    expect(drag.element.hidden).toBe(true);

    await retype(p, 'rebuild');
    expect(go.element.hidden).toBe(false);
    expect(physics.element.hidden).toBe(true);

    await userEvent.keyboard('{Escape}');
    expect(q<HTMLInputElement>(p.root, '.rg-search input').value).toBe('');
    for (const c of [drag, gravity, speed, go]) expect(c.element.hidden).toBe(false);
    expect(physics.element.hidden).toBe(false);
    expect(physics.element.open).toBe(false);
  });

  test('shows an empty state when nothing matches', async () => {
    const p = makePanel();
    search(p);
    number(p, { a: 1 }, 'a');
    await type(p, 'zzz');
    expect(q(p.root, '.rg-empty').hidden).toBe(false);
  });

  test('does not match text inside a row, only its stored name', async () => {
    const p = makePanel();
    search(p);
    fps(p);
    number(p, { a: 1 }, 'a');
    await flush();
    await type(p, 'avg');
    expect(q(p.root, '.rg-empty').hidden).toBe(false);
    await retype(p, 'perf');
    expect(q(p.root, '[data-control=fps]').hidden).toBe(false);
  });

  test('filters rows added during a search', async () => {
    const p = makePanel();
    search(p);
    const obj = { alpha: 1, beta: 2 };
    number(p, obj, 'alpha');
    await type(p, 'alp');
    const beta = number(p, obj, 'beta');
    await flush();
    expect(beta.element.hidden).toBe(true);
  });

  test('a folder collapsed during a search stays collapsed when the panel changes', async () => {
    const p = makePanel();
    search(p);
    const f = folder(p, 'Physics');
    const obj = { drag: 1, more: 2 };
    number(f, obj, 'drag');
    await flush();
    await type(p, 'drag');
    expect(f.element.open).toBe(true);
    f.open(false);
    number(p, obj, 'more');
    await flush();
    expect(f.element.open).toBe(false);
  });

  test('dispose removes the field and shows every row again', async () => {
    const p = makePanel();
    const s = search(p);
    const a = number(p, { a: 1 }, 'a');
    await type(p, 'zzz');
    expect(a.element.hidden).toBe(true);
    s.dispose();
    expect(p.root.querySelector('.rg-search')).toBeNull();
    expect(p.root.querySelector('.rg-empty')).toBeNull();
    expect(a.element.hidden).toBe(false);
  });
});
