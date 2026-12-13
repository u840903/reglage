import { describe, expect, test, vi } from 'vitest';
import { changes, folder, number, onFinishChange, persist, presets } from '../src/index.ts';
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
  [...p.root.querySelectorAll<HTMLButtonElement>('.rg-preset')]
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.querySelector('b')?.textContent);

describe('presets', () => {
  test('adds a first section with a row per preset, its name and description', () => {
    const { p } = setup();
    const c = presets(p, LIST);
    expect(c.element.parentElement?.firstElementChild).toBe(c.element);
    expect(c.element.querySelector('summary')?.textContent).toContain('Presets');
    const rows = [...c.element.querySelectorAll('.rg-preset')];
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
    const c = presets(p, LIST);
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

  test('clicking a preset applies it, and an edit afterwards unmarks it', () => {
    const { p, values } = setup();
    presets(p, LIST);
    q<HTMLButtonElement>(p.root, '.rg-preset').click();
    expect(values.saturation).toBe(1);
    expect(pressed(p)).toEqual(['Colour HD']);
    const box = q<HTMLInputElement>(p.root, '.rg-num');
    box.value = '2';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(values.bloom).toBe(2);
    expect(pressed(p)).toEqual([]);
  });

  test('marks the preset that restored values match, and persist saves an applied preset', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    store.set('k', JSON.stringify({ 'Engine/detail': 0.5 }));
    const { p } = setup();
    persist(p, { key: 'k', storage });
    const c = presets(p, LIST);
    expect(pressed(p)).toEqual(['Black & white LD']);
    c.apply('Colour HD');
    await Promise.resolve();
    expect(JSON.parse(store.get('k') ?? '{}')['Light/saturation']).toBe(1);
  });

  test('a preset naming a missing control throws, and dispose removes the section', () => {
    const { p } = setup();
    expect(() => presets(p, { Bad: { values: { 'Light/nope': 1 } } })).toThrow('Light/nope');
    const c = presets(p, LIST);
    expect(() => c.apply('Missing')).toThrow('Missing');
    c.dispose();
    expect(c.element.isConnected).toBe(false);
    expect(() => c.dispose()).not.toThrow();
  });
});

describe('presets with controls added afterwards', () => {
  test('a control added after presets() still resets and still lets a preset match', async () => {
    const { p, cost } = setup();
    const ctl = presets(p, LIST);
    const late = { gain: 1 };
    number(folder(p, 'Late'), late, 'gain', { min: 0, max: 4 });
    ctl.apply('Black & white LD');
    expect(cost.detail).toBe(0.5);
    expect(pressed(p)).toEqual(['Black & white LD']);
    late.gain = 3;
    p.refresh();
    ctl.apply('Black & white LD');
    expect(late.gain).toBe(1);
  });
});
