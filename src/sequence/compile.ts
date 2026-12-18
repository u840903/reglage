import { report } from '../core/control.js';
import type {
  Binding,
  Effect,
  Fade,
  Generator,
  Get,
  Report,
  SequenceDef,
  Trigger,
  Values,
} from './types.js';

/** Eases 0 to 1 with zero slope at both ends. */
export const smoothstep = (x: number): number => x * x * (3 - 2 * x);

/** A seeded linear congruential generator returning numbers in [0, 1). */
export function rngOf(state: number): () => number {
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const CHANNELS = ['r', 'g', 'b', 'a'];

/** Whether two values are the same: `Object.is`, or channel by channel for colour objects. */
export function same(a: unknown, b: unknown): boolean {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    for (const c of CHANNELS) if (!Object.is(x[c], y[c])) return false;
    return true;
  }
  return Object.is(a, b);
}

// Shared and frozen: the common frame starts and changes nothing.
export const NONE = Object.freeze([]) as unknown as never[];

/** The report of a restore that changed the cut or non-number keys `changed`. */
export const restored = (changed: string[] = NONE): Report => ({
  changed,
  started: NONE,
  active: NONE,
  seek: true,
});

/** The items of `list`, sorted by `at`, in `(t0, t1]`, or `[t0, t1]` with `inclusive`. */
function slice<T extends { at: number }>(list: T[], t0: number, t1: number, inclusive: boolean) {
  let out: T[] = NONE;
  for (const x of list) {
    if (x.at > t1) break;
    if (x.at > t0 || (inclusive && x.at === t0)) {
      if (out === NONE) out = [];
      out.push(x);
    }
  }
  return out;
}

/**
 * Lays the keys of `values` outside `known` (an effect's own) into `out`, tracked in `effectKeys`;
 * those of the last frame that are gone get their rest values and leave `effectKeys`.
 */
export function carry(
  values: Values,
  known: ReadonlySet<string>,
  effectKeys: Set<string>,
  rest: Values,
  out: Values = values,
): void {
  for (const key of effectKeys) {
    if (!Object.hasOwn(values, key)) {
      out[key] = rest[key];
      effectKeys.delete(key);
    }
  }
  for (const key in values) {
    if (!known.has(key)) {
      out[key] = values[key];
      effectKeys.add(key);
    }
  }
}

/** Puts `rest` back and releases the binding; reports the cut or non-number `keys` it changed. */
export function restoreRest(
  binding: Binding,
  rest: Values,
  keys: Iterable<string>,
  cut: ReadonlySet<string>,
): Report {
  const changed: string[] = [];
  for (const key of keys) {
    if ((cut.has(key) || typeof rest[key] !== 'number') && !same(binding.read(key), rest[key])) {
      changed.push(key);
    }
  }
  binding.restore(rest);
  binding.release();
  return restored(changed);
}

interface Segment {
  /** Keyframe time. */
  T: number;
  /** Fade start. */
  s: number;
  v: unknown;
  from: unknown;
  ease: (x: number) => number;
}

export interface Compiled {
  readonly seconds: number;
  readonly fps: number;
  /** Effects, sorted by start. */
  readonly effects: Effect[];
  /** Triggers, sorted by time. */
  readonly triggers: Trigger[];
  /** Every key the value track names. */
  readonly keys: ReadonlySet<string>;
  /** Keys that cut. */
  readonly cut: Set<string>;
  /** The value track at `t`. */
  track(t: number): Values;
  /** The value track with the winning effect laid over it, and the active effects. */
  at(t: number, effectsOn: boolean): { values: Values; active: Effect[] };
  /**
   * Runs the triggers starting in `(from, t]` (`[from, t]` with `inclusive`), or with `wrap` in
   * the rest of the loop and then `[0, t]`, and returns the effects starting there. A trigger's
   * throw is reported, not raised.
   */
  advance(from: number, t: number, wrap: boolean, inclusive: boolean): Effect[];
}

const isFn = (x: unknown): boolean => typeof x === 'function';
const isNum = (x: unknown): x is number => typeof x === 'number';

/** Compiles `def` against the rest values `rest`, with keys resolved through `binding`. */
export function compile(def: SequenceDef, rest: Values, binding: Binding): Compiled {
  const { seconds } = def;
  if (!isNum(seconds) || !(seconds > 0)) {
    throw new Error('vippa: a sequence needs a positive number of seconds');
  }
  const fps = def.fps ?? 60;
  const seed = def.seed ?? 0;
  const resolved = new Map<string, string | undefined>();
  const resolve = (name: string): string | undefined => {
    if (!resolved.has(name)) resolved.set(name, binding.key(name));
    return resolved.get(name);
  };
  const cut = new Set<string>();
  for (const name of def.cut ?? []) {
    const key = resolve(name);
    if (key === undefined) throw new Error(`vippa: cut names ${name}, which nothing has`);
    cut.add(key);
  }

  // Keyframes: snapped, stably sorted, each with its values by canonical key.
  const frames = (def.keyframes ?? [])
    .map((kf) => {
      const at = Math.round(kf.at * fps) / fps;
      let named: Values = {};
      if (kf.scene !== undefined) {
        const scene = def.scenes?.[kf.scene];
        if (!scene) throw new Error(`vippa: keyframe at ${kf.at} s names no scene ${kf.scene}`);
        named = scene.values;
      }
      const values = new Map<string, unknown>();
      for (const [name, value] of Object.entries({ ...named, ...kf.values })) {
        const key = resolve(name);
        if (key === undefined) {
          throw new Error(`vippa: keyframe at ${kf.at} s names ${name}, which nothing has`);
        }
        if (value !== null && !binding.accepts(key, value)) {
          throw new Error(`vippa: keyframe at ${kf.at} s gives ${name} a value it rejects`);
        }
        values.set(key, value === null ? rest[key] : value);
      }
      return { at, values, fade: kf.fade ?? def.fade ?? 0, ease: kf.ease ?? smoothstep };
    })
    .sort((a, b) => a.at - b.at);

  /** The value of a key at `t`, from its segments, or `restValue` before any has started. */
  const value = (segs: Segment[], t: number, restValue: unknown): unknown => {
    for (let j = segs.length - 1; j >= 0; j--) {
      const g = segs[j] as Segment;
      if (t >= g.T) return g.v;
      if (g.s < t) {
        return (
          (g.from as number) +
          ((g.v as number) - (g.from as number)) * g.ease((t - g.s) / (g.T - g.s))
        );
      }
    }
    return restValue;
  };

  const segments = new Map<string, Segment[]>();
  for (const kf of frames) {
    for (const [key, v] of kf.values) {
      const segs = segments.get(key) ?? [];
      segments.set(key, segs);
      const prev = segs[segs.length - 1];
      const fade: Fade = kf.fade;
      let s = fade === 'since' ? (prev ? prev.T : 0) : kf.at - fade;
      if (cut.has(key) || !isNum(v)) s = kf.at;
      const from = s < kf.at ? value(segs, s, rest[key]) : v;
      if (!isNum(from)) s = kf.at;
      segs.push({ T: kf.at, s, v, from, ease: kf.ease });
    }
  }
  const keys = new Set(segments.keys());

  const track = (t: number): Values => {
    const out: Values = {};
    for (const [key, segs] of segments) out[key] = value(segs, t, rest[key]);
    return out;
  };

  // The effect track: generators run now, then everything is sorted by time.
  const effects: Effect[] = [];
  const triggers: Trigger[] = [];
  const restGet: Get = (name) => {
    const key = resolve(name);
    return key === undefined ? undefined : rest[key];
  };
  const classify = (item: unknown, index: number, nested: boolean): void => {
    const o = (item ?? {}) as Record<string, unknown>;
    const generator = isFn(o.generate);
    if (generator && !nested) {
      const made = (o as unknown as Generator).generate({
        seconds,
        seed,
        get: restGet,
        rng: rngOf(seed * 7919 + 17),
      });
      for (const [i, sub] of made.entries()) classify(sub, i, true);
    } else if (!generator && isFn(o.run)) {
      triggers.push(o as unknown as Trigger);
    } else if (
      !generator &&
      isFn(o.values) &&
      isNum(o.at) &&
      isNum(o.length) &&
      isNum(o.strength)
    ) {
      effects.push(o as unknown as Effect);
    } else {
      throw new Error(
        `vippa: effect track item ${index} is not an effect, a trigger or a generator`,
      );
    }
  };
  for (const [i, item] of (def.effects ?? []).entries()) classify(item, i, false);
  effects.sort((a, b) => a.at - b.at);
  triggers.sort((a, b) => a.at - b.at);

  const at = (t: number, effectsOn: boolean): { values: Values; active: Effect[] } => {
    const values = track(t);
    const active: Effect[] = [];
    if (!effectsOn) return { values, active };
    let winner: Effect | undefined;
    let best = 0;
    for (const e of effects) {
      if (e.at > t) break;
      if (t >= e.at + e.length) continue;
      active.push(e);
      const level = e.level ? e.level(t) : e.strength;
      if (level > best) {
        best = level;
        winner = e;
      }
    }
    if (winner) {
      // Called before any effect value is laid over, so it reads the value track.
      const get: Get = (name) => {
        const key = resolve(name);
        return key !== undefined && segments.has(key) ? values[key] : restGet(name);
      };
      for (const [name, v] of Object.entries(winner.values(get, winner, t))) {
        const key = resolve(name);
        if (key === undefined) {
          throw new Error(`vippa: effect at ${winner.at} s writes ${name}, which nothing has`);
        }
        values[key] = v;
      }
    }
    return { values, active };
  };

  /** Runs the triggers in `(t0, t1]` (or `[t0, t1]`) at `t`; returns the effects there. */
  const span = (t0: number, t1: number, inclusive: boolean, t: number): Effect[] => {
    for (const trigger of slice(triggers, t0, t1, inclusive)) {
      try {
        const i = triggers.indexOf(trigger) + 1;
        trigger.run({ t, rng: rngOf((seed * 7919 + 17 + i * 2654435761) >>> 0) });
      } catch (error) {
        report(error);
      }
    }
    return slice(effects, t0, t1, inclusive);
  };

  return {
    seconds,
    fps,
    effects,
    triggers,
    keys,
    cut,
    track,
    at,
    advance: (from, t, wrap, inclusive) =>
      wrap
        ? span(from, seconds, false, t).concat(span(0, t, true, t))
        : span(from, t, inclusive, t),
  };
}
