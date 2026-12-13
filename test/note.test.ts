import { describe, expect, test } from 'vitest';
import { changes, folder, note, number, search } from '../src/index.ts';
import { makePanel, nextFrame, q } from './helpers.ts';

describe('note', () => {
  test('shows text in the panel and in folders, and set() replaces it', () => {
    const p = makePanel();
    const n = note(p, 'T toggles\n↻ rebuilds');
    expect(q(p.root, '.rg-note').textContent).toBe('T toggles\n↻ rebuilds');
    n.set('changed');
    expect(n.element.textContent).toBe('changed');
    const f = folder(p, 'F');
    note(f, 'inside');
    expect(f.element.querySelector('.rg-note')?.textContent).toBe('inside');
  });

  test('is ignored by changes(), not counted by search, and hidden while searching', async () => {
    const p = makePanel();
    search(p);
    note(p, 'hint');
    number(p, { v: 1 }, 'v');
    expect(changes(p)).toEqual({});
    await nextFrame();
    expect(q<HTMLInputElement>(p.root, '.rg-search input').placeholder).toBe('Search 1 controls');
    const field = q<HTMLInputElement>(p.root, '.rg-search input');
    const n = q(p.root, '.rg-note');
    field.value = 'v';
    field.dispatchEvent(new Event('input'));
    expect(n.hidden).toBe(true);
    field.value = '';
    field.dispatchEvent(new Event('input'));
    expect(n.hidden).toBe(false);
  });

  test('dispose removes it, and disposing the panel removes notes', () => {
    const p = makePanel();
    const n = note(p, 'a');
    n.dispose();
    expect(n.element.isConnected).toBe(false);
    expect(() => n.dispose()).not.toThrow();
    const m = note(p, 'b');
    p.dispose();
    expect(m.element.isConnected).toBe(false);
  });
});
