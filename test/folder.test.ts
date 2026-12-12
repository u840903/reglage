import { describe, expect, test } from 'vitest';
import { isLoopRunning } from '../src/core/listen.ts';
import { folder, number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

describe('folder', () => {
  test('folders nest', () => {
    const p = makePanel();
    const outer = folder(p, 'Outer');
    const inner = folder(outer, 'Inner');
    number(inner, { v: 1 }, 'v');
    expect(outer.element.parentElement?.closest('details')).toBe(q(p.root, '.rg-panel'));
    expect(inner.element.parentElement?.closest('details')).toBe(outer.element);
    expect(inner.element.querySelector('summary')?.textContent).toBe('Inner');
    expect(inner.element.querySelector('[data-control=number]')).not.toBeNull();
  });

  test('folders are open by default, and open(false) collapses them', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    expect(f.element.open).toBe(true);
    f.open(false);
    expect(f.element.open).toBe(false);
    f.open();
    expect(f.element.open).toBe(true);
    expect(folder(p, 'Closed', { open: false }).element.open).toBe(false);
  });

  test('dispose disposes its controls and removes them from listen()', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const c = number(f, { v: 1 }, 'v').listen();
    expect(isLoopRunning()).toBe(true);
    f.dispose();
    expect(f.element.isConnected).toBe(false);
    expect(c.element.isConnected).toBe(false);
    expect(isLoopRunning()).toBe(false);
    expect(() => f.dispose()).not.toThrow();
  });

  test('refresh on a folder refreshes controls inside', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const obj = { v: 1 };
    number(f, obj, 'v');
    obj.v = 7;
    f.refresh();
    expect(q<HTMLInputElement>(f.element, 'input').value).toBe('7');
    obj.v = 9;
    p.refresh();
    expect(q<HTMLInputElement>(f.element, 'input').value).toBe('9');
  });
});
