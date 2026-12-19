// A full-screen flow field on the GPU: particles ride a moving vector field and leave
// colored trails.
// The panel drives every part of it, and uses every kind of control vippa has.

import { oklch as toOklch } from 'culori';
import {
  AudioLines,
  Captions,
  Gauge,
  Palette,
  Route,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Wind,
  Zap,
} from 'lucide';
import { fileSource, sound } from '../../src/audio.ts';
import { color, oklch } from '../../src/color.ts';
import { icon } from '../../src/icon.ts';
import {
  actions,
  button,
  checkbox,
  folder,
  fps,
  number,
  panel,
  persist,
  search,
  select,
  text,
} from '../../src/index.ts';
import { type Journey, live, type Scene } from '../../src/live.ts';
import { FADE_FS, FULLSCREEN, PARTICLE_FS, PARTICLE_VS, UPDATE } from './shaders.ts';
import { SOUNDS } from './sounds.ts';

/** Field shapes, by the number the update shader expects. */
const SHAPES = { flow: 0, orbit: 1, vortex: 2, smoke: 3 };
type Shape = keyof typeof SHAPES;
const SHAPE_NAMES = Object.keys(SHAPES) as Shape[];
type Blend = 'glow' | 'screen' | 'paint' | 'subtract';

const PALETTES = {
  Rainbow: ['#ff2d55', '#ff9500', '#ffd60a', '#30d158', '#0af', '#5e5ce6', '#bf5af2', '#ff2d55'],
  Sunset: ['#ff006e', '#fb5607', '#ffbe0b', '#ff006e'],
  Lagoon: ['#00f5d4', '#00bbf9', '#9b5de5', '#00f5d4'],
  Neon: ['#f0f', '#0ff', '#ff0', '#f0f'],
  Grayscale: ['#3a3a3a', '#a8a8a8', '#ffffff', '#3a3a3a'],
} as const;
const PALETTE_NAMES = Object.keys(PALETTES) as (keyof typeof PALETTES)[];
/** The background each palette brings, in linear sRGB; Custom keeps the current one. */
const BACKGROUNDS: Record<keyof typeof PALETTES, { r: number; g: number; b: number }> = {
  Rainbow: { r: 0.003, g: 0.003, b: 0.005 },
  Sunset: { r: 0.008, g: 0.002, b: 0.003 },
  Lagoon: { r: 0, g: 0.008, b: 0.03 },
  Neon: { r: 0, g: 0, b: 0 },
  Grayscale: { r: 0.006, g: 0.006, b: 0.006 },
};
/** `#0af` → `#00aaff`. */
const long = (hex: string): string =>
  hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
type PaletteName = keyof typeof PALETTES;
/**
 * A palette's first, middle and last colors, each in its control's own notation (an
 * `oklch()` string, a 0xRRGGBB number and a hex string), as the from, via and to values.
 */
const stopsOf = (name: PaletteName): { from: string; via: number; to: string } => {
  const stops = PALETTES[name].slice(0, -1).map(long);
  const [first = '#000000', mid = '#000000', last = '#000000'] = [
    stops[0],
    stops[Math.floor(stops.length / 2)],
    stops.at(-1),
  ];
  const o = toOklch(first);
  const from = o ? `oklch(${o.l.toFixed(3)} ${o.c.toFixed(3)} ${(o.h ?? 0).toFixed(1)})` : first;
  return { from, via: Number.parseInt(mid.slice(1), 16), to: last };
};
/** Every Color value a palette sets, for scenes. */
const paletteValues = (name: PaletteName): Record<string, unknown> => {
  const { from, via, to } = stopsOf(name);
  return {
    'Color/palette': name,
    'Color/from': from,
    'Color/via': via,
    'Color/to': to,
    'Color/background': BACKGROUNDS[name],
  };
};
/**
 * Shows the chosen palette in the from, via and to controls, and sets the background that
 * goes with it. Custom keeps them all, so picking Custom starts from the palette you were on.
 */
const applyPalette = (): void => {
  if (state.palette === 'Custom') return;
  Object.assign(state, stopsOf(state.palette));
  Object.assign(state.background, BACKGROUNDS[state.palette]);
};

const round = (v: number): number => Math.round(v * 100) / 100;

/** Particle state is a SIDE × SIDE texture, so this is the most the slider allows. */
const SIDE = 512;
const MAX = 250000;

const state = {
  particles: 150000,
  speed: 1.6,
  seed: 7,
  paused: false,
  shape: 'flow' as Shape,
  // Caption
  showCaption: true,
  title: 'Inspiration',
  credit: "Tyler Hobbs's Flow Fields",
  // Field
  detail: 4,
  twist: 6,
  morph: 0.56,
  /** How fast the pattern drifts, and which way (0° is right, 90° is up). */
  wind: 0.015,
  heading: 30,
  // Color: one value in each notation the color control accepts
  palette: 'Rainbow' as keyof typeof PALETTES | 'Custom',
  from: 'oklch(0.72 0.26 350)',
  via: 0xffcc00,
  to: '#00e5ff',
  background: { r: 0.003, g: 0.003, b: 0.005 }, // Rainbow's
  cycle: 0.08,
  blend: 'glow' as Blend,
  // Trails
  fade: 0.3,
  width: 1,
  dots: true,
  reseed() {
    state.seed = Math.floor(Math.random() * 1000);
    p.refresh();
    spawn();
  },
  burst() {
    reset = 2;
  },
  shuffle() {
    state.detail = round(0.5 + Math.random() * 5);
    state.twist = round(0.3 + Math.random() * 7);
    state.speed = round(0.5 + Math.random() * 3);
    state.shape = pick(SHAPE_NAMES);
    state.palette = pick(PALETTE_NAMES);
    applyPalette();
    p.refresh();
  },
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

// --- Panel ---------------------------------------------------------------
applyPalette(); // the starting palette's colors are the controls' starting values
// ?particles=5000 starts with fewer particles, for slow machines and the page test.
const asked = Number(new URLSearchParams(location.search).get('particles'));
if (asked > 0) state.particles = Math.min(Math.max(Math.round(asked / 1000) * 1000, 1000), MAX);
const p = panel({ title: 'Controls', icon: icon(SlidersHorizontal) });
search(p);
const general = folder(p, 'General', { open: false, icon: icon(Settings) });
number(general, state, 'particles', { min: 1000, max: MAX, step: 1000, compact: true });
number(general, state, 'speed', { min: 0, max: 5, step: 0.01 });
checkbox(general, state, 'paused').listen(); // Space toggles it too

const field = folder(p, 'Field', { open: false, icon: icon(Wind) });
select(field, state, 'shape', { options: SHAPE_NAMES });
number(field, state, 'seed').onFinishChange(() => spawn()); // no range: drag sideways or type
number(field, state, 'detail', { min: 0.2, max: 8, step: 0.01 });
number(field, state, 'twist', { min: 0, max: 8, step: 0.01 });
number(field, state, 'morph', { min: 0, max: 1, step: 0.01 });
number(field, state, 'wind', { min: 0, max: 0.2, step: 0.005 });
number(field, state, 'heading', { min: 0, max: 360, step: 1, unit: '°' });

const look = folder(p, 'Color', { open: false, icon: icon(Palette) });
const palette = select(look, state, 'palette', {
  options: [...PALETTE_NAMES, 'Custom'],
});
// The three stops and the background show the chosen palette's. Editing one turns the
// palette into Custom.
const custom = {
  from: color(look, state, 'from', { spaces: [oklch] }), // oklch() string
  via: color(look, state, 'via'), // 0xRRGGBB number
  to: color(look, state, 'to'), // hex string
};
const bgControl = color(look, state, 'background'); // { r, g, b } object in linear sRGB
palette.onChange(() => {
  applyPalette();
  p.refresh();
});
/** Whether the colors still are the palette's: reset and scenes set them too. */
const isPalette = (name: PaletteName): boolean => {
  const stops = stopsOf(name);
  const bg = BACKGROUNDS[name];
  return (
    state.from === stops.from &&
    state.via === stops.via &&
    state.to === stops.to &&
    (['r', 'g', 'b'] as const).every((c) => Math.abs(state.background[c] - bg[c]) < 1e-4)
  );
};
for (const control of [custom.from, custom.via, custom.to, bgControl]) {
  control.onChange(() => {
    if (state.palette !== 'Custom' && !isPalette(state.palette)) palette.set('Custom');
  });
}
number(look, state, 'cycle', { min: -0.5, max: 0.5, step: 0.01 });
select(look, state, 'blend', {
  options: { Glow: 'glow', Screen: 'screen', Paint: 'paint', Subtract: 'subtract' },
});

const trails = folder(p, 'Trails', { open: false, icon: icon(Spline) });
number(trails, state, 'fade', { min: 0.01, max: 0.5, step: 0.005 });
number(trails, state, 'width', { min: 0.3, max: 4, step: 0.1 });
checkbox(trails, state, 'dots');

const words = folder(p, 'Caption', { open: false, icon: icon(Captions) });
checkbox(words, state, 'showCaption', { label: 'show' });
text(words, state, 'title');
text(words, state, 'credit', { multiline: true });

const go = folder(p, 'Actions', { open: false, icon: icon(Zap) });
button(go, state, 'burst', { label: 'Center burst', shortcut: 'b' });
button(go, state, 'reseed', { label: 'Reseed', shortcut: 'n' });
button(go, state, 'shuffle', { label: 'Shuffle all', shortcut: 'r' });

const canvas = document.querySelector('#stage') as HTMLCanvasElement;
// preserveDrawingBuffer keeps last frame's picture, which the fade pass then dims into trails.
const gl = canvas.getContext('webgl2', {
  preserveDrawingBuffer: true,
  alpha: false,
  antialias: false,
  premultipliedAlpha: true,
}) as WebGL2RenderingContext;
// Each scene sets the paths it names; paths only other scenes name go back to their defaults.
const SCENES: Record<string, Scene> = {
  'Neon contours': {
    description: 'Glowing rainbow lines that gather into contours and glide. Heavier on the GPU.',
    values: {
      'General/particles': 150000,
      'Field/detail': 4,
      'Field/twist': 6,
      'Field/wind': 0.015,
      'Field/heading': 30,
      ...paletteValues('Rainbow'),
      'Trails/fade': 0.3,
      'Trails/dots': true,
    },
  },
  Tide: {
    description: 'Wide currents in blue and violet, flowing slowly left.',
    values: {
      'General/speed': 1.1,
      'Field/detail': 1.1,
      'Field/twist': 2.4,
      'Field/morph': 0.25,
      'Field/wind': 0.04,
      'Field/heading': 180,
      ...paletteValues('Lagoon'),
      'Trails/fade': 0.04,
    },
  },
  Smoke: {
    description: 'Gray swirls that billow and slowly rise, like smoke.',
    values: {
      'General/particles': 80000,
      'General/speed': 1.3,
      'Field/shape': 'smoke',
      'Field/detail': 1.4,
      'Field/twist': 2,
      'Field/morph': 0.35,
      'Field/wind': 0.03,
      'Field/heading': 90,
      ...paletteValues('Grayscale'),
      'Color/blend': 'screen',
      'Trails/fade': 0.025,
      'Trails/width': 0.8,
    },
  },
};
// Sounds: a source, and the modifiers that push controls as it plays. Two sounds can share
// one source and react differently.
const drums = fileSource(SOUNDS.Drums?.() ?? new ArrayBuffer(0), 'Drums');
const SOUND_DEFS = {
  Pulse: sound(fileSource(SOUNDS.Pulse?.() ?? new ArrayBuffer(0), 'Pulse'), {
    modifiers: [{ target: 'Trails/width', follows: 'level', mode: 'add', amount: 2 }],
  }),
  Drums: sound(drums, {
    modifiers: [
      { target: 'Field/twist', follows: 'onset', mode: 'add', amount: 3, release: 0.35 },
      { target: 'General/speed', follows: 'bass', mode: 'times', amount: 1.5, release: 0.1 },
    ],
  }),
  'Drums bright': sound(drums, {
    modifiers: [
      { target: 'Color/cycle', follows: 'onset', mode: 'add', amount: 0.3, release: 0.3 },
      { target: 'Trails/fade', follows: 'treble', mode: 'add', amount: 0.1 },
    ],
  }),
  Drone: sound(fileSource(SOUNDS.Drone?.() ?? new ArrayBuffer(0), 'Drone'), {
    modifiers: [{ target: 'Field/detail', follows: 'level', mode: 'add', amount: 2, release: 0.5 }],
  }),
};
// Journeys: timelines from scene to scene, with sounds along the way. A sound's strength fades
// it in and out.
const JOURNEYS: Record<string, Journey> = {
  'Smoke clears to tide': {
    description: 'Gray swirls thin out into slow blue currents, and the wind picks up.',
    seconds: 24,
    keyframes: [
      { at: 0, scene: 'Smoke', values: { 'Sounds/Drums/strength': 0 } },
      { at: 10, scene: 'Tide', values: { 'Sounds/Drums/strength': 1 }, fade: 8 },
      {
        at: 20,
        scene: 'Tide',
        values: { 'Field/wind': 0.09, 'Sounds/Drums/strength': 0 },
        fade: 4,
      },
    ],
    sounds: [{ sound: 'Pulse' }, { sound: 'Drums', from: 6, to: 20 }],
    cut: ['General/particles'],
  },
  'Tide turns neon': {
    description: 'The currents twist and turn, then light up as rainbow contours.',
    seconds: 20,
    keyframes: [
      { at: 0, scene: 'Tide', values: { 'Sounds/Drone/strength': 1 } },
      { at: 6, scene: 'Tide', values: { 'Field/twist': 5, 'Field/heading': 0 }, fade: 5 },
      { at: 13, scene: 'Neon contours', values: { 'Sounds/Drone/strength': 0 }, fade: 6 },
    ],
    sounds: [
      { sound: 'Drone', to: 13 },
      { sound: 'Drums bright', from: 10 },
    ],
    cut: ['General/particles'],
  },
  'Neon burns to smoke': {
    description: 'The contours race and tangle, then dissolve into smoke.',
    seconds: 18,
    keyframes: [
      { at: 0, scene: 'Neon contours' },
      { at: 5, scene: 'Neon contours', values: { 'General/speed': 3, 'Field/twist': 8 }, fade: 4 },
      { at: 11, scene: 'Smoke', fade: 5 },
    ],
    sounds: [
      { sound: 'Drums', to: 11 },
      { sound: 'Drone', from: 9 },
    ],
    cut: ['General/particles'],
  },
};
const l = live(
  p,
  { scenes: SCENES, sounds: SOUND_DEFS, journeys: JOURNEYS },
  {
    key: 'vippa-flow-field-preset',
    icons: { scenes: icon(Sparkles), journeys: icon(Route), sounds: icon(AudioLines) },
  },
);
// After live(), so the sound settings are restored too.
persist(p, { key: 'vippa-flow-field' });
// With a named palette, the colors are that palette's, whatever was saved.
applyPalette();
p.refresh();
// With the context, the monitor times the GPU work too: the particle step as compute, the
// drawing as render. The frame loop reports its CPU time with begin() and end().
const monitor = fps(p, { open: false, icon: icon(Gauge), gl });
actions(p);

// --- GPU setup (the context is made above, for the monitor) ----------------
if (!gl?.getExtension('EXT_color_buffer_float')) {
  document.body.textContent = 'This demo needs WebGL2 with float render targets.';
  throw new Error('WebGL2 float render targets unavailable');
}

function program(vs: string, fs: string): WebGLProgram {
  const prog = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const sh = gl.createShader(type) as WebGLShader;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(sh) ?? '');
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(prog) ?? '');
  return prog;
}

/** Uniform setter: looks each location up once. */
function uniforms(prog: WebGLProgram) {
  const cache = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name) ?? null;
  };
  return {
    f: (name: string, ...v: number[]) => {
      const l = at(name);
      if (v.length === 1) gl.uniform1f(l, v[0] as number);
      else if (v.length === 2) gl.uniform2f(l, v[0] as number, v[1] as number);
      else gl.uniform4f(l, v[0] as number, v[1] as number, v[2] as number, v[3] as number);
    },
    i: (name: string, v: number) => gl.uniform1i(at(name), v),
    v3: (name: string, v: number[]) => gl.uniform3fv(at(name), v),
  };
}

const update = program(FULLSCREEN, UPDATE);
const draw = program(PARTICLE_VS, PARTICLE_FS);
const fade = program(FULLSCREEN, FADE_FS);
const U = uniforms(update);
const D = uniforms(draw);
const F = uniforms(fade);
gl.bindVertexArray(gl.createVertexArray());

/** Two state textures, swapped every frame: read one, write the other. */
function stateTexture(data: Float32Array | null): { tex: WebGLTexture; fb: WebGLFramebuffer } {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIDE, SIDE, 0, gl.RGBA, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb };
}
const seedData = new Float32Array(SIDE * SIDE * 4);
for (let i = 0; i < SIDE * SIDE; i++) {
  seedData[i * 4] = Math.random();
  seedData[i * 4 + 1] = Math.random();
  seedData[i * 4 + 2] = Math.random() * 4;
  seedData[i * 4 + 3] = 1;
}
let read = stateTexture(seedData);
let write = stateTexture(null);

// --- Field ---------------------------------------------------------------
/** A small seeded random generator, so a seed always gives the same field. */
function rng(seed: number): () => number {
  let s = Math.floor(seed) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

let phases = [0, 0, 0, 0];
let vortices: number[] = [];
/** 0: nothing, 1: respawn every particle, 2: burst from the center. Applied on the next step. */
let reset = 0;
function spawn(): void {
  const r = rng(state.seed);
  phases = [r(), r(), r(), r()].map((v) => v * Math.PI * 2);
  vortices = Array.from({ length: 5 }, () => [r(), r(), r() < 0.5 ? -1 : 1]).flat();
  reset = 1;
}

// --- Color ---------------------------------------------------------------
const STRIP = 256;
const strip = document.createElement('canvas');
strip.width = STRIP;
strip.height = 1;
const sg = strip.getContext('2d') as CanvasRenderingContext2D;
const paletteTex = gl.createTexture();
let lastPalette: unknown[] = [];

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const toSrgb = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055;

/** Paints the palette into a strip and uploads it as a texture, when it has changed. */
function updatePalette(): void {
  const { palette, from, via, to } = v;
  if (
    palette === lastPalette[0] &&
    from === lastPalette[1] &&
    via === lastPalette[2] &&
    to === lastPalette[3]
  )
    return;
  lastPalette = [palette, from, via, to];
  const list =
    v.palette === 'Custom' ? [v.from, hex(v.via), v.to, v.from] : [...PALETTES[v.palette]];
  const grad = sg.createLinearGradient(0, 0, STRIP, 0);
  list.forEach((c, i) => {
    grad.addColorStop(i / (list.length - 1), c);
  });
  sg.fillStyle = grad;
  sg.fillRect(0, 0, STRIP, 1);
  gl.bindTexture(gl.TEXTURE_2D, paletteTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, strip);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
}

// --- Caption -------------------------------------------------------------
const caption = document.querySelector('#caption') as HTMLElement;
const [captionTitle, captionCredit] = caption.children as unknown as [HTMLElement, HTMLElement];
/** Copies the caption settings into the box, touching the page only when they changed. */
function showCaption(): void {
  if (captionTitle.textContent !== v.title) captionTitle.textContent = v.title;
  if (captionCredit.textContent !== v.credit) captionCredit.textContent = v.credit;
  const hide = !v.showCaption || !(v.title + v.credit).trim();
  if (caption.hidden !== hide) caption.hidden = hide;
}

// --- Frame ---------------------------------------------------------------
/** The values drawn this frame. */
let v: typeof state = state;
const dpr = (): number => Math.min(devicePixelRatio, 2);
function background(alpha: number): void {
  const { r, g, b } = v.background;
  gl.useProgram(fade);
  F.f('uColor', toSrgb(r), toSrgb(g), toSrgb(b), alpha);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function resize(): void {
  canvas.width = Math.round(innerWidth * dpr());
  canvas.height = Math.round(innerHeight * dpr());
  gl.disable(gl.BLEND);
  gl.viewport(0, 0, canvas.width, canvas.height);
  background(1);
}

const BLENDS: Record<Blend, [number, number, number]> = {
  glow: [gl.FUNC_ADD, gl.ONE, gl.ONE],
  screen: [gl.FUNC_ADD, gl.ONE, gl.ONE_MINUS_SRC_COLOR],
  paint: [gl.FUNC_ADD, gl.ONE, gl.ONE_MINUS_SRC_ALPHA],
  subtract: [gl.FUNC_REVERSE_SUBTRACT, gl.ONE, gl.ONE],
};

let last = performance.now();
let time = 0;
let offset = 0;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  requestAnimationFrame(frame);
  // What to draw: the panel's values, with a playing journey's and the sounds' on top.
  v = l.frame(dt).of(state);
  showCaption();
  if (state.paused) return;
  monitor.begin();
  updatePalette();
  time += dt;
  offset = (((offset + v.cycle * dt) % 1) + 1) % 1;
  const w = canvas.width;
  const h = canvas.height;

  // 1. Step every particle into the other state texture.
  monitor.gpu('compute', () => {
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb);
    gl.viewport(0, 0, SIDE, SIDE);
    gl.useProgram(update);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    U.i('uState', 0);
    U.f('uTime', time);
    U.f('uDt', dt);
    U.f('uSpeed', v.speed);
    U.f('uDetail', v.detail);
    U.f('uTwist', v.twist);
    U.f('uMorph', v.morph);
    U.f('uAspect', w / h);
    U.i('uShape', SHAPES[v.shape]);
    const rad = (v.heading * Math.PI) / 180;
    // Screen y grows downward in the field, so "up" is negative y.
    U.f('uWind', Math.cos(rad) * v.wind, -Math.sin(rad) * v.wind);
    U.i('uReset', reset);
    U.f('uPhase', ...phases);
    U.v3('uVortex', vortices);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
  reset = 0;

  // 2. Dim the picture toward the background, then draw each particle's step on top.
  monitor.gpu('render', () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    background(v.fade);

    const [eq, src, dst] = BLENDS[v.blend];
    gl.blendEquation(eq);
    gl.blendFunc(src, dst);
    gl.useProgram(draw);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, write.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, paletteTex);
    D.i('uPrev', 0);
    D.i('uCur', 1);
    D.i('uPalette', 2);
    D.i('uSide', SIDE);
    D.i('uDots', v.dots ? 1 : 0);
    D.f('uRes', w, h);
    D.f('uWidth', Math.max(1, v.width * dpr()));
    D.f('uOffset', offset);
    const count = Math.min(v.particles, MAX);
    // More particles overlap more, so each one is dimmer: the picture keeps the same brightness.
    D.f('uGain', Math.min(1, 5000 / count) ** 0.6);
    gl.drawArrays(gl.TRIANGLES, 0, count * 6);
  });

  [read, write] = [write, read];
  monitor.end();
}

// --- Space pauses. vippa keeps typing inside the panel from reaching this. --
window.addEventListener('keydown', (e) => {
  if (e.key !== ' ') return;
  state.paused = !state.paused;
  e.preventDefault();
});

// For the end-to-end test.
Object.assign(window, { demo: state });

window.addEventListener('resize', resize);
spawn();
resize();
requestAnimationFrame(frame);
