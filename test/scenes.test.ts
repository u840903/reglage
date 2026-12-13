import { describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import { internals } from '../src/core/types.ts';
import {
  actions,
  changes,
  folder,
  number,
  onFinishChange,
  type Preset,
  type Presets,
  type PresetsControl,
  type PresetsOptions,
  persist,
  presets,
  reset,
  scenes,
} from '../src/index.ts';
import { fromPanel, sequence } from '../src/sequence.ts';
import { makePanel, q } from './helpers.ts';

function setup() {
  const p = makePanel();
  const light = folder(p, 'Light');
  const values = { bloom: 0.4, saturation: 0 };
  number(light, values, 'bloom', { min: 0, max: 4 });
  number(light, values, 'saturation', { min: 0, max: 1 });
  const engine = folder(p, 'Engine');
  const cost = { detail: 1 };
  number(engine, cost, 'detail', { min: 0, max: 4 });
  return { p, values, cost };
}

const LIST = {
  'Colour HD': {
    description: 'Saturated and heavy',
    values: { 'Light/saturation': 1, 'Light/bloom': 1, 'Engine/detail': 2 },
  },
  'Black & white LD': { values: { 'Engine/detail': 0.5 } },
};

const pressed = (p: { root: ShadowRoot }) =>
  [...p.root.querySelectorAll<HTMLButtonElement>('.rg-scene')]
    .filter((b) => b.getAttribute('aria-checked') === 'true')
    .map((b) => b.querySelector('b')?.textContent);

describe('scenes', () => {
  test('adds a first section with a row per scene, its name and description', () => {
    const { p } = setup();
    const c = scenes(p, LIST);
    expect(c.element.parentElement?.firstElementChild).toBe(c.element);
    expect(c.element.querySelector('summary')?.textContent).toContain('Scenes');
    const rows = [...c.element.querySelectorAll('.rg-scene')];
    expect(rows.map((r) => r.querySelector('b')?.textContent)).toEqual([
      'Colour HD',
      'Black & white LD',
    ]);
    expect(rows[0]?.querySelector('small')?.textContent).toBe('Saturated and heavy');
    expect(rows[1]?.querySelector('small')).toBeNull();
    expect(pressed(p)).toEqual([]);
  });

  test('applying sets the named values and puts the rest back, as user edits', () => {
    const { p, values, cost } = setup();
    const c = scenes(p, LIST);
    const finished = vi.fn();
    onFinishChange(p, finished);
    c.apply('Colour HD');
    expect(values).toEqual({ bloom: 1, saturation: 1 });
    expect(cost.detail).toBe(2);
    expect(finished).toHaveBeenCalledTimes(3);
    expect(pressed(p)).toEqual(['Colour HD']);
    c.apply('Black & white LD');
    expect(values).toEqual({ bloom: 0.4, saturation: 0 });
    expect(changes(p)).toEqual({ 'Engine/detail': 0.5 });
  });

  test('clicking a scene applies it, and an edit afterwards unmarks it', () => {
    const { p, values } = setup();
    scenes(p, LIST);
    q<HTMLButtonElement>(p.root, '.rg-scene').click();
    expect(values.saturation).toBe(1);
    expect(pressed(p)).toEqual(['Colour HD']);
    const box = q<HTMLInputElement>(p.root, '.rg-num');
    box.value = '2';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(values.bloom).toBe(2);
    expect(pressed(p)).toEqual([]);
  });

  test('marks the scene that restored values match, and persist saves an applied scene', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    store.set('k', JSON.stringify({ 'Engine/detail': 0.5 }));
    const { p } = setup();
    persist(p, { key: 'k', storage });
    const c = scenes(p, LIST);
    expect(pressed(p)).toEqual(['Black & white LD']);
    c.apply('Colour HD');
    await Promise.resolve();
    expect(JSON.parse(store.get('k') ?? '{}')['Light/saturation']).toBe(1);
  });

  test('a scene naming a missing control throws, and dispose removes the section', () => {
    const { p } = setup();
    expect(() => scenes(p, { Bad: { values: { 'Light/nope': 1 } } })).toThrow('Light/nope');
    const c = scenes(p, LIST);
    expect(() => c.apply('Missing')).toThrow('Missing');
    c.dispose();
    expect(c.element.isConnected).toBe(false);
    expect(() => c.dispose()).not.toThrow();
  });
});

describe('scenes with controls added afterwards', () => {
  test('a control added after scenes() is left alone and lets a scene match', () => {
    const { p, cost } = setup();
    const ctl = scenes(p, LIST);
    const late = { gain: 1 };
    number(folder(p, 'Late'), late, 'gain', { min: 0, max: 4 });
    late.gain = 3;
    p.refresh();
    ctl.apply('Black & white LD');
    expect(cost.detail).toBe(0.5);
    expect(late.gain).toBe(3);
    expect(pressed(p)).toEqual(['Black & white LD']);
  });
});

describe('scenes details', () => {
  test('a colour scene without alpha matches a colour that has one', () => {
    const p = makePanel();
    const look = { tint: { r: 1, g: 0, b: 0, a: 1 } };
    color(folder(p, 'Look'), look, 'tint');
    const ctl = scenes(p, { Blue: { values: { 'Look/tint': { r: 0, g: 0, b: 1 } } } });
    ctl.apply('Blue');
    expect(look.tint).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    expect(pressed(p)).toEqual(['Blue']);
  });

  test('a value its control rejects throws when scenes() is called', () => {
    const { p } = setup();
    expect(() => scenes(p, { Text: { values: { 'Engine/detail': 'high' } } })).toThrow(
      'Engine/detail',
    );
    expect(() => scenes(p, { Over: { values: { 'Light/saturation': 5 } } })).toThrow('rejects');
  });

  test('listen() readouts that no scene names keep their value and the scene still matches', () => {
    const { p } = setup();
    const stats = { fps: 60 };
    number(p, stats, 'fps').listen();
    const ctl = scenes(p, LIST);
    ctl.apply('Colour HD');
    expect(stats.fps).toBe(60);
    stats.fps = 59;
    p.refresh();
    ctl.refresh();
    expect(pressed(p)).toEqual(['Colour HD']);
  });

  test('paths in nested folders work more than one level down', () => {
    const p = makePanel();
    const deep = { amount: 0 };
    number(folder(folder(p, 'Outer'), 'Inner'), deep, 'amount', { min: 0, max: 1 });
    const ctl = scenes(p, { Full: { values: { 'Outer/Inner/amount': 1 } } });
    ctl.apply('Full');
    expect(deep.amount).toBe(1);
    expect(pressed(p)).toEqual(['Full']);
  });

  test('after a scene, Reset returns to the scene and stays disabled until a tweak', () => {
    const { p, values, cost } = setup();
    const ctl = scenes(p, LIST);
    actions(p);
    const resetAll = q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Reset all"]');
    ctl.apply('Colour HD');
    expect(resetAll.disabled).toBe(true);
    const box = q<HTMLInputElement>(p.root, '.rg-num');
    box.value = '3';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(values.bloom).toBe(3);
    expect(resetAll.disabled).toBe(false);
    resetAll.click();
    expect(values).toEqual({ bloom: 1, saturation: 1 });
    expect(cost.detail).toBe(2);
    expect(pressed(p)).toEqual(['Colour HD']);
    expect(resetAll.disabled).toBe(true);
  });

  test('with a key, the chosen scene is remembered, so Reset returns to it after a reload', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const first = setup();
    scenes(first.p, LIST, { key: 'pre', storage }).apply('Black & white LD');
    expect(store.get('pre')).toBe('Black & white LD');
    const { p, cost } = setup();
    scenes(p, LIST, { key: 'pre', storage });
    cost.detail = 3;
    reset(p);
    expect(cost.detail).toBe(0.5);
  });

  test('dispose() removes its onFinishChange listener', () => {
    const { p } = setup();
    const before = internals(p).finish.size;
    const ctl = scenes(p, LIST);
    expect(internals(p).finish.size).toBe(before + 1);
    ctl.dispose();
    expect(internals(p).finish.size).toBe(before);
  });

  test('rows are radios in a radio group, and arrow keys pick the next scene', () => {
    const { p, cost } = setup();
    const ctl = scenes(p, LIST);
    const body = q(ctl.element, '.rg-children');
    expect(body.getAttribute('role')).toBe('radiogroup');
    const rows = [...ctl.element.querySelectorAll<HTMLButtonElement>('.rg-scene')];
    expect(rows.map((r) => r.getAttribute('role'))).toEqual(['radio', 'radio']);
    expect(rows.map((r) => r.tabIndex)).toEqual([0, -1]);
    rows[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(cost.detail).toBe(0.5);
    expect(pressed(p)).toEqual(['Black & white LD']);
    expect(rows.map((r) => r.tabIndex)).toEqual([-1, 0]);
    expect(ctl.element.getRootNode() instanceof ShadowRoot && p.root.activeElement).toBe(rows[1]);
  });
});

describe('the presets alias', () => {
  test('presets() still works, titled "Presets"', () => {
    const { p, values } = setup();
    const c = presets(p, LIST);
    expect(c.element.querySelector('summary')?.textContent).toContain('Presets');
    c.apply('Colour HD');
    expect(values.saturation).toBe(1);
    expect(pressed(p)).toEqual(['Colour HD']);
  });

  test('presets() keeps a label it is given', () => {
    const { p } = setup();
    const c = presets(p, LIST, { label: 'Looks' });
    expect(c.element.querySelector('summary')?.textContent).toContain('Looks');
  });

  test('the old type names still compile', () => {
    const scene: Preset = { values: { 'Engine/detail': 1 } };
    const list: Presets = { One: scene };
    const options: PresetsOptions = { label: 'Old' };
    const { p } = setup();
    const c: PresetsControl = presets(p, list, options);
    expect(c.element.querySelector('summary')?.textContent).toContain('Old');
  });
});

describe('scenes while a sequence is engaged', () => {
  test('clicking a scene restores the rest values first, then applies the scene', () => {
    const { p, values, cost } = setup();
    const extra = { gain: 1 };
    number(p, extra, 'gain', { min: 0, max: 4 });
    const ctl = scenes(p, LIST);
    const player = sequence(fromPanel(p), {
      seconds: 4,
      keyframes: [{ at: 0, values: { 'Light/bloom': 3, 'Engine/detail': 4, gain: 3 } }],
    });
    const restored = vi.fn();
    player.onRestore(restored);
    player.apply(0);
    expect(values.bloom).toBe(3);
    expect(extra.gain).toBe(3);
    expect(player.engaged).toBe(true);
    q<HTMLButtonElement>(ctl.element, '.rg-scene:nth-child(2)').click();
    expect(restored).toHaveBeenCalledTimes(1);
    expect(player.engaged).toBe(false);
    // gain, which no scene names, is back at its rest value; the scene's values are applied.
    expect(extra.gain).toBe(1);
    expect(values.bloom).toBe(0.4);
    expect(cost.detail).toBe(0.5);
    expect(pressed(p)).toEqual(['Black & white LD']);
  });
});
