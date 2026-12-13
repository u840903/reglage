import { describe, expect, test } from 'vitest';
import { folder, fps } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const values = (el: Element): string[] =>
  [...el.querySelectorAll('.rg-stats output')].map((o) => o.textContent ?? '');

describe('fps', () => {
  test('takes an icon before its title', () => {
    const p = makePanel();
    const mark = document.createElement('span');
    const m = fps(p, { icon: mark });
    expect(m.element.querySelector('summary')?.firstElementChild).toBe(mark);
    m.dispose();
  });

  test('is its own section, titled FPS by default', () => {
    const p = makePanel();
    const m = fps(p);
    expect(m.element.tagName).toBe('DETAILS');
    expect(m.element.open).toBe(true);
    expect(q(m.element, 'summary').textContent).toBe('FPS');
    const named = fps(p, { label: 'Render', open: false });
    expect(q(named.element, 'summary').textContent).toBe('Render');
    expect(named.element.open).toBe(false);
  });

  test('shows now, avg, min and max after half a second of animation frames', async () => {
    const p = makePanel();
    const m = fps(p);
    expect([...m.element.querySelectorAll('.rg-stats span')].map((s) => s.textContent)).toEqual([
      'now',
      'avg',
      'min',
      'max',
    ]);
    expect(values(m.element)).toEqual(['–', '–', '–', '–']);
    await wait(700);
    await frames(2);
    const [now, avg, min, max] = values(m.element).map(Number);
    expect(now).toBeGreaterThan(0);
    expect(min).toBeLessThanOrEqual(avg as number);
    expect(max).toBeGreaterThanOrEqual(avg as number);
  });

  test('the chart spans the full row', () => {
    const p = makePanel();
    const m = fps(p);
    const canvas = q(m.element, 'canvas');
    const stats = q(m.element, '.rg-stats');
    expect(canvas.getBoundingClientRect().width).toBe(stats.getBoundingClientRect().width);
  });

  test('counts only tick() calls once the app calls tick()', async () => {
    const p = makePanel();
    const m = fps(p);
    m.tick();
    await wait(600);
    await frames(2);
    expect(values(m.element)[0]).toBe('0');
  });

  test('dispose removes the section, and disposing the parent disposes it', () => {
    const p = makePanel();
    const f = folder(p, 'Stats');
    const m = fps(f);
    const n = fps(p);
    expect(m.element.isConnected).toBe(true);
    f.dispose();
    expect(m.element.isConnected).toBe(false);
    n.dispose();
    expect(n.element.isConnected).toBe(false);
    expect(() => n.dispose()).not.toThrow();
  });
});
