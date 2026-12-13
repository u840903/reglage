import { afterEach, describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import { folder, number, scenes, select, text } from '../src/index.ts';
import { compile, rngOf, smoothstep } from '../src/sequence/compile.ts';
import {
  type Effect,
  fromObject,
  fromPanel,
  type Generator,
  type SequenceDef,
  sequence,
  type Trigger,
} from '../src/sequence.ts';
import { makePanel } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

/** An effect that sets `key` to `value` while it lasts. */
const effect = (at: number, length: number, strength: number, values: Record<string, unknown>) =>
  ({ at, length, strength, values: () => values }) as Effect;

describe('evaluation (G1)', () => {
  const def: SequenceDef = {
    seconds: 10,
    keyframes: [
      { at: 2, fade: 2, values: { a: 1 } },
      { at: 6, fade: 'since', values: { a: 4 } },
    ],
    effects: [effect(3, 1, 1, { b: 9 })],
  };

  test('at(t) depends only on t, not on earlier calls', () => {
    const p = sequence(fromObject({ a: 0, b: 0 }), def);
    p.at(10);
    const later = p.at(3);
    const fresh = sequence(fromObject({ a: 0, b: 0 }), def).at(3);
    expect(later).toEqual(fresh);
    expect(later.values).toEqual({ a: 1 + 3 * smoothstep(0.25), b: 9 });
  });

  test('track(t) is at(t) with effects off', () => {
    const c = compile(def, { a: 0, b: 0 }, fromObject({ a: 0, b: 0 }));
    for (const t of [0, 1, 2.5, 3.5, 5, 9]) {
      expect(c.at(t, false)).toEqual({ values: c.track(t), active: [] });
    }
  });

  test('at() writes nothing', () => {
    const obj = { a: 0, b: 0 };
    sequence(fromObject(obj), def).at(5);
    expect(obj).toEqual({ a: 0, b: 0 });
  });
});

describe('fades', () => {
  test('a number fade starts at at - fade and reaches its value at at', () => {
    const obj = { a: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 2, fade: 1, values: { a: 10 } }],
    });
    p.apply(0);
    expect(obj.a).toBe(0);
    p.apply(1);
    expect(obj.a).toBe(0);
    p.apply(1.5);
    expect(obj.a).toBeCloseTo(5, 12);
    p.apply(2);
    expect(obj.a).toBe(10);
    p.apply(3);
    expect(obj.a).toBe(10);
  });

  test('a fade of 0 cuts at the keyframe', () => {
    const obj = { a: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 2, fade: 0, values: { a: 10 } }],
    });
    p.apply(1.99);
    expect(obj.a).toBe(0);
    p.apply(2);
    expect(obj.a).toBe(10);
  });

  test("'since' eases from the previous keyframe that names the key", () => {
    const c = compile(
      {
        seconds: 10,
        fade: 'since',
        keyframes: [
          { at: 2, values: { a: 4 } },
          { at: 3, values: { b: 1 } },
          { at: 6, values: { a: 8 } },
        ],
      },
      { a: 0, b: 0 },
      fromObject({ a: 0, b: 0 }),
    );
    // The first keyframe eases from the rest value over [0, 2].
    expect(c.track(1).a).toBeCloseTo(2, 12);
    expect(c.track(2).a).toBe(4);
    // The second eases from 4 over [2, 6], ignoring the keyframe at 3 that doesn't name a.
    expect(c.track(4).a).toBeCloseTo(6, 12);
    expect(c.track(3.5).a).toBeCloseTo(4 + 4 * smoothstep(0.375), 12);
  });

  test('overlapping fades start from the value at their start', () => {
    const c = compile(
      {
        seconds: 10,
        keyframes: [
          { at: 4, fade: 4, values: { a: 8 } },
          { at: 5, fade: 3, values: { a: 0 } },
        ],
      },
      { a: 0 },
      fromObject({ a: 0 }),
    );
    const start = 8 * smoothstep(2 / 4);
    expect(c.track(2).a).toBeCloseTo(start, 12);
    expect(c.track(3.5).a).toBeCloseTo(start * (1 - smoothstep(1.5 / 3)), 12);
    expect(c.track(5).a).toBe(0);
  });

  test('a custom ease shapes the fade', () => {
    const c = compile(
      { seconds: 4, keyframes: [{ at: 2, fade: 2, ease: (x) => x, values: { a: 1 } }] },
      { a: 0 },
      fromObject({ a: 0 }),
    );
    expect(c.track(0.5).a).toBeCloseTo(0.25, 12);
  });

  test('null goes back to the rest value, through both bindings', () => {
    const def: SequenceDef = {
      seconds: 4,
      keyframes: [
        { at: 1, values: { 'Look/a': 5 } },
        { at: 2, values: { 'Look/a': null } },
      ],
    };
    const obj = { a: 3 };
    const p = sequence(fromObject(obj), def);
    p.apply(1);
    expect(obj.a).toBe(5);
    p.apply(2);
    expect(obj.a).toBe(3);

    const panel = makePanel();
    const shown = { a: 3 };
    number(folder(panel, 'Look'), shown, 'a', { min: 0, max: 10 });
    const q = sequence(fromPanel(panel), def);
    q.apply(1);
    expect(shown.a).toBe(5);
    q.apply(2);
    expect(shown.a).toBe(3);
  });

  test('strings, booleans and cut keys switch at arrival and are reported in changed', () => {
    const obj = { mode: 'a', on: false, count: 1, a: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      fade: 2,
      cut: ['count'],
      keyframes: [{ at: 2, values: { mode: 'b', on: true, count: 5, a: 1 } }],
    });
    expect(p.apply(1).changed).toEqual([]);
    expect(obj).toEqual({ mode: 'a', on: false, count: 1, a: 0.5 });
    const r = p.apply(2);
    expect(obj).toEqual({ mode: 'b', on: true, count: 5, a: 1 });
    expect(r.changed.sort()).toEqual(['count', 'mode', 'on']);
    expect(p.apply(3).changed).toEqual([]);
    expect(p.restore().changed.sort()).toEqual(['count', 'mode', 'on']);
    expect(obj).toEqual({ mode: 'a', on: false, count: 1, a: 0 });
  });

  test('the first apply(0) with no keyframe at 0 reports changed: []', () => {
    const obj = { mode: 'a' };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 2, values: { mode: 'b' } }],
    });
    expect(p.apply(0)).toEqual({ changed: [], started: [], active: [], seek: false });
  });

  test('keyframe times snap to frames: 1.004 s is 1 s at 60 fps', () => {
    const obj = { a: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 1.004, values: { a: 1 } }],
    });
    p.apply(1);
    expect(obj.a).toBe(1);
    const coarse = sequence(fromObject({ a: 0 }), {
      seconds: 4,
      fps: 10,
      keyframes: [{ at: 1.04, values: { a: 1 } }],
    });
    expect(coarse.at(1).values.a).toBe(1);
  });
});

describe('scene keyframes', () => {
  test("a keyframe naming a scene sets that scene's values and leaves Reset's base alone", () => {
    const p = makePanel();
    const look = { sat: 0.2, gain: 1 };
    const f = folder(p, 'Look');
    number(f, look, 'sat', { min: 0, max: 1 });
    number(f, look, 'gain', { min: 0, max: 4 });
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const list = {
      Loud: { values: { 'Look/sat': 1, 'Look/gain': 3 } },
      Quiet: { values: { 'Look/sat': 0 } },
    };
    scenes(p, list, { key: 'scene', storage }).apply('Quiet');
    const base = look.gain;
    const player = sequence(fromPanel(p), {
      seconds: 4,
      scenes: list,
      keyframes: [{ at: 1, scene: 'Loud', values: { 'Look/gain': 2 } }],
    });
    player.apply(1);
    expect(look).toEqual({ sat: 1, gain: 2 });
    p.refresh();
    expect(store.get('scene')).toBe('Quiet');
    player.restore();
    expect(look).toEqual({ sat: 0, gain: base });
  });

  test('a keyframe naming an unknown scene throws', () => {
    expect(() =>
      sequence(fromObject({ a: 0 }), { seconds: 1, keyframes: [{ at: 0, scene: 'Nope' }] }),
    ).toThrow('Nope');
  });
});

describe('effects', () => {
  test('the strongest wins, using level(t); ties go to the earlier effect', () => {
    const obj = { g: 0 };
    const weak = effect(0, 2, 0.5, { g: 1 });
    const flicker: Effect = { ...effect(0.5, 2, 1, { g: 2 }), level: (t) => (t < 1 ? 0.1 : 1) };
    const tie = effect(1.2, 2, 1, { g: 3 });
    const p = sequence(fromObject(obj), { seconds: 4, effects: [tie, flicker, weak] });
    expect(p.at(0.7).values.g).toBe(1);
    expect(p.at(0.7).active).toEqual([weak, flicker]);
    expect(p.at(1.1).values.g).toBe(2);
    expect(p.at(1.3).values.g).toBe(2);
    expect(p.at(2.1).values.g).toBe(2);
    expect(p.at(2.6).values.g).toBe(3);
  });

  test('an effect with level 0 sets nothing', () => {
    const p = sequence(fromObject({ g: 0 }), {
      seconds: 1,
      effects: [effect(0, 1, 0, { g: 5 })],
    });
    expect(p.at(0.5).values).toEqual({});
  });

  test('effect-only keys go back to their rest value when the effect ends', () => {
    const obj = { g: 0.25 };
    const p = sequence(fromObject(obj), { seconds: 4, effects: [effect(1, 1, 1, { g: 1 })] });
    p.apply(0);
    p.apply(1.5);
    expect(obj.g).toBe(1);
    p.apply(2);
    expect(obj.g).toBe(0.25);
  });

  test('effects read the value track through get', () => {
    const obj = { a: 0, b: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 0, values: { a: 2 } }],
      effects: [
        {
          at: 0,
          length: 4,
          strength: 1,
          values: (get) => ({ b: (get('a') as number) * 10, a: (get('Look/a') as number) + 1 }),
        },
      ],
    });
    expect(p.at(1).values).toEqual({ a: 3, b: 20 });
  });

  test('muting removes the effects, and started is empty while muted', () => {
    const obj = { g: 0 };
    const e = effect(1, 2, 1, { g: 1 });
    const p = sequence(fromObject(obj), { seconds: 4, effects: [e] });
    p.apply(0);
    p.mute();
    const r = p.apply(1.5);
    expect(r.started).toEqual([]);
    expect(r.active).toEqual([]);
    expect(obj.g).toBe(0);
    p.mute(false);
    const s = p.apply(2);
    expect(s.active).toEqual([e]);
    expect(obj.g).toBe(1);
  });

  test('an effect that writes an unknown key throws', () => {
    const p = sequence(fromObject({ g: 0 }), {
      seconds: 4,
      effects: [effect(1, 1, 1, { nope: 1 })],
    });
    expect(() => p.apply(1.5)).toThrow('vippa: effect at 1 s writes nope, which nothing has');
  });
});

describe('classifying the effect track', () => {
  test('generate, then run, then values decides what an item is', () => {
    const run = vi.fn();
    const values = vi.fn(() => ({ g: 1 }));
    const generated: Effect = { at: 2, length: 1, strength: 1, values: () => ({ g: 2 }) };
    const gen = {
      at: 0,
      length: 1,
      strength: 1,
      run,
      values,
      generate: () => [generated],
    } as unknown as Generator;
    const trig = { at: 0, length: 1, strength: 1, run, values } as unknown as Trigger;
    const c = compile({ seconds: 4, effects: [gen, trig] }, { g: 0 }, fromObject({ g: 0 }));
    expect(c.effects).toEqual([generated]);
    expect(c.triggers).toEqual([trig]);
  });

  test('anything else throws, and so does a generator inside a generator', () => {
    const bad = { at: 0, values: () => ({}) } as unknown as Effect;
    expect(() => sequence(fromObject({}), { seconds: 1, effects: [bad] })).toThrow(
      'vippa: effect track item 0 is not an effect, a trigger or a generator',
    );
    const nested: Generator = { generate: () => [{ generate: () => [] } as unknown as Trigger] };
    expect(() => sequence(fromObject({}), { seconds: 1, effects: [nested] })).toThrow(
      'is not an effect',
    );
  });

  test('generators see the rest values, the seed and a seeded rng', () => {
    const seen: unknown[] = [];
    const gen: Generator = {
      generate: ({ seconds, seed, get, rng }) => {
        seen.push(seconds, seed, get('n'), rng());
        return [];
      },
    };
    sequence(fromObject({ n: 3 }), { seconds: 5, seed: 2, effects: [gen] });
    expect(seen).toEqual([5, 2, 3, rngOf(2 * 7919 + 17)()]);
  });
});

describe('triggers (G5)', () => {
  const setup = () => {
    const calls: [number, number][] = [];
    const def: SequenceDef = {
      seconds: 4,
      seed: 3,
      effects: [
        { at: 0, run: ({ t, rng }) => calls.push([t, rng()]) },
        { at: 2, run: ({ t, rng }) => calls.push([t, rng()]) },
        effect(0, 1, 1, { g: 1 }),
      ],
    };
    const obj = { g: 0 };
    return { calls, obj, p: sequence(fromObject(obj), def) };
  };

  test('the first apply(0) fires what is at 0 once; repeated apply(0) fires nothing', () => {
    const { calls, p } = setup();
    const first = p.apply(0);
    expect(calls.length).toBe(1);
    expect(first.started.length).toBe(1);
    expect(p.apply(0).started).toEqual([]);
    p.apply(0);
    expect(calls.length).toBe(1);
  });

  test('triggers fire in (t0, t1]; seek fires nothing', () => {
    const { calls, p } = setup();
    p.seek(1);
    expect(calls).toEqual([]);
    p.apply(1.9);
    expect(calls).toEqual([]);
    p.apply(2);
    expect(calls.map(([t]) => t)).toEqual([2]);
    p.seek(0);
    p.apply(0);
    expect(calls.length).toBe(1);
  });

  test('apply backwards throws, unless it is a declared wrap', () => {
    const { calls, p } = setup();
    p.apply(1);
    expect(() => p.apply(0.5)).toThrow('went back in time');
    p.apply(3);
    const r = p.apply(0.5, { wrap: true });
    // (1, 3] fired the trigger at 2. Then (3, 4] holds nothing, and [0, 0.5] holds the trigger
    // and the effect at 0. Triggers get the time of the frame that fires them.
    expect(calls.map(([t]) => t)).toEqual([3, 0.5]);
    expect(r.started.length).toBe(1);
  });

  test('after restore, a second pass fires the same triggers with the same numbers', () => {
    const { calls, p } = setup();
    for (let i = 0; i <= 240; i++) p.apply(i / 60);
    p.restore();
    const first = calls.splice(0);
    for (let i = 0; i <= 240; i++) p.apply(i / 60);
    expect(calls).toEqual(first);
    expect(first.length).toBe(2);
    expect(first[0]?.[1]).toBe(rngOf((3 * 7919 + 17 + 2654435761) >>> 0)());
  });

  test('a throwing trigger is reported and the others still run', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ran = vi.fn();
    const p = sequence(fromObject({}), {
      seconds: 1,
      effects: [
        {
          at: 0,
          run: () => {
            throw new Error('boom');
          },
        },
        { at: 0, run: ran },
      ],
    });
    p.apply(0);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('[vippa]', expect.any(Error));
  });
});

describe('engaging', () => {
  test('a value changed between two plays is where the next fade starts', () => {
    const obj = { a: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      keyframes: [{ at: 2, fade: 2, values: { a: 10 } }],
    });
    p.apply(1);
    expect(obj.a).toBe(5);
    p.restore();
    obj.a = 4;
    p.apply(1);
    expect(obj.a).toBe(7);
    p.restore();
    expect(obj.a).toBe(4);
  });

  test('a generator sees the new rest values', () => {
    const obj = { n: 1, g: 0 };
    const p = sequence(fromObject(obj), {
      seconds: 4,
      effects: [
        {
          generate: ({ get }) =>
            Array.from({ length: get('n') as number }, (_, i) => effect(i, 0.5, 1, { g: 1 })),
        },
      ],
    });
    expect(p.effects.length).toBe(1);
    obj.n = 3;
    expect(p.effects.length).toBe(3);
    p.apply(0);
    obj.n = 1;
    expect(p.effects.length).toBe(3);
  });

  test('a second player engaged on the same panel throws', () => {
    const panel = makePanel();
    number(panel, { a: 0 }, 'a');
    const def: SequenceDef = { seconds: 1, keyframes: [{ at: 0, values: { a: 1 } }] };
    const one = sequence(fromPanel(panel), def);
    const two = sequence(fromPanel(panel), def);
    one.apply(0);
    expect(() => two.apply(0)).toThrow('vippa: another sequence is engaged in this panel');
    expect(two.engaged).toBe(false);
    one.restore();
    expect(() => two.apply(0)).not.toThrow();
    two.restore();
  });

  test('restore() when not engaged returns an empty report', () => {
    const p = sequence(fromObject({ a: 0 }), { seconds: 1 });
    expect(p.restore()).toEqual({ changed: [], started: [], active: [], seek: true });
  });

  test('onRestore listeners hear every restore; a throwing one is reported', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = sequence(fromObject({ a: 0 }), { seconds: 1 });
    const cb = vi.fn();
    p.onRestore(() => {
      throw new Error('boom');
    });
    const off = p.onRestore(cb);
    p.apply(0);
    const r = p.restore();
    expect(cb).toHaveBeenCalledWith(r);
    expect(error).toHaveBeenCalled();
    off();
    p.apply(0);
    p.restore();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe('paused edits', () => {
  test('seek(t) writes the sequence over a paused edit', () => {
    const panel = makePanel();
    const obj = { a: 0, b: 0 };
    const ca = number(panel, obj, 'a', { min: 0, max: 10 });
    number(panel, obj, 'b', { min: 0, max: 10 });
    const p = sequence(fromPanel(panel), {
      seconds: 4,
      keyframes: [{ at: 2, fade: 2, values: { a: 10, b: 4 } }],
    });
    p.mute();
    p.seek(1);
    ca.set(9);
    p.seek(1);
    expect(obj).toEqual(p.at(1).values);
  });
});

describe('the same definition with and without a panel (G2)', () => {
  test('fromPanel and fromObject give equal values at sampled frames', () => {
    const make = () => ({
      sat: 0.2,
      mode: 'calm',
      tint: { r: 1, g: 0, b: 0, a: 1 },
      count: 2,
      seed: 0,
    });
    const obj = make();
    const panel = makePanel();
    const look = folder(panel, 'Look');
    number(look, obj, 'sat', { min: 0, max: 1 });
    color(look, obj, 'tint');
    const motion = folder(panel, 'Motion');
    select(motion, obj, 'mode', { options: ['calm', 'wild'] });
    number(motion, obj, 'count', { min: 0, max: 10, step: 1 });
    const clone = { ...obj, tint: { ...obj.tint } };
    const def: SequenceDef = {
      seconds: 6,
      seed: 5,
      fade: 'since',
      cut: ['Motion/count'],
      keyframes: [
        {
          at: 1,
          values: { 'Look/sat': 1, 'Motion/mode': 'wild', 'Look/tint': { r: 0, g: 0, b: 1 } },
        },
        { at: 3, values: { 'Look/sat': null, 'Motion/count': 7 } },
        { at: 5, values: { sat: 0.5 } },
      ],
      effects: [
        {
          at: 2,
          length: 2,
          strength: 1,
          values: (get) => ({ seed: (get('seed') as number) + 1, 'Look/sat': get('sat') }),
        },
      ],
    };
    const a = sequence(fromPanel(panel, obj), def);
    const b = sequence(fromObject(clone), def);
    for (let i = 0; i <= 360; i += 7) {
      a.apply(i / 60);
      b.apply(i / 60);
      expect(obj).toEqual(clone);
    }
    expect(obj.tint).not.toBe(clone.tint);
    a.restore();
    b.restore();
    expect(obj).toEqual(make());
    expect(clone).toEqual(make());
  });

  test('fromPanel resolves a path, a unique control name, then an object key', () => {
    const panel = makePanel();
    const obj = { a: 0, extra: 0 };
    number(folder(panel, 'F'), obj, 'a');
    const b = fromPanel(panel, obj);
    expect(b.key('F/a')).toBe('F/a');
    expect(b.key('a')).toBe('F/a');
    expect(b.key('G/extra')).toBe('extra');
    expect(b.key('missing')).toBeUndefined();
    expect(Object.keys(b.snapshot()).sort()).toEqual(['F/a', 'extra']);
  });
});

describe('the effect list (G4)', () => {
  test('player.effects is readable before the first apply', () => {
    const e = effect(1, 1, 1, { g: 1 });
    const p = sequence(fromObject({ g: 0 }), { seconds: 2, effects: [e] });
    expect(p.effects).toEqual([e]);
    expect(p.engaged).toBe(false);
  });

  test('a report has changed, started, active and seek', () => {
    const e = effect(1, 1, 1, { mode: 'b' });
    const p = sequence(fromObject({ mode: 'a' }), { seconds: 2, effects: [e] });
    p.apply(0.5);
    expect(p.apply(1.2)).toEqual({ changed: ['mode'], started: [e], active: [e], seek: false });
    expect(p.seek(1.5)).toEqual({ changed: [], started: [], active: [e], seek: true });
    expect(p.seek(1.9)).toMatchObject({ seek: true });
    expect(p.restore()).toEqual({ changed: ['mode'], started: [], active: [], seek: true });
  });
});

describe('errors', () => {
  test('unknown keys, rejected values and bad lengths throw', () => {
    expect(() =>
      sequence(fromObject({ a: 0 }), { seconds: 1, keyframes: [{ at: 0.5, values: { b: 1 } }] }),
    ).toThrow('vippa: keyframe at 0.5 s names b, which nothing has');
    expect(() =>
      sequence(fromObject({ a: 0 }), { seconds: 1, keyframes: [{ at: 0, values: { a: 'x' } }] }),
    ).toThrow('rejects');
    expect(() => sequence(fromObject({ a: 0 }), { seconds: 0 })).toThrow('positive');
    expect(() => sequence(fromObject({ a: 0 }), { seconds: 1, cut: ['b'] })).toThrow('b');
  });

  test('a value its control rejects, and an ambiguous name, throw', () => {
    const panel = makePanel();
    const one = { a: 0 };
    const two = { a: 0, s: 'x' };
    number(folder(panel, 'One'), one, 'a', { min: 0, max: 1 });
    number(folder(panel, 'Two'), two, 'a', { min: 0, max: 1 });
    text(panel, two, 's');
    const b = fromPanel(panel);
    expect(() => sequence(b, { seconds: 1, keyframes: [{ at: 0, values: { a: 1 } }] })).toThrow(
      'vippa: a matches several controls; use its path',
    );
    expect(() =>
      sequence(b, { seconds: 1, keyframes: [{ at: 0, values: { 'One/a': 5 } }] }),
    ).toThrow('rejects');
    expect(() => sequence(b, { seconds: 1, keyframes: [{ at: 0, values: { s: 3 } }] })).toThrow(
      'rejects',
    );
  });
});
