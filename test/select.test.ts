import { describe, expect, test, vi } from 'vitest';
import { select } from '../src/index.ts';
import { makePanel, q, setAndFire } from './helpers.ts';

describe('select', () => {
  test('array options use String(v) as the label', () => {
    const p = makePanel();
    const obj = { n: 2 };
    const c = select(p, obj, 'n', { options: [1, 2, 3] });
    const el = q<HTMLSelectElement>(c.element, 'select');
    expect([...el.options].map((o) => o.textContent)).toEqual(['1', '2', '3']);
    expect(el.selectedIndex).toBe(1);
    const onFinish = vi.fn();
    c.onFinishChange(onFinish);
    el.selectedIndex = 2;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    expect(obj.n).toBe(3);
    expect(onFinish).toHaveBeenCalledWith(3);
  });

  test('record options use the key as the label', () => {
    const p = makePanel();
    const obj = { speed: 0.5 };
    const c = select(p, obj, 'speed', { options: { Slow: 0.5, Fast: 2 } });
    const el = q<HTMLSelectElement>(c.element, 'select');
    expect([...el.options].map((o) => o.textContent)).toEqual(['Slow', 'Fast']);
    setAndFire(el, 'Fast', 'change');
    expect(obj.speed).toBe(2);
  });

  test('matching uses Object.is, so NaN matches NaN', () => {
    const p = makePanel();
    const c = select(p, { v: Number.NaN }, 'v', { options: [0, Number.NaN] });
    expect(q<HTMLSelectElement>(c.element, 'select').selectedIndex).toBe(1);
  });

  test('an unknown value gives selectedIndex -1', () => {
    const p = makePanel();
    const obj = { v: 'z' };
    const c = select(p, obj, 'v', { options: ['a', 'b'] });
    const el = q<HTMLSelectElement>(c.element, 'select');
    expect(el.selectedIndex).toBe(-1);
    c.set('b');
    expect(el.selectedIndex).toBe(1);
  });
});
