import { type Color, converter, inGamut } from 'culori/fn';
import { fmt } from './format.js';

export interface PickerColor {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

export interface PickerContext {
  root: ShadowRoot;
  signal: AbortSignal;
  hasAlpha: boolean;
  gamut: 'rgb' | 'p3' | null;
  onInput(c: PickerColor, final: boolean): void;
}

export interface Picker {
  /** Resets the OKLCH state. An undefined hue keeps the picker's own hue. */
  setColor(c: { l: number; c: number; h: number | undefined; alpha: number }): void;
  isDragging(): boolean;
}

type Rgb = { r: number; g: number; b: number };

const W = 160;
const H = 100;
const MAX_C = 0.4;
const CHANNELS = ['l', 'c', 'h', 'alpha'] as const;
const LABELS = ['lightness', 'chroma', 'hue', 'alpha'];
const MAXES = [1, MAX_C, 360, 1];

const clamp = (v: number, hi = 1): number => Math.min(hi, Math.max(0, v));
export const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]>,
): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props);

/** Builds the lightness/chroma area and the channel sliders inside `section`. */
export function createPicker(section: HTMLElement, ctx: PickerContext): Picker {
  const { signal } = ctx;
  const state: PickerColor = { l: 0.5, c: 0, h: 0, alpha: 1 };
  let dragging = false;
  let drawnHue = Number.NaN;
  let frame = 0;
  let g2d: CanvasRenderingContext2D | null | undefined;
  let p3 = false;
  const on = <E extends Event>(el: HTMLElement, type: string, fn: (e: E) => void): void =>
    el.addEventListener(type, fn as EventListener, { signal });
  const emit = (final: boolean): void => ctx.onInput({ ...state }, final);

  const area = make('div', { className: 'rg-area' });
  const canvas = make('canvas', { width: W, height: H, tabIndex: 0 });
  canvas.setAttribute('aria-label', 'lightness and chroma');
  const handle = make('div', { className: 'rg-handle' });
  area.append(canvas, handle);
  section.append(area);

  const inputs = CHANNELS.slice(0, ctx.hasAlpha ? 4 : 3).map((channel, i) => {
    const input = make('input', {
      type: 'range',
      min: '0',
      max: String(MAXES[i]),
      step: i === 2 ? '0.1' : '0.001',
    });
    input.setAttribute('aria-label', LABELS[i] ?? channel);
    const slide = (final: boolean): void => {
      state[channel] = Number(input.value);
      sync(input);
      emit(final);
    };
    on(input, 'input', () => slide(false));
    on(input, 'change', () => slide(true));
    section.append(input);
    return input;
  });

  const draw = (): void => {
    if (g2d === undefined) {
      const wantP3 = typeof matchMedia === 'function' && matchMedia('(color-gamut: p3)').matches;
      g2d = canvas.getContext('2d', wantP3 ? { colorSpace: 'display-p3' } : undefined);
      p3 = g2d?.getContextAttributes?.().colorSpace === 'display-p3';
    }
    if (!g2d) return;
    drawnHue = state.h;
    const img = g2d.createImageData(W, H, p3 ? { colorSpace: 'display-p3' } : undefined);
    const toDisplay = converter(p3 ? 'p3' : 'rgb') as unknown as (c: Color) => Rgb;
    const test = ctx.gamut ? inGamut(ctx.gamut) : null;
    const px = { mode: 'oklch' as const, l: 0, c: 0, h: state.h };
    let i = 0;
    for (let y = 0; y < H; y++) {
      px.l = 1 - y / (H - 1);
      for (let x = 0; x < W; x++) {
        px.c = (x / (W - 1)) * MAX_C;
        const d = toDisplay(px);
        img.data.set(
          [clamp(d.r) * 255, clamp(d.g) * 255, clamp(d.b) * 255, test && !test(px) ? 64 : 255],
          i,
        );
        i += 4;
      }
    }
    g2d.putImageData(img, 0, 0);
  };
  signal.addEventListener('abort', () => cancelAnimationFrame(frame));

  const sync = (skip?: HTMLInputElement): void => {
    const { l, c, h } = state;
    const o = (l: number, c: number, h: number, a = ''): string =>
      `oklch(${fmt(l, 4)} ${fmt(c, 4)} ${fmt(h, 2)}${a})`;
    const tracks = [
      [o(0, c, h), o(1, c, h)],
      [o(l, 0, h), o(l, MAX_C, h)],
      [0, 90, 180, 270, 360].map((d) => o(l, c, d)),
      [o(l, c, h, ' / 0'), o(l, c, h)],
    ];
    inputs.forEach((input, i) => {
      if (input !== skip) input.value = String(state[CHANNELS[i] ?? 'l']);
      input.style.setProperty(
        '--rg-track',
        `linear-gradient(in oklch to right, ${tracks[i]?.join(', ')})`,
      );
    });
    handle.style.setProperty('left', `${clamp(c / MAX_C) * 100}%`);
    handle.style.setProperty('top', `${clamp(1 - l) * 100}%`);
    if (frame === 0 && !Object.is(h, drawnHue) && !signal.aborted) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!Object.is(state.h, drawnHue)) draw();
      });
    }
  };

  const point = (e: PointerEvent, final: boolean): void => {
    const r = canvas.getBoundingClientRect();
    state.c = clamp((e.clientX - r.left) / r.width) * MAX_C;
    state.l = 1 - clamp((e.clientY - r.top) / r.height);
    sync();
    emit(final);
  };
  on<PointerEvent>(canvas, 'pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    canvas.focus();
    dragging = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured.
    }
    point(e, false);
  });
  on<PointerEvent>(canvas, 'pointermove', (e) => {
    if (dragging) point(e, false);
  });
  const end = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (e.type === 'pointerup') point(e, true);
    else emit(true);
  };
  on(canvas, 'pointerup', end);
  on(canvas, 'pointercancel', end);
  on<KeyboardEvent>(canvas, 'keydown', (e) => {
    const i = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].indexOf(e.key);
    if (i < 0) return;
    e.preventDefault();
    const delta = (i % 2 ? 1 : -1) * (e.shiftKey ? 10 : 1);
    if (i < 2) state.c = clamp(state.c + delta * 0.005, MAX_C);
    else state.l = clamp(state.l + delta * 0.01);
    sync();
    emit(true);
  });

  sync();
  return {
    setColor(c) {
      Object.assign(state, c, { h: c.h ?? state.h });
      sync();
    },
    isDragging: () => dragging,
  };
}
