import { afterEach, describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import { engaged } from '../src/controls/state.ts';
import {
  actions,
  folder,
  number,
  onFinishChange,
  persist,
  reset,
  select,
  values,
} from '../src/index.ts';
import { fromPanel, type SequenceDef, sequence } from '../src/sequence.ts';
import { makePanel, q, setAndFire } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function memory(initial?: Record<string, unknown>) {
  const data = new Map<string, string>();
  if (initial) data.set('k', JSON.stringify(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const tick = (): Promise<void> => Promise.resolve();

const DEF: SequenceDef = {
  seconds: 4,
  fade: 'since',
  keyframes: [
    { at: 1, values: { 'Look/sat': 1, 'Look/tint': { r: 0, g: 0, b: 1 } } },
    { at: 3, values: { 'Look/sat': 0.5, 'Motion/mode': 'wild', 'Motion/speed': 4 } },
  ],
  effects: [
    {
      at: 2,
      length: 1,
      strength: 1,
      values: (get) => ({ 'Motion/speed': (get('speed') as number) + 5 }),
    },
  ],
};

function setup(saved?: Record<string, unknown>) {
  const p = makePanel();
  const settings = {
    sat: 0.2,
    tint: { r: 1, g: 0, b: 0, a: 1 },
    mode: 'calm',
    speed: 1,
  };
  const look = folder(p, 'Look');
  number(look, settings, 'sat', { min: 0, max: 1 });
  color(look, settings, 'tint');
  const motion = folder(p, 'Motion');
  select(motion, settings, 'mode', { options: ['calm', 'wild'] });
  const speed = number(motion, settings, 'speed', { min: 0, max: 10 });
  const storage = memory(saved);
  persist(p, { key: 'k', storage });
  actions(p);
  const player = sequence(fromPanel(p, settings), DEF);
  return { p, settings, storage, speed, player, tint: settings.tint };
}

describe('engaged mode by hand', () => {
  test('persist saves nothing while the panel is engaged', async () => {
    const { p, storage, speed } = setup({ 'Look/sat': 0.3 });
    const before = storage.data.get('k');
    const slider = q<HTMLInputElement>(speed.element, 'input[type=range]');
    engaged.set(p.root, () => {});
    setAndFire(slider, '8', 'change');
    await tick();
    expect(storage.data.get('k')).toBe(before);
    engaged.delete(p.root);
    setAndFire(slider, '7', 'change');
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '{}')).toEqual({
      'Look/sat': 0.3,
      'Motion/speed': 7,
    });
  });

  test('reset calls the stop function instead of resetting, for a folder too', () => {
    const { p, settings } = setup();
    settings.speed = 7;
    const stop = vi.fn();
    engaged.set(p.root, stop);
    reset(p);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(settings.speed).toBe(7);
    engaged.delete(p.root);
    reset(p);
    expect(settings.speed).toBe(1);
  });
});

describe('engaged mode with a sequence (G3)', () => {
  test('play, pause, a paused edit, scrub and stop leave the stored JSON unchanged', async () => {
    const { p, storage, speed, player } = setup({ 'Look/sat': 0.3 });
    const before = storage.data.get('k');
    const finished = vi.fn();
    onFinishChange(p, finished);
    for (let i = 0; i <= 150; i += 5) player.apply(i / 60);
    await tick();
    expect(finished).not.toHaveBeenCalled();
    player.mute();
    player.seek(2.5);
    // A paused edit fires onFinishChange, but persist doesn't save it.
    const box = q<HTMLInputElement>(speed.element, 'input[type=range]');
    setAndFire(box, '9', 'change');
    expect(finished).toHaveBeenCalledTimes(1);
    expect(finished).toHaveBeenCalledWith(9, 'Motion/speed');
    await tick();
    expect(storage.data.get('k')).toBe(before);
    player.seek(1.5);
    player.restore();
    await tick();
    expect(storage.data.get('k')).toBe(before);
    expect(finished).toHaveBeenCalledTimes(1);
  });

  test('Reset is enabled while engaged, and restores the rest values in place', () => {
    const { p, settings, player, tint } = setup();
    const resetAll = q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Reset all"]');
    const resetLook = q<HTMLButtonElement>(p.root, '[title="Reset Look"]');
    expect(resetAll.disabled).toBe(true);
    player.seek(0);
    expect(resetAll.disabled).toBe(false);
    expect(resetLook.disabled).toBe(false);
    player.apply(0);
    player.apply(3);
    expect(settings).toMatchObject({ sat: 0.5, mode: 'wild', speed: 4 });
    expect(tint).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    // A folder's Reset stops the whole sequence.
    resetLook.click();
    expect(player.engaged).toBe(false);
    expect(settings).toEqual({
      sat: 0.2,
      tint: { r: 1, g: 0, b: 0, a: 1 },
      mode: 'calm',
      speed: 1,
    });
    expect(settings.tint).toBe(tint);
    expect(resetAll.disabled).toBe(true);
  });

  test('the free reset() stops the sequence too', () => {
    const { p, settings, player } = setup();
    const restored = vi.fn();
    player.onRestore(restored);
    player.apply(3);
    reset(p);
    expect(restored).toHaveBeenCalledTimes(1);
    expect(settings.sat).toBe(0.2);
    expect(player.engaged).toBe(false);
  });

  test('while paused at t, values() is at(t) laid over the rest values', () => {
    const { p, player } = setup();
    const rest = values(p);
    player.apply(0);
    player.apply(2.5);
    player.mute();
    for (const t of [2.5, 1.2, 3.5, 0]) {
      player.seek(t);
      const expected = { ...rest };
      for (const [key, value] of Object.entries(player.at(t).values)) {
        if (Object.hasOwn(rest, key)) {
          const old = rest[key];
          expected[key] = old && typeof old === 'object' ? { ...old, ...(value as object) } : value;
        }
      }
      expect(values(p)).toEqual(expected);
    }
    player.restore();
  });

  test('Copy copies the frame on screen', async () => {
    const { p, player } = setup();
    const write = vi.fn(async (_text: string) => {});
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
    player.apply(3);
    q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Copy all values"]').click();
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
    expect(JSON.parse(write.mock.calls[0]?.[0] ?? '{}')).toMatchObject({
      'Look/sat': 0.5,
      'Motion/mode': 'wild',
    });
    player.restore();
  });

  test('after restore(), a slider edit saves again', async () => {
    const { storage, speed, player } = setup();
    player.apply(1);
    player.restore();
    setAndFire(q<HTMLInputElement>(speed.element, 'input[type=range]'), '6', 'change');
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '{}')).toEqual({ 'Motion/speed': 6 });
  });
});
