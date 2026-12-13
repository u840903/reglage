import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { color, oklch } from '../src/color.ts';
import { openPicker, slide, slider } from './color-helpers.ts';
import { frames, makePanel, pointer, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(value = 'oklch(0.7 0.15 200)') {
  const p = makePanel();
  const obj = { c: value };
  const control = color(p, obj, 'c', { spaces: [oklch] });
  const section = openPicker(control.element);
  return { obj, control, section, canvas: q<HTMLCanvasElement>(section, 'canvas') };
}

describe('picker', () => {
  test('setting C to 0 and back keeps H', () => {
    const { obj, section } = setup();
    slide(section, 'chroma', 0);
    expect(obj.c).toBe('oklch(0.7 0 200)');
    slide(section, 'chroma', 0.15);
    expect(obj.c).toBe('oklch(0.7 0.15 200)');
    expect(slider(section, 'hue').value).toBe('200');
  });

  test('C to 0 and back keeps the hue on a hex value too', () => {
    const { obj, section } = setup('#ff0000');
    const hue = slider(section, 'hue').value;
    slide(section, 'chroma', 0);
    expect(obj.c).toMatch(/^#([0-9a-f]{2})\1\1$/);
    slide(section, 'chroma', 0.25);
    expect(slider(section, 'hue').value).toBe(hue);
    expect(obj.c).toMatch(/^#[0-9a-f]{6}$/);
  });

  test('an area drag commits non-final values and then one final value', () => {
    const { obj, control, canvas } = setup();
    const onChange = vi.fn();
    const onFinish = vi.fn();
    control.onChange(onChange);
    control.onFinishChange(onFinish);
    const r = canvas.getBoundingClientRect();
    pointer(canvas, 'pointerdown', r.left + r.width * 0.25, r.top + r.height * 0.5);
    pointer(canvas, 'pointermove', r.left + r.width * 0.5, r.top + r.height * 0.5);
    pointer(canvas, 'pointermove', r.left + r.width * 0.5, r.top + r.height * 0.25);
    expect(onFinish).not.toHaveBeenCalled();
    pointer(canvas, 'pointerup', r.left + r.width * 0.5, r.top + r.height * 0.25);
    expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(onFinish).toHaveBeenCalledTimes(1);
    // Half saturation, three-quarter value in OKHSV: a mid, moderately colorful cyan, same hue.
    expect(obj.c).toMatch(/^oklch\(0\.\d+ 0\.\d+ 200\)$/);
    const [l, c] = (/oklch\((\S+) (\S+)/.exec(obj.c) ?? []).slice(1).map(Number);
    expect(l).toBeGreaterThan(0.5);
    expect(l).toBeLessThan(0.8);
    expect(c).toBeGreaterThan(0.03);
    expect(c).toBeLessThan(0.15);
  });

  test('arrow keys move the handle: left takes saturation, down takes value', async () => {
    const { obj, canvas } = setup();
    const lc = (): [number, number] => {
      const [l = 0, c = 0] = obj.c.slice(6, -1).split(' ').map(Number);
      return [l, c];
    };
    canvas.focus();
    const [l0, c0] = lc();
    await userEvent.keyboard('{ArrowLeft}');
    const [l1, c1] = lc();
    expect(c1).toBeLessThan(c0);
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const [l2] = lc();
    expect(l2).toBeLessThan(l1);
    expect(obj.c).toMatch(/ 200\)$/); // the hue doesn't move
    expect(l0).toBeGreaterThan(0);
  });

  test('moving the hue slider redraws once per animation frame', async () => {
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'putImageData');
    const { section } = setup();
    await frames(2);
    expect(draw).toHaveBeenCalledTimes(1);
    draw.mockClear();
    const hue = slider(section, 'hue');
    for (const h of [120, 130, 140, 150]) {
      hue.value = String(h);
      hue.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await frames(2);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  test('changing L does not redraw the area', async () => {
    const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'putImageData');
    const { section } = setup();
    await frames(2);
    draw.mockClear();
    slide(section, 'lightness', 0.4);
    await frames(2);
    expect(draw).not.toHaveBeenCalled();
  });

  test('the area is a full, opaque square of colors', async () => {
    const { canvas } = setup('#ff0000');
    await frames(2);
    const g = canvas.getContext('2d');
    const data = g?.getImageData(0, 0, canvas.width, canvas.height).data;
    expect(data).toBeDefined();
    if (!data) return;
    const alphaAt = (x: number, y: number): number => data[(y * canvas.width + x) * 4 + 3] ?? -1;
    for (const [x, y] of [
      [0, 0],
      [canvas.width - 1, 0],
      [0, canvas.height - 1],
      [canvas.width - 1, canvas.height - 1],
    ] as const)
      expect(alphaAt(x, y)).toBe(255);
  });
});
