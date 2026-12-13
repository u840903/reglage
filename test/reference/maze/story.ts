// @ts-nocheck
// biome-ignore-all lint: frozen copy of the maze's story.js
// Frozen reference: the maze's src/story.js (creations/001-maze), copied 2026-12-13.
// Edits to the original, and nothing else: (1) these header lines, with @ts-nocheck and
// the Biome suppression; (2) the import './flow/params.js' became './params.ts'; (3) `biome format --write`.
// No logic changes. The original story.js is 124 lines.
// The story arc of a clip: it opens full and glitching in loud colour (a hook: the first
// second decides if people stay), snaps to black and white, goes from grey to colour and
// gets lively in the middle, calms and drains of colour, and at the end a glitch storm
// brings the loud colour back. The last frame and the first are both mid-glitch in the same
// colours, so the loop cuts straight from the end to the start: no fades, no black.
// Only settings that change live are moved.
//
// Keyframes are at shares of the clip's length (the named ones are seconds); each
// setting eases (smoothstep) from one keyframe that names it to the next that does (so to
// hold a value, name it again). The start is the settings as they are (config.js / the tweak panel).
import P from './params.ts';

export const HOOK = 5; // seconds of glitching in full colour at the start, before it goes grey
export const OUT = 4; // seconds of the glitch storm at the end, back into the opening's colour
// [share of the clip, { setting: value }]
const KEYS = [
  [0.0, { SATURATION: 1, COLOR_GAIN: 2.4, HUE_DRIFT: 4 }],
  ['hook', { SATURATION: 1, COLOR_GAIN: 2.4, HUE_DRIFT: 4 }], // the hook: loud colour, glitching
  ['grey', { SATURATION: 0, COLOR_GAIN: null, HUE_DRIFT: 0 }], // then back to black and white
  ['out', { SATURATION: 0, COLOR_GAIN: null, HUE_DRIFT: 0 }],
  ['last', { SATURATION: 1, COLOR_GAIN: 2.4, HUE_DRIFT: 4 }], // the storm brings the opening's colour back
  [0.0, { WORM: 0, WORM_Z: 0 }], // the corridors lie still...
  [
    0.2,
    {
      SATURATION: 0,
      HUE_DRIFT: 0,
      WANDER: 0,
      NOISE: 0,
      DRIFT: 0,
      STREAK: 0.21,
      BLOOM: 0.4,
      WORM: 0,
      WORM_Z: 0,
    },
  ],
  [0.38, { SATURATION: 1, HUE_DRIFT: 1.5, WORM: 0.3, WORM_Z: 0.2 }], // colour blooms in and starts to flow; they start to stir
  [
    0.62,
    {
      SATURATION: 1,
      WANDER: 1,
      NOISE: 0.4,
      DRIFT: 0.4,
      STREAK: 0.5,
      BLOOM: 0.8,
      HUE_DRIFT: 3,
      WORM: null,
      WORM_Z: null,
    },
  ], // lively: wriggling (as much as WORM is set to)
  [
    0.78,
    {
      SATURATION: 1,
      WANDER: 0.3,
      NOISE: 0.1,
      DRIFT: 0.1,
      STREAK: 0.3,
      BLOOM: 0.5,
      HUE_DRIFT: 1,
      WORM: 0.35,
      WORM_Z: 0.25,
    },
  ], // calming
  [0.9, { SATURATION: 0, HUE_DRIFT: 0, WORM: 0, WORM_Z: 0 }], // the colour drains away and they lie still again
];
const ease = (x) => x * x * (3 - 2 * x);

// Glitches: short bursts (a twentieth of a second to half a second) where the picture tears and
// the sound stutters. How many per second, through the clip (shares of it, as above), times
// GLITCHES: few while it is calm, a storm while it is lively, and two big ones fixed in place
// (as the colour breaks in, and just before it goes back to black).
const GLITCH_RATE = [
  [0, 0.08],
  [0.07, 0.08],
  [0.22, 0.1],
  [0.3, 0.4],
  [0.45, 0.8],
  [0.6, 1.4],
  [0.72, 0.6],
  [0.86, 0.2],
  [0.92, 0.8],
  [1, 3],
];
const rngOf = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
function glitchesFor(seconds, seed, hook, out_) {
  const R = rngOf(seed * 7919 + 17),
    out = [];
  const rate = (x) => {
    let i = 0;
    while (i < GLITCH_RATE.length - 2 && GLITCH_RATE[i + 1][0] <= x) i++;
    const [x0, r0] = GLITCH_RATE[i],
      [x1, r1] = GLITCH_RATE[i + 1];
    return (r0 + (r1 - r0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))) * P.GLITCHES;
  };
  const end = seconds;
  for (let t = hook + 0.5; t < end; ) {
    const r = rate(t / seconds);
    t += r > 0 ? -Math.log(1 - R()) / Math.max(r, 0.02) : seconds;
    if (t >= end || r <= 0) break;
    const k = 0.25 + 0.75 * R() * R() + (t / seconds > 0.45 && t / seconds < 0.75 ? 0.2 : 0);
    out.push({ t, d: 0.05 + 0.4 * R() * R(), k: Math.min(1, k), seed: Math.floor(R() * 1000) });
  }
  if (P.GLITCHES > 0) {
    // the hook: glitching from the very first frame (the loop's seam), a hard one at once,
    // then glitching on and off in full colour until it goes grey
    out.push({ t: 0, d: 0.25, k: 1, seed: 3 });
    out.push({ t: Math.min(0.5, seconds * 0.05), d: 0.5, k: 1, seed: 3 });
    for (let t = 1.3; t < hook - 0.3; t += 0.35 + 0.5 * R())
      out.push({ t, d: 0.08 + 0.3 * R(), k: 0.5 + 0.5 * R(), seed: Math.floor(R() * 1000) });
    out.push({ t: hook - 0.5, d: 0.6, k: 1, seed: 5 }); // and the snap to grey
    // and a small one every four to five seconds after, until the colour comes, so the calm
    // grey part keeps a pulse
    for (let t = hook + 2; t < seconds * 0.28; t += 4 + R())
      out.push({ t, d: 0.06 + 0.12 * R(), k: 0.35 + 0.3 * R(), seed: Math.floor(R() * 1000) });
    out.push({ t: seconds * 0.3, d: 0.7, k: 1, seed: 7 }); // the colour breaks in
    // the end: a storm of glitches as it goes to black
    for (let t = seconds - out_; t < end - 0.5; t += 0.15 + 0.35 * R())
      out.push({
        t,
        d: Math.min(0.1 + 0.35 * R(), end - t),
        k: 0.6 + 0.4 * R(),
        seed: Math.floor(R() * 1000),
      });
    out.push({ t: end - 0.3, d: 0.3, k: 1, seed: 3 }); // a hard one on the last frames, into the first
  }
  return out.sort((a, b) => a.t - b.t);
}

// A player for one clip of `seconds`: apply(t) sets the settings for time t (seconds);
// restore() puts back what they were.
export function createStory(seconds, seed = 0) {
  const hook = Math.min(HOOK, seconds * 0.2),
    out = Math.min(OUT, seconds * 0.15);
  const glitches = glitchesFor(seconds, seed, hook, out);
  const baseExposure = P.EXPOSURE,
    baseReveal = P.REVEAL;
  let lastT = -1;
  const at = (k) =>
    k === 'hook'
      ? (hook - 0.5) / seconds
      : k === 'grey'
        ? hook / seconds
        : k === 'out'
          ? 1 - out / seconds
          : k === 'last'
            ? 1 - 0.3 / seconds
            : k;
  const keys = KEYS.map(([k, v]) => [at(k), v]).sort((a, b) => a[0] - b[0]);
  const names = [...new Set(keys.flatMap(([, v]) => Object.keys(v)))];
  const before = Object.fromEntries(names.map((n) => [n, P[n]]));
  // each setting's own track: [[time share, value], ...], starting from its value now
  const tracks = Object.fromEntries(
    names.map((n) => {
      const tr = [[0, before[n]]];
      for (const [x, v] of keys)
        if (n in v) {
          const val = v[n] === null ? before[n] : v[n]; // null: back to its own value
          if (x === 0) tr[0][1] = val;
          else tr.push([x, val]);
        }
      return [n, tr];
    }),
  );
  return {
    glitches,
    // sets the settings for time t; returns the glitches that started since the last call
    apply(t) {
      const x = Math.min(1, Math.max(0, t / seconds));
      for (const n of names) {
        const tr = tracks[n];
        let i = 0;
        while (i < tr.length - 1 && tr[i + 1][0] <= x) i++;
        if (i === tr.length - 1) {
          P[n] = tr[i][1];
          continue;
        }
        const [x0, v0] = tr[i],
          [x1, v1] = tr[i + 1];
        P[n] = v0 + (v1 - v0) * ease((x - x0) / Math.max(1e-6, x1 - x0));
      }
      // the glitch on now (if any): flickering on and off through it
      let g = 0,
        gs = 0;
      for (const e of glitches)
        if (t >= e.t && t < e.t + e.d) {
          const flick = (Math.sin(Math.floor(t * 30) * 12.9898 + e.seed) * 43758.5453) % 1;
          const on = Math.abs(flick) > 0.3 ? 1 : 0.35;
          if (e.k * on > g) {
            g = e.k * on;
            gs = e.seed + Math.floor(t * 12);
          }
        }
      P.GLITCH = g;
      P.GLITCH_SEED = gs;
      P.REVEAL = baseReveal * (1 - 0.45 * g); // particles drop out
      P.EXPOSURE = baseExposure * (1 - 0.5 * g); // and it dims
      const started = glitches.filter((e) => e.t > lastT && e.t <= t);
      lastT = t;
      return started;
    },
    restore() {
      Object.assign(P, before);
      P.GLITCH = 0;
      P.GLITCH_SEED = 0;
      P.EXPOSURE = baseExposure;
      P.REVEAL = baseReveal;
    },
  };
}
