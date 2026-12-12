import { afterEach, describe, expect, test, vi } from 'vitest';
import { color, displayP3, lab, oklch } from '../src/color.ts';
import { openPicker, typeColor } from './color-helpers.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('color', () => {
  test('a missing space throws needs the oklch space', () => {
    const p = makePanel();
    expect(() => color(p, { c: 'oklch(0.7 0.15 200)' }, 'c')).toThrow(
      'reglage: color oklch(0.7 0.15 200) needs the oklch space; pass it in { spaces }',
    );
    expect(() => color(p, { c: 'lab(50 20 -30)' }, 'c', { spaces: [oklch] })).toThrow(
      'needs the lab space',
    );
    expect(() => color(p, { c: 'lab(50 20 -30)' }, 'c', { spaces: [lab] })).not.toThrow();
    expect(p.root.querySelectorAll('[data-control=color]').length).toBe(1);
  });

  test('typed input in another notation is converted to the bound notation', async () => {
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    const field = await typeColor(c.element, 'rgb(0 0 255)');
    expect(obj.c).toBe('#0000ff');
    expect(field.value).toBe('#0000ff');

    const p3 = { c: 'color(display-p3 1 0 0)' };
    const cp = color(p, p3, 'c', { spaces: [displayP3] });
    await typeColor(cp.element, '#ffffff');
    expect(p3.c).toBe('color(display-p3 1 1 1)');
  });

  test('typed text in a notation that is not enabled is rejected', async () => {
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    const field = await typeColor(c.element, 'oklch(0.5 0.1 100)');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(obj.c).toBe('#ff0000');
  });

  test('an invalid typed value sets aria-invalid and goes back on blur', async () => {
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    const onChange = vi.fn();
    c.onChange(onChange);
    const field = await typeColor(c.element, 'nope');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(obj.c).toBe('#ff0000');
    field.blur();
    expect(field.value).toBe('#ff0000');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('an object value is changed in place with linear-sRGB channels', async () => {
    const p = makePanel();
    const value = { r: 0, g: 0, b: 0 };
    const obj = { c: value };
    const c = color(p, obj, 'c');
    const onFinish = vi.fn();
    c.onFinishChange(onFinish);
    await typeColor(c.element, '#ff8800');
    expect(obj.c).toBe(value);
    expect(value.r).toBe(1);
    expect(value.g).toBeCloseTo(0.2462, 4);
    expect(value.b).toBe(0);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(q<HTMLInputElement>(c.element, 'input[type=text]').value).toBe('#ff8800');
  });

  test('a number value stays a number in sRGB', async () => {
    const p = makePanel();
    const obj = { c: 0xff8800 };
    const c = color(p, obj, 'c');
    expect(q<HTMLInputElement>(c.element, 'input[type=text]').value).toBe('#ff8800');
    await typeColor(c.element, '#00ff00');
    expect(obj.c).toBe(0x00ff00);
  });

  test('the alpha slider appears only for formats with alpha', () => {
    const p = makePanel();
    const withAlpha = openPicker(color(p, { c: '#ff000080' }, 'c').element);
    const without = openPicker(color(p, { c: '#ff0000' }, 'c').element);
    expect(withAlpha.querySelector('input[aria-label=alpha]')).not.toBeNull();
    expect(withAlpha.querySelectorAll('input[type=range]').length).toBe(4);
    expect(without.querySelector('input[aria-label=alpha]')).toBeNull();
    expect(without.querySelectorAll('input[type=range]').length).toBe(3);
  });

  test('an outside change to another notation is picked up on refresh', async () => {
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    obj.c = 'hsl(120 100% 50%)';
    c.refresh();
    const field = q<HTMLInputElement>(c.element, 'input[type=text]');
    expect(field.value).toBe('hsl(120 100% 50%)');
    expect(obj.c).toBe('hsl(120 100% 50%)');
    await typeColor(c.element, '#0000ff');
    expect(obj.c).toBe('hsl(240 100% 50%)');
  });

  test('an outside unparseable value logs once and keeps the display', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    const field = q<HTMLInputElement>(c.element, 'input[type=text]');
    obj.c = 'nope';
    c.refresh();
    c.refresh();
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[1])).toContain('unsupported color nope');
    expect(field.value).toBe('#ff0000');
    obj.c = '#00ff00';
    c.refresh();
    expect(field.value).toBe('#00ff00');
  });

  test('set() goes through the same path, then writes', () => {
    const p = makePanel();
    const obj = { c: '#ff0000' };
    const c = color(p, obj, 'c');
    c.set('rgb(0 0 255)');
    expect(obj.c).toBe('rgb(0 0 255)');
    expect(q<HTMLInputElement>(c.element, 'input[type=text]').value).toBe('rgb(0 0 255)');
  });
});
