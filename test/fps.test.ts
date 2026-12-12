import { describe, expect, test } from 'vitest';
import { folder, fps } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('fps', () => {
  test('shows a rate after half a second of animation frames', async () => {
    const p = makePanel();
    const m = fps(p);
    const out = q(m.element, 'output');
    expect(out.textContent).toBe('– fps');
    await wait(700);
    await frames(2);
    expect(out.textContent).toMatch(/^\d+ fps · \d+\.\d ms max$/);
    expect(Number.parseInt(out.textContent ?? '', 10)).toBeGreaterThan(0);
  });

  test('counts only tick() calls once the app calls tick()', async () => {
    const p = makePanel();
    const m = fps(p, { label: 'Render' });
    expect(q(m.element, 'span').textContent).toBe('Render');
    m.tick();
    await wait(600);
    await frames(2);
    expect(q(m.element, 'output').textContent).toMatch(/^0 fps/);
  });

  test('dispose removes the row, and disposing the folder disposes it', () => {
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
