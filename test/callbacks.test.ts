import { afterEach, describe, expect, test, vi } from 'vitest';
import { checkbox, number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('callbacks', () => {
  test('a throwing onChange does not block a second callback', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    const c = checkbox(p, { b: false }, 'b');
    const second = vi.fn();
    c.onChange(() => {
      throw new Error('first');
    });
    c.onChange(second);
    q<HTMLInputElement>(c.element, 'input').click();
    expect(second).toHaveBeenCalledWith(true);
    expect(errors).toHaveBeenCalledWith('[reglage]', expect.any(Error));
  });

  test('unsubscribe works', () => {
    const p = makePanel();
    const c = checkbox(p, { b: false }, 'b');
    const cb = vi.fn();
    const off = c.onChange(cb);
    const offFinish = c.onFinishChange(cb);
    off();
    offFinish();
    q<HTMLInputElement>(c.element, 'input').click();
    expect(cb).not.toHaveBeenCalled();
  });

  test('a control on a frozen object reports the failed write and does not throw', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    const obj = Object.freeze({ b: false });
    const c = checkbox(p, obj, 'b');
    expect(() => q<HTMLInputElement>(c.element, 'input').click()).not.toThrow();
    expect(obj.b).toBe(false);
    expect(errors).toHaveBeenCalledWith('[reglage]', expect.any(TypeError));
    expect(() => c.set(true)).not.toThrow();
  });

  test('dispose on a control removes its row, and a second call does nothing', () => {
    const p = makePanel();
    const c = number(p, { v: 1 }, 'v');
    expect(c.element.isConnected).toBe(true);
    c.dispose();
    expect(c.element.isConnected).toBe(false);
    expect(() => c.dispose()).not.toThrow();
    expect(p.root.querySelector('[data-control=number]')).toBeNull();
  });

  test('disable(true) disables the inputs', () => {
    const p = makePanel();
    const c = number(p, { v: 1 }, 'v', { min: 0, max: 2 });
    c.disable();
    for (const el of c.element.querySelectorAll('input')) expect(el.disabled).toBe(true);
    c.disable(false);
    for (const el of c.element.querySelectorAll('input')) expect(el.disabled).toBe(false);
  });
});
