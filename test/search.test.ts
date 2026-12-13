import { describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { button, checkbox, folder, number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

const flush = (): Promise<void> => new Promise((r) => setTimeout(r));

function many(p: ReturnType<typeof makePanel>, n: number) {
  const obj: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    obj[`v${i}`] = i;
    number(p, obj, `v${i}`);
  }
  return obj;
}

describe('search', () => {
  test('is hidden below 8 rows and shown from 8, with a count', async () => {
    const p = makePanel();
    many(p, 7);
    await flush();
    const bar = q(p.root, '.rg-search');
    expect(bar.hidden).toBe(true);
    checkbox(p, { b: true }, 'b');
    await flush();
    expect(bar.hidden).toBe(false);
    expect(q<HTMLInputElement>(bar, 'input').placeholder).toBe('Search 8 controls');
  });

  test('search: true and false override the threshold', async () => {
    const shown = makePanel({ search: true });
    const hidden = makePanel({ search: false });
    many(hidden, 10);
    await flush();
    expect(q(shown.root, '.rg-search').hidden).toBe(false);
    expect(q(hidden.root, '.rg-search').hidden).toBe(true);
  });

  test('filters rows by label and folder title, opening folders, and restores on clear', async () => {
    const p = makePanel({ search: true });
    const physics = folder(p, 'Physics', { open: false });
    const obj = { drag: 1, gravity: 2, speed: 3 };
    const drag = number(physics, obj, 'drag');
    const gravity = number(physics, obj, 'gravity');
    const speed = number(p, obj, 'speed');
    const go = button(p, { go() {} }, 'go', { label: 'Rebuild' });
    await flush();
    const field = q<HTMLInputElement>(p.root, '.rg-search input');
    field.focus();
    await userEvent.keyboard('dra');
    expect(drag.element.hidden).toBe(false);
    expect(gravity.element.hidden).toBe(true);
    expect(speed.element.hidden).toBe(true);
    expect(physics.element.open).toBe(true);

    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}physics');
    expect(drag.element.hidden).toBe(false);
    expect(gravity.element.hidden).toBe(false);
    expect(speed.element.hidden).toBe(true);

    await userEvent.keyboard('{Escape}');
    expect(field.value).toBe('');
    expect(speed.element.hidden).toBe(false);
    expect(physics.element.open).toBe(false);

    await userEvent.keyboard('rebuild');
    expect(go.element.hidden).toBe(false);
    expect(physics.element.hidden).toBe(true);
  });

  test('every word must match, and no match shows a message', async () => {
    const p = makePanel({ search: true });
    const f = folder(p, 'Render');
    const obj = { scale: 1, opacity: 1 };
    const scale = number(f, obj, 'scale');
    number(f, obj, 'opacity');
    await flush();
    const field = q<HTMLInputElement>(p.root, '.rg-search input');
    field.focus();
    await userEvent.keyboard('render scale');
    expect(scale.element.hidden).toBe(false);
    expect(q(p.root, '.rg-empty').hidden).toBe(true);
    await userEvent.keyboard('zzz');
    expect(q(p.root, '.rg-empty').hidden).toBe(false);
    expect(f.element.hidden).toBe(true);
  });

  test('controls added while searching are filtered too', async () => {
    const p = makePanel({ search: true });
    const obj = { a: 1, b: 2 };
    number(p, obj, 'a');
    await flush();
    q<HTMLInputElement>(p.root, '.rg-search input').focus();
    await userEvent.keyboard('a');
    const late = number(p, obj, 'b');
    await flush();
    expect(late.element.hidden).toBe(true);
  });

  test('a folder collapsed during a search stays collapsed when the panel changes', async () => {
    const p = makePanel({ search: true });
    const f = folder(p, 'Physics');
    const obj = { drag: 1, more: 2 };
    number(f, obj, 'drag');
    await flush();
    q<HTMLInputElement>(p.root, '.rg-search input').focus();
    await userEvent.keyboard('drag');
    expect(f.element.open).toBe(true);
    f.open(false);
    number(p, obj, 'more');
    await flush();
    expect(f.element.open).toBe(false);
  });

  test('when the field hides, its filter is cleared', async () => {
    const p = makePanel();
    const obj = many(p, 8);
    void obj;
    await flush();
    const field = q<HTMLInputElement>(p.root, '.rg-search input');
    field.focus();
    await userEvent.keyboard('zzz');
    expect(q(p.root, '.rg-empty').hidden).toBe(false);
    p.root.querySelector('[data-control=number]')?.remove();
    await flush();
    expect(q(p.root, '.rg-search').hidden).toBe(true);
    expect(field.value).toBe('');
    expect(p.root.querySelectorAll('.rg-row:not([hidden])').length).toBe(7);
  });
});
