import { describe, expect, test } from 'vitest';
import { detectFormat, parseValue } from '../src/color/format.ts';
import { ensureBaseModes } from '../src/color/spaces.ts';
import { allSpaces, type ColorValue, color, oklch } from '../src/color.ts';
import { openPicker, slide, typeColor } from './color-helpers.ts';
import { makePanel } from './helpers.ts';

const UNTOUCHED: ColorValue[] = [
  '#abc',
  '#aabbccdd',
  'red',
  'rgb(255, 0, 0)',
  'rgba(255,0,0,0.5)',
  'rgb(255 0 0 / 50%)',
  'hsl(120 50% 50%)',
  'hwb(0 0% 0%)',
  'lab(50 20 -30)',
  'lch(50 30 200)',
  'oklab(0.6 0.1 -0.1)',
  'oklch(0.7 0.15 200)',
  'color(display-p3 1 0 0)',
  0xff8800,
];

describe('color format round trip', () => {
  test.each(UNTOUCHED)('%s is left untouched after creation and refresh', (value) => {
    const p = makePanel();
    const obj = { c: value };
    const c = color(p, obj, 'c', { spaces: allSpaces });
    c.refresh();
    expect(Object.is(obj.c, value)).toBe(true);
    expect(c.get()).toBe(value);
  });

  test('an object value is left untouched after creation and refresh', () => {
    const p = makePanel();
    const value = { r: 1, g: 0.5, b: 0, a: 1 };
    const obj = { c: value };
    const c = color(p, obj, 'c');
    c.refresh();
    expect(obj.c).toBe(value);
    expect(value).toEqual({ r: 1, g: 0.5, b: 0, a: 1 });
  });

  const EDITS: [string, string, string | RegExp, boolean?][] = [
    ['#abc', '#ffbbcc', '#fbc'],
    // The Serializers table shortens any value whose pairs all repeat (DECISIONS.md D28),
    // so the long form is checked with a value that has no short form.
    ['#abc', '#ff8800', '#f80'],
    ['#abc', '#ff8801', '#ff8801'],
    ['#aabbccdd', '#11223344', '#11223344'],
    ['#abcd', '#ff000080', '#ff000080'],
    ['rgb(255 0 0 / 50%)', '#00ff0080', 'rgb(0 255 0 / 0.502)'],
    ['red', '#00ff00', '#00ff00'],
    ['#123456', 'oklch(0.9 0.4 150)', /^#[0-9a-f]{6}$/, true],
    ['rgb(255, 0, 0)', '#0000ff', 'rgb(0, 0, 255)'],
    ['rgba(255,0,0,0.5)', '#0000ff80', 'rgba(0, 0, 255, 0.502)'],
    ['rgba(255,0,0,0.5)', '#0000ff', 'rgba(0, 0, 255, 1)'],
    ['hsl(0 100% 50%)', '#00ff00', 'hsl(120 100% 50%)'],
    ['hwb(0 0% 0%)', '#0000ff', 'hwb(240 0% 0%)'],
    ['rgb(255 0 0 / 0.5)', 'rgb(0 0 255 / 0)', 'rgb(0 0 255 / 0)'],
    ['oklch(0.7 0.15 200)', 'oklch(0.5 0.1 100 / 0.5)', 'oklch(0.5 0.1 100)', true],
  ];
  test.each(EDITS)('%s with %s typed gives %s', async (initial, typed, expected, withOklch) => {
    const p = makePanel();
    const obj = { c: initial };
    const c = color(p, obj, 'c', withOklch ? { spaces: [oklch] } : {});
    await typeColor(c.element, typed);
    if (typeof expected === 'string') expect(obj.c).toBe(expected);
    else expect(obj.c).toMatch(expected);
  });

  test('moving the hue slider of oklch(0.7 0.15 200) to 120 gives oklch(0.7 0.15 120)', () => {
    const p = makePanel();
    const look = { tint: 'oklch(0.7 0.15 200)' };
    const c = color(p, look, 'tint', { spaces: [oklch] });
    slide(openPicker(c.element), 'hue', 120);
    expect(look.tint).toBe('oklch(0.7 0.15 120)');
  });

  test('oklch(0.7 none 200) parses with C = 0', () => {
    ensureBaseModes();
    const format = detectFormat('oklch(0.7 none 200)');
    expect(format?.notation).toBe('oklch');
    const parsed = format && parseValue('oklch(0.7 none 200)', format);
    expect(parsed).toMatchObject({ mode: 'oklch', l: 0.7, c: 0, h: 200 });
  });

  test('formats are detected with legacy and alpha flags', () => {
    expect(detectFormat('#abcd')).toMatchObject({ notation: 'hex', hexDigits: 4, alpha: true });
    expect(detectFormat('rgba(1, 2, 3, 0.5)')).toMatchObject({
      notation: 'rgb',
      legacy: true,
      alpha: true,
    });
    expect(detectFormat('hsl(1 2% 3% / 0.5)')).toMatchObject({ notation: 'hsl', alpha: true });
    expect(detectFormat('color(display-p3 1 0 0)')).toMatchObject({ notation: 'p3' });
    expect(detectFormat('Red')).toMatchObject({ notation: 'named' });
    expect(detectFormat({ r: 0, g: 0, b: 0 })).toMatchObject({ notation: 'object', alpha: false });
    expect(detectFormat(0x123456)).toMatchObject({ notation: 'number' });
    expect(detectFormat('#abcde')).toBeNull();
    expect(detectFormat('color(srgb 1 0 0)')).toBeNull();
  });

  test('alpha 0 is written as / 0', async () => {
    const p = makePanel();
    const obj = { c: 'oklch(0.5 0.1 100 / 1)' };
    const c = color(p, obj, 'c', { spaces: [oklch] });
    await typeColor(c.element, 'oklch(0.5 0.1 100 / 0)');
    expect(obj.c).toBe('oklch(0.5 0.1 100 / 0)');
  });

  test('malformed input throws unsupported color', () => {
    const p = makePanel();
    expect(() => color(p, { c: 'rgb(1 2' }, 'c')).toThrow('reglage: unsupported color rgb(1 2');
    expect(() => color(p, { c: '#ggg' }, 'c')).toThrow('unsupported color');
    expect(() => color(p, { c: 0x1000000 }, 'c')).toThrow('reglage: unsupported color 0x1000000');
  });

  test('transparent throws unsupported color', () => {
    const p = makePanel();
    expect(() => color(p, { c: 'transparent' }, 'c')).toThrow(
      'reglage: unsupported color transparent',
    );
  });
});
