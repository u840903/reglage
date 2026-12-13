// The maze's story (story.js) written for vippa/sequence: the same arc, keyframes and glitches.
// Keyframes are at shares of the clip (the named ones are seconds), each setting easing from
// the previous keyframe that names it ('since'). Glitches are effects from one generator.
import type { Effect, Generator, SequenceDef, Values } from '../../../src/sequence.ts';

export const HOOK = 5; // seconds of glitching in full colour at the start, before it goes grey
export const OUT = 4; // seconds of the glitch storm at the end, back into the opening's colour
const LOUD = { SATURATION: 1, COLOR_GAIN: 2.4, HUE_DRIFT: 4 };
const GREY = { SATURATION: 0, COLOR_GAIN: null, HUE_DRIFT: 0 };
// [share of the clip, or a named time; values]
// biome-ignore format: one keyframe per line, as in story.js
const KEYS: [number | string, Values][] = [
  [0, LOUD], ['hook', LOUD], ['grey', GREY], ['out', GREY], ['last', LOUD],
  [0, { WORM: 0, WORM_Z: 0 }],
  [0.2, { SATURATION: 0, HUE_DRIFT: 0, WANDER: 0, NOISE: 0, DRIFT: 0, STREAK: 0.21, BLOOM: 0.4, WORM: 0, WORM_Z: 0 }],
  [0.38, { SATURATION: 1, HUE_DRIFT: 1.5, WORM: 0.3, WORM_Z: 0.2 }],
  [0.62, { SATURATION: 1, WANDER: 1, NOISE: 0.4, DRIFT: 0.4, STREAK: 0.5, BLOOM: 0.8, HUE_DRIFT: 3, WORM: null, WORM_Z: null }],
  [0.78, { SATURATION: 1, WANDER: 0.3, NOISE: 0.1, DRIFT: 0.1, STREAK: 0.3, BLOOM: 0.5, HUE_DRIFT: 1, WORM: 0.35, WORM_Z: 0.25 }],
  [0.9, { SATURATION: 0, HUE_DRIFT: 0, WORM: 0, WORM_Z: 0 }],
];
// Glitches per second through the clip (shares of it), times GLITCHES.
// biome-ignore format: a table
const GLITCH_RATE = [[0, 0.08], [0.07, 0.08], [0.22, 0.1], [0.3, 0.4], [0.45, 0.8], [0.6, 1.4], [0.72, 0.6], [0.86, 0.2], [0.92, 0.8], [1, 3]] as const;

/** Flickers a glitch on and off: 1 or 0.35. */
const flicker = (t: number, seed: number): number =>
  Math.abs((Math.sin(Math.floor(t * 30) * 12.9898 + seed) * 43758.5453) % 1) > 0.3 ? 1 : 0.35;

/** A glitch: the picture tears and dims while it lasts, flickering. */
const glitch = (at: number, length: number, strength: number, seed: number): Effect => ({
  at,
  length,
  strength,
  seed,
  level: (t) => strength * flicker(t, seed),
  values(get, _effect, t) {
    const g = strength * flicker(t, seed);
    return {
      GLITCH: g,
      GLITCH_SEED: seed + Math.floor(t * 12),
      REVEAL: (get('REVEAL') as number) * (1 - 0.45 * g), // particles drop out
      EXPOSURE: (get('EXPOSURE') as number) * (1 - 0.5 * g), // and it dims
    };
  },
});

/** story.js's glitchesFor: few while calm, a storm while lively, and fixed ones in place. */
const glitches = (hook: number, out: number): Generator => ({
  generate({ seconds, get, rng: R }) {
    const many = get('GLITCHES') as number;
    const list: Effect[] = [];
    const add = (t: number, d: number, k: number, seed: number) => list.push(glitch(t, d, k, seed));
    const rate = (x: number): number => {
      let i = 0;
      while (i < GLITCH_RATE.length - 2 && (GLITCH_RATE[i + 1]?.[0] ?? 1) <= x) i++;
      const [x0, r0] = GLITCH_RATE[i] ?? [0, 0];
      const [x1, r1] = GLITCH_RATE[i + 1] ?? [1, 0];
      return (r0 + (r1 - r0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))) * many;
    };
    for (let t = hook + 0.5; t < seconds; ) {
      const r = rate(t / seconds);
      t += r > 0 ? -Math.log(1 - R()) / Math.max(r, 0.02) : seconds;
      if (t >= seconds || r <= 0) break;
      const k = 0.25 + 0.75 * R() * R() + (t / seconds > 0.45 && t / seconds < 0.75 ? 0.2 : 0);
      add(t, 0.05 + 0.4 * R() * R(), Math.min(1, k), Math.floor(R() * 1000));
    }
    if (many > 0) {
      add(0, 0.25, 1, 3); // the hook: a hard one at once, on the loop's seam
      add(Math.min(0.5, seconds * 0.05), 0.5, 1, 3);
      for (let t = 1.3; t < hook - 0.3; t += 0.35 + 0.5 * R())
        add(t, 0.08 + 0.3 * R(), 0.5 + 0.5 * R(), Math.floor(R() * 1000));
      add(hook - 0.5, 0.6, 1, 5); // the snap to grey
      // a small one every four to five seconds after, until the colour comes
      for (let t = hook + 2; t < seconds * 0.28; t += 4 + R())
        add(t, 0.06 + 0.12 * R(), 0.35 + 0.3 * R(), Math.floor(R() * 1000));
      add(seconds * 0.3, 0.7, 1, 7); // the colour breaks in
      // the end: a storm of glitches as it goes to black
      for (let t = seconds - out; t < seconds - 0.5; t += 0.15 + 0.35 * R())
        add(t, Math.min(0.1 + 0.35 * R(), seconds - t), 0.6 + 0.4 * R(), Math.floor(R() * 1000));
      add(seconds - 0.3, 0.3, 1, 3); // a hard one on the last frames, into the first
    }
    return list;
  },
});

/** The story for a clip of `seconds`. */
export function storyDef(seconds: number, seed = 0): SequenceDef {
  const hook = Math.min(HOOK, seconds * 0.2);
  const out = Math.min(OUT, seconds * 0.15);
  const named: Record<string, number> = {
    hook: hook - 0.5,
    grey: hook,
    out: seconds - out,
    last: seconds - 0.3,
  };
  return {
    seconds,
    seed,
    fade: 'since',
    keyframes: KEYS.map(([at, values]) => ({
      at: typeof at === 'string' ? (named[at] ?? 0) : at * seconds,
      values,
    })),
    effects: [glitches(hook, out)],
  };
}
