import type {
  Binding,
  Effect,
  Fade,
  Generator,
  Get,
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

/** Whether two values are the same: `Object.is`, or channel by channel for colour objects. */
export function same(a: unknown, b: unknown): boolean {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    return ['r', 'g', 'b', 'a'].every((c) => Object.is(x[c], y[c]));
  }
  return Object.is(a, b);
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
  readonly keys: string[];
  /** Keys that cut. */
  readonly cut: Set<string>;
  /** The value track at `t`. */
  track(t: number): Values;
  /** The value track with the winning effect laid over it, and the active effects. */
  at(t: number, effectsOn: boolean): { values: Values; active: Effect[] };
  /** Effects and triggers starting in `(t0, t1]`, or `[t0, t1]` with `inclusiveStart`. */
  between(
    t0: number,
    t1: number,
    inclusiveStart?: boolean,
  ): { effects: Effect[]; triggers: Trigger[] };
  /** A fresh random generator for `trigger`, the same on every firing. */
  rng(trigger: Trigger): () => number;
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
  const keys = [...segments.keys()];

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
  const seeds = new Map(
    triggers.map((tr, i) => [tr, (seed * 7919 + 17 + (i + 1) * 2654435761) >>> 0]),
  );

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

  const between = (
    t0: number,
    t1: number,
    inclusiveStart = false,
  ): { effects: Effect[]; triggers: Trigger[] } => {
    const inside = (x: { at: number }): boolean =>
      (x.at > t0 || (inclusiveStart && x.at === t0)) && x.at <= t1;
    return { effects: effects.filter(inside), triggers: triggers.filter(inside) };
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
    between,
    rng: (trigger) => rngOf(seeds.get(trigger) ?? 0),
  };
}
