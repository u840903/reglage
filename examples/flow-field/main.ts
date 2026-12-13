// A full-screen flow field on the GPU: particles ride a moving vector field and leave
// colored trails.
// The panel drives every part of it, and uses every kind of control vippa has.
import { color, oklch } from '../../src/color.ts';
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
import { FADE_FS, FULLSCREEN, PARTICLE_FS, PARTICLE_VS, UPDATE } from './shaders.ts';

/** Field shapes, by the number the update shader expects. */
const MODES = { flow: 0, orbit: 1, vortex: 2 };
type Mode = keyof typeof MODES;
const MODE_NAMES = Object.keys(MODES) as Mode[];
type Blend = 'glow' | 'screen' | 'paint' | 'subtract';

const PALETTES = {
  Rainbow: ['#ff2d55', '#ff9500', '#ffd60a', '#30d158', '#0af', '#5e5ce6', '#bf5af2', '#ff2d55'],
  Sunset: ['#ff006e', '#fb5607', '#ffbe0b', '#ff006e'],
  Lagoon: ['#00f5d4', '#00bbf9', '#9b5de5', '#00f5d4'],
  Neon: ['#f0f', '#0ff', '#ff0', '#f0f'],
} as const;
const PALETTE_NAMES = Object.keys(PALETTES) as (keyof typeof PALETTES)[];

const round = (v: number): number => Math.round(v * 100) / 100;

/** Particle state is a SIDE × SIDE texture, so this is the most the slider allows. */
const SIDE = 512;
const MAX = 250000;

const state = {
  /** Thousands of particles. */
  particles: 49,
  speed: 1.6,
  seed: 7,
  paused: false,
  mode: 'flow' as Mode,
  // Caption
  showCaption: true,
  title: 'Inspiration',
  credit: "Tyler Hobbs's Flow Fields",
  // Field
  scale: 1.67,
  curl: 4,
  drift: 0.56,
  // Color: one value in each notation the color control accepts
  palette: 'Sunset' as keyof typeof PALETTES | 'Custom',
  from: 'oklch(0.72 0.26 350)',
  via: 0xffcc00,
  to: '#00e5ff',
  background: { r: 0.002, g: 0.001, b: 0.006 },
  cycle: 0.08,
  blend: 'glow' as Blend,
  // Trails
  fade: 0.115,
  width: 1,
  dots: false,
  reseed() {
    state.seed = Math.floor(Math.random() * 1000);
    p.refresh();
    spawn();
  },
  burst() {
    reset = 2;
  },
  randomize() {
    state.scale = round(0.5 + Math.random() * 5);
    state.curl = round(0.3 + Math.random() * 7);
    state.speed = round(0.5 + Math.random() * 3);
    state.mode = pick(MODE_NAMES);
    state.palette = pick(PALETTE_NAMES);
    p.refresh();
    syncCustom();
  },
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

// --- Panel ---------------------------------------------------------------
const p = panel({ title: 'Config' });
search(p);
number(p, state, 'particles', { min: 1, max: MAX / 1000, step: 1, label: 'particles (k)' });
number(p, state, 'speed', { min: 0, max: 5, step: 0.01 });
number(p, state, 'seed').onFinishChange(() => spawn()); // no range: drag sideways or type
select(p, state, 'mode', { options: MODE_NAMES });
checkbox(p, state, 'paused').listen(); // Space toggles it too

const field = folder(p, 'Field');
number(field, state, 'scale', { min: 0.2, max: 8, step: 0.01 });
number(field, state, 'curl', { min: 0, max: 8, step: 0.01 });
number(field, state, 'drift', { min: 0, max: 1, step: 0.01 });

const look = folder(p, 'Color');
const palette = select(look, state, 'palette', {
  options: [...PALETTE_NAMES, 'Custom'],
});
// The three stops are used only by the Custom palette, so they're disabled otherwise.
const custom = [
  color(look, state, 'from', { spaces: [oklch] }), // oklch() string
  color(look, state, 'via'), // 0xRRGGBB number
  color(look, state, 'to'), // hex string
];
const syncCustom = (): void => {
  for (const c of custom) c.disable(state.palette !== 'Custom');
};
palette.onChange(syncCustom);
color(look, state, 'background'); // { r, g, b } object in linear sRGB
number(look, state, 'cycle', { min: -0.5, max: 0.5, step: 0.01, label: 'color cycle' });
select(look, state, 'blend', {
  options: { Glow: 'glow', Screen: 'screen', Paint: 'paint', Subtract: 'subtract' },
});

const trails = folder(p, 'Trails');
number(trails, state, 'fade', { min: 0.01, max: 0.5, step: 0.005 });
number(trails, state, 'width', { min: 0.3, max: 4, step: 0.1, label: 'line width' });
checkbox(trails, state, 'dots');

const words = folder(p, 'Caption', { open: false });
checkbox(words, state, 'showCaption', { label: 'show' });
text(words, state, 'title');
text(words, state, 'credit', { multiline: true });

const go = folder(p, 'Actions');
button(go, state, 'burst', { label: 'Burst from the center', shortcut: 'b' });
button(go, state, 'reseed', { label: 'New seed', shortcut: 'n' });
button(go, state, 'randomize', { label: 'Randomize', shortcut: 'r' });

fps(p, { open: false });
persist(p, { key: 'vippa-flow-field' });
actions(p);
syncCustom();

// --- GPU setup -------------------------------------------------------------
const canvas = document.querySelector('#stage') as HTMLCanvasElement;
// preserveDrawingBuffer keeps last frame's picture, which the fade pass then dims into trails.
const gl = canvas.getContext('webgl2', {
  preserveDrawingBuffer: true,
  alpha: false,
  antialias: false,
  premultipliedAlpha: true,
}) as WebGL2RenderingContext;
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
  const { palette, from, via, to } = state;
  if (
    palette === lastPalette[0] &&
    from === lastPalette[1] &&
    via === lastPalette[2] &&
    to === lastPalette[3]
  )
    return;
  lastPalette = [palette, from, via, to];
  const list =
    state.palette === 'Custom'
      ? [state.from, hex(state.via), state.to, state.from]
      : [...PALETTES[state.palette]];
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
  if (captionTitle.textContent !== state.title) captionTitle.textContent = state.title;
  if (captionCredit.textContent !== state.credit) captionCredit.textContent = state.credit;
  const hide = !state.showCaption || !(state.title + state.credit).trim();
  if (caption.hidden !== hide) caption.hidden = hide;
}

// --- Frame ---------------------------------------------------------------
const dpr = (): number => Math.min(devicePixelRatio, 2);
function background(alpha: number): void {
  const { r, g, b } = state.background;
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
  showCaption();
  if (state.paused) return;
  updatePalette();
  time += dt;
  offset = (((offset + state.cycle * dt) % 1) + 1) % 1;
  const w = canvas.width;
  const h = canvas.height;

  // 1. Step every particle into the other state texture.
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb);
  gl.viewport(0, 0, SIDE, SIDE);
  gl.useProgram(update);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, read.tex);
  U.i('uState', 0);
  U.f('uTime', time);
  U.f('uDt', dt);
  U.f('uSpeed', state.speed);
  U.f('uScale', state.scale);
  U.f('uCurl', state.curl);
  U.f('uDrift', state.drift);
  U.f('uAspect', w / h);
  U.i('uMode', MODES[state.mode]);
  U.i('uReset', reset);
  U.f('uPhase', ...phases);
  U.v3('uVortex', vortices);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  reset = 0;

  // 2. Dim the picture toward the background, then draw each particle's step on top.
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.FUNC_ADD);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  background(state.fade);

  const [eq, src, dst] = BLENDS[state.blend];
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
  D.i('uDots', state.dots ? 1 : 0);
  D.f('uRes', w, h);
  D.f('uWidth', Math.max(1, state.width * dpr()));
  D.f('uOffset', offset);
  const count = Math.min(state.particles * 1000, MAX);
  // More particles overlap more, so each one is dimmer: the picture keeps the same brightness.
  D.f('uGain', Math.min(1, 5000 / count) ** 0.6);
  gl.drawArrays(gl.TRIANGLES, 0, count * 6);

  [read, write] = [write, read];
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
