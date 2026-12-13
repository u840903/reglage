import { describe, expect, test } from 'vitest';
import { type Effect, fromObject, sequence } from '../src/sequence.ts';
import P, { DEFAULTS } from './reference/maze/params.ts';
import { createStory } from './reference/maze/story.ts';
import { storyDef } from './reference/maze/story-sequence.ts';

type Settings = Record<string, unknown>;
interface Glitch {
  t: number;
  d: number;
  k: number;
  seed: number;
}

const fromStory = (g: Glitch): number[] => [g.t, g.d, g.k, g.seed];
const fromEffect = (e: Effect): number[] => [e.at, e.length, e.strength, e.seed as number];

/** The first key where `a` and `b` differ by more than 1e-9, as a message, or undefined. */
function differ(a: Settings, b: Settings, frame: number): string | undefined {
  for (const key of Object.keys(a)) {
    const x = a[key];
    const y = b[key];
    const close = typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) <= 1e-9;
    if (!close && !Object.is(x, y)) return `frame ${frame}: ${key} is ${y}, story.js has ${x}`;
  }
  return undefined;
}

const CASES: [number, number, number][] = [];
for (const seconds of [15, 30, 45, 60]) {
  for (const seed of [0, 1, 7, 42]) CASES.push([seconds, seed, 1]);
}
CASES.push([30, 1, 0], [30, 1, 2]);

describe('the maze story on vippa/sequence (G6)', () => {
  test.each(CASES)(
    '%i s, seed %i, GLITCHES %i: every frame agrees with story.js',
    (seconds, seed, many) => {
      Object.assign(P, DEFAULTS, { GLITCHES: many });
      const start: Settings = { ...P };
      const story = createStory(seconds, seed);
      const obj: Settings = { ...DEFAULTS, GLITCHES: many };
      const player = sequence(fromObject(obj), storyDef(seconds, seed));
      // The export reads the effect list (for the sound) before playing.
      expect(player.effects.map(fromEffect)).toEqual((story.glitches as Glitch[]).map(fromStory));

      const last = seconds * 60;
      const firstPass: Settings[] = [];
      const storyStarted: number[][] = [];
      const started: number[][] = [];
      let mismatch: string | undefined;
      for (let i = 0; i <= last; i++) {
        const t = i / 60;
        for (const g of story.apply(t) as Glitch[]) storyStarted.push([i, ...fromStory(g)]);
        for (const e of player.apply(t).started) started.push([i, ...fromEffect(e)]);
        mismatch ??= differ(P, obj, i);
        firstPass.push({ ...obj });
      }
      expect(mismatch).toBeUndefined();
      expect(started).toEqual(storyStarted);
      if (many > 0) expect(started.length).toBeGreaterThan(5);

      // A second pass, as the export's video pass does: seek to 0, warm up at 0, then play.
      player.seek(0);
      expect(player.apply(0).started).toEqual([]);
      for (let i = 1; i <= last; i++) {
        player.apply(i / 60);
        mismatch ??= differ(firstPass[i] as Settings, obj, i);
      }
      expect(mismatch).toBeUndefined();

      story.restore();
      player.restore();
      expect(P).toEqual(start);
      expect(obj).toEqual(start);
    },
  );
});
