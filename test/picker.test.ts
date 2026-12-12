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
    expect(obj.c).toBe('oklch(0.75 0.2 200)');
  });

  test('arrow keys on the area change L and C', async () => {
    const { obj, canvas } = setup();
    canvas.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(obj.c).toBe('oklch(0.7 0.155 200)');
    await userEvent.keyboard('{ArrowUp}');
    expect(obj.c).toBe('oklch(0.71 0.155 200)');
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(obj.c).toBe('oklch(0.61 0.155 200)');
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

  test('pixels outside the bound gamut are dimmed', async () => {
    const { canvas } = setup('#ff0000');
    await frames(2);
    const g = canvas.getContext('2d');
    const data = g?.getImageData(0, 0, canvas.width, canvas.height).data;
    expect(data).toBeDefined();
    if (!data) return;
    const alphaAt = (x: number, y: number): number => data[(y * canvas.width + x) * 4 + 3] ?? -1;
    expect(alphaAt(0, 50)).toBe(255);
    expect(alphaAt(canvas.width - 1, 50)).toBe(64);
  });
});
