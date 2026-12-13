// A full-screen flow field: particles ride a moving vector field and leave colored trails.
// The panel drives every part of it, and uses every kind of control vippa has.
import { color, oklch } from '../src/color.ts';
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
} from '../src/index.ts';

type Mode = 'flow' | 'orbit' | 'vortex';

const PALETTES = {
  Rainbow: ['#ff2d55', '#ff9500', '#ffd60a', '#30d158', '#0af', '#5e5ce6', '#bf5af2', '#ff2d55'],
  Sunset: ['#ff006e', '#fb5607', '#ffbe0b', '#ff006e'],
  Lagoon: ['#00f5d4', '#00bbf9', '#9b5de5', '#00f5d4'],
  Neon: ['#f0f', '#0ff', '#ff0', '#f0f'],
} as const;

const round = (v: number): number => Math.round(v * 100) / 100;

const state = {
  particles: 3000,
  speed: 1.6,
  seed: 7,
  paused: false,
  mode: 'flow' as Mode,
  message: 'vippa\ntweak everything',
  showMessage: true,
  // Field
  scale: 2.2,
  curl: 1.4,
  drift: 0.25,
  // Color: one value in each notation the color control accepts
  palette: 'Rainbow' as keyof typeof PALETTES | 'Custom',
  from: 'oklch(0.72 0.26 350)',
  via: 0xffcc00,
  to: '#00e5ff',
  background: { r: 0.002, g: 0.001, b: 0.006 },
  cycle: 0.08,
  blend: 'lighter' as GlobalCompositeOperation,
  // Trails
  fade: 0.06,
  width: 1.2,
  dots: false,
  reseed() {
    state.seed = Math.floor(Math.random() * 1000);
    p.refresh();
    spawn();
  },
  burst() {
    for (const q of swarm) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.08;
      q.x = q.px = 0.5 + Math.cos(a) * r;
      q.y = q.py = 0.5 + Math.sin(a) * r;
    }
  },
  randomize() {
    state.scale = round(0.5 + Math.random() * 5);
    state.curl = round(0.3 + Math.random() * 3);
    state.speed = round(0.5 + Math.random() * 3);
    state.mode = pick(['flow', 'orbit', 'vortex'] as const);
    state.palette = pick(Object.keys(PALETTES) as (keyof typeof PALETTES)[]);
    p.refresh();
    syncCustom();
  },
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

// --- Panel ---------------------------------------------------------------
const p = panel({ title: 'vippa' });
search(p);
number(p, state, 'particles', { min: 100, max: 8000, step: 100 });
number(p, state, 'speed', { min: 0, max: 5, step: 0.01 });
number(p, state, 'seed').onFinishChange(() => spawn()); // no range: drag sideways or type
select(p, state, 'mode', { options: ['flow', 'orbit', 'vortex'] });
checkbox(p, state, 'paused').listen(); // Space toggles it too

const field = folder(p, 'Field');
number(field, state, 'scale', { min: 0.2, max: 8, step: 0.01 });
number(field, state, 'curl', { min: 0, max: 4, step: 0.01 });
number(field, state, 'drift', { min: 0, max: 1, step: 0.01 });

const look = folder(p, 'Color');
const palette = select(look, state, 'palette', {
  options: [...(Object.keys(PALETTES) as (keyof typeof PALETTES)[]), 'Custom'],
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
  options: { Glow: 'lighter', Screen: 'screen', Paint: 'source-over', Difference: 'difference' },
});

const trails = folder(p, 'Trails');
number(trails, state, 'fade', { min: 0.01, max: 0.5, step: 0.005 });
number(trails, state, 'width', { min: 0.3, max: 4, step: 0.1, label: 'line width' });
checkbox(trails, state, 'dots');

const words = folder(p, 'Message', { open: false });
checkbox(words, state, 'showMessage', { label: 'show' });
text(words, state, 'message', { multiline: true });

const go = folder(p, 'Do');
button(go, state, 'burst', { label: 'Burst from the center' });
button(go, state, 'reseed', { label: 'New seed' });
button(go, state, 'randomize', { label: 'Randomize' });

fps(p, { open: false });
actions(p);
persist(p, { key: 'vippa-demo' });
syncCustom();

// --- Field ---------------------------------------------------------------
const canvas = document.querySelector('#stage') as HTMLCanvasElement;
const g = canvas.getContext('2d') as CanvasRenderingContext2D;
let w = 0;
let h = 0;
const dpr = (): number => Math.min(devicePixelRatio, 2);

interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
  life: number;
}
let swarm: Particle[] = [];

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

let phases: number[] = [];
let vortices: { x: number; y: number; spin: number }[] = [];
function spawn(): void {
  const r = rng(state.seed);
  phases = Array.from({ length: 4 }, () => r() * Math.PI * 2);
  vortices = Array.from({ length: 5 }, () => ({ x: r(), y: r(), spin: r() < 0.5 ? -1 : 1 }));
  swarm = [];
}

const fresh = (q: Partial<Particle> = {}): Particle => {
  const x = Math.random();
  const y = Math.random();
  return Object.assign(q, { x, y, px: x, py: y, life: 40 + Math.random() * 200 });
};

/** Direction of the field at (x, y), in radians. Coordinates run 0..1 across the screen. */
function angle(x: number, y: number, t: number): number {
  const s = state.scale;
  const [a = 0, b = 0, c = 0, d = 0] = phases;
  const wave =
    Math.sin(x * s * 3 + a + t * state.drift) +
    Math.sin(y * s * 2.3 + b - t * state.drift * 0.7) +
    Math.sin((x + y) * s * 1.7 + c) * 0.6 +
    Math.cos((x - y) * s * 2.9 + d + t * state.drift * 0.4) * 0.4;
  if (state.mode === 'flow') return wave * state.curl;
  const aspect = w / h;
  if (state.mode === 'orbit') {
    return Math.atan2(y - 0.5, (x - 0.5) * aspect) + Math.PI / 2 + wave * state.curl * 0.35;
  }
  let vx = 0;
  let vy = 0;
  for (const v of vortices) {
    const dx = (x - v.x) * aspect;
    const dy = y - v.y;
    const f = v.spin / (dx * dx + dy * dy + 0.01);
    vx -= dy * f;
    vy += dx * f;
  }
  return Math.atan2(vy, vx) + wave * state.curl * 0.25;
}

// --- Color ---------------------------------------------------------------
const BINS = 48;
const strip = document.createElement('canvas');
strip.width = BINS;
strip.height = 1;
const sg = strip.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
let bins: string[] = [];
let paletteKey = '';

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const toSrgb = (c: number): number =>
  Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const background = (): string => {
  const { r, g: green, b } = state.background;
  return `rgb(${toSrgb(r)} ${toSrgb(green)} ${toSrgb(b)})`;
};

/** Paints the palette into a 48-pixel strip and reads back one color per bin. */
function updateBins(): void {
  const list =
    state.palette === 'Custom'
      ? [state.from, hex(state.via), state.to, state.from]
      : [...PALETTES[state.palette]];
  const key = list.join();
  if (key === paletteKey) return;
  paletteKey = key;
  const grad = sg.createLinearGradient(0, 0, BINS, 0);
  list.forEach((c, i) => {
    grad.addColorStop(i / (list.length - 1), c);
  });
  sg.clearRect(0, 0, BINS, 1);
  sg.fillStyle = grad;
  sg.fillRect(0, 0, BINS, 1);
  const px = sg.getImageData(0, 0, BINS, 1).data;
  bins = Array.from(
    { length: BINS },
    (_, i) => `rgb(${px[i * 4]} ${px[i * 4 + 1]} ${px[i * 4 + 2]})`,
  );
}

// --- Drawing -------------------------------------------------------------
function fill(alpha: number): void {
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = alpha;
  g.fillStyle = background();
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
}

function drawMessage(): void {
  if (!state.showMessage || !state.message.trim()) return;
  const [title = '', ...rest] = state.message.split('\n');
  const size = Math.min(w / Math.max(4, title.length * 0.62), h / 3);
  const grad = g.createLinearGradient(0, h * 0.3, w, h * 0.7);
  bins.forEach((c, i) => {
    if (i % 4 === 0) grad.addColorStop(i / BINS, c);
  });
  g.fillStyle = grad;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.globalAlpha = 0.06;
  g.font = `800 ${size}px system-ui, sans-serif`;
  g.fillText(title, w / 2, h / 2);
  g.font = `500 ${size * 0.22}px system-ui, sans-serif`;
  rest.forEach((line, i) => {
    g.fillText(line, w / 2, h / 2 + size * (0.7 + i * 0.3));
  });
  g.globalAlpha = 1;
}

function resize(): void {
  w = canvas.width = Math.round(innerWidth * dpr());
  h = canvas.height = Math.round(innerHeight * dpr());
  fill(1);
}

let last = performance.now();
let time = 0;
let offset = 0;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  requestAnimationFrame(frame);
  if (state.paused) return;
  updateBins();
  time += dt;
  offset = (((offset + state.cycle * dt * BINS) % BINS) + BINS) % BINS;
  while (swarm.length < state.particles) swarm.push(fresh());
  swarm.length = state.particles;

  fill(state.fade);
  drawMessage();
  g.globalCompositeOperation = state.blend;
  g.lineWidth = state.width * dpr();
  g.lineCap = 'round';
  const step = state.speed * 0.1 * dt;
  const r = state.width * dpr();
  const paths = Array.from({ length: BINS }, () => new Path2D());
  for (const q of swarm) {
    q.px = q.x;
    q.py = q.y;
    const a = angle(q.x, q.y, time);
    q.x += Math.cos(a) * step * (h / w);
    q.y += Math.sin(a) * step;
    if (--q.life < 0 || q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) {
      fresh(q);
      continue;
    }
    // Color comes from position, so bands of color sweep across the screen.
    const path = paths[Math.floor(((q.x + q.y) * 0.5 * BINS + offset) % BINS)] as Path2D;
    if (state.dots) {
      path.moveTo(q.x * w + r, q.y * h);
      path.arc(q.x * w, q.y * h, r, 0, Math.PI * 2);
    } else {
      path.moveTo(q.px * w, q.py * h);
      path.lineTo(q.x * w, q.y * h);
    }
  }
  paths.forEach((path, i) => {
    const c = bins[i] as string;
    if (state.dots) {
      g.fillStyle = c;
      g.fill(path);
    } else {
      g.strokeStyle = c;
      g.stroke(path);
    }
  });
}

// --- Keys: vippa keeps typing inside the panel from reaching these --------
window.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    state.paused = !state.paused;
    e.preventDefault();
  } else if (e.key === 'r') state.reseed();
  else if (e.key === 'b') state.burst();
});

// For the end-to-end test.
Object.assign(window, { demo: state });

window.addEventListener('resize', resize);
spawn();
resize();
requestAnimationFrame(frame);
