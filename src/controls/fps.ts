import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';
import { internals } from '../core/types.js';

const CSS = `/*rg:fps*/.rg-fps{display:flex;flex-direction:column;gap:2px}
.rg-fps output{font-variant-numeric:tabular-nums}
.rg-fps canvas{display:block;width:100%;height:24px;color:var(--vippa-accent,#4c9eff)}`;

const WINDOW_MS = 500;
const SAMPLES = 60;

export interface FpsMonitor {
  readonly element: HTMLElement;
  /**
   * Counts one frame. Call it once per frame your app renders to measure those frames;
   * until the first call, the monitor counts browser animation frames.
   */
  tick(): void;
  dispose(): void;
}

/** Shows frames per second, the slowest frame of each half second, and a graph. */
export function fps(parent: Container, options: { label?: string } = {}): FpsMonitor {
  const section = internals(parent);
  adopt(section.root, 'fps', CSS);
  const row = document.createElement('div');
  row.className = 'rg-row';
  row.dataset.control = 'fps';
  const label = document.createElement('span');
  label.textContent = options.label ?? 'FPS';
  const widget = document.createElement('div');
  widget.className = 'rg-widget rg-fps';
  const out = document.createElement('output');
  out.textContent = '– fps';
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLES * 2;
  canvas.height = 24;
  widget.append(out, canvas);
  row.append(label, widget);

  const history: number[] = [];
  let manual = false;
  let frames = 0;
  let start = performance.now();
  let last = start;
  let worst = 0;
  let rafId = 0;
  let disposed = false;

  const count = (now: number): void => {
    frames += 1;
    worst = Math.max(worst, now - last);
    last = now;
  };

  const draw = (): void => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    const top = Math.max(60, ...history);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = getComputedStyle(canvas).color;
    history.forEach((v, i) => {
      const h = Math.max(1, (v / top) * height);
      ctx.fillRect(width - (history.length - i) * 2, height - h, 1, h);
    });
  };

  const flush = (now: number): void => {
    const elapsed = now - start;
    if (elapsed < WINDOW_MS) return;
    // A long gap (hidden tab, paused debugger) starts a new window instead of showing a dip.
    if (elapsed < WINDOW_MS * 4) {
      const rate = (frames * 1000) / elapsed;
      out.textContent = `${Math.round(rate)} fps · ${worst.toFixed(1)} ms max`;
      history.push(rate);
      if (history.length > SAMPLES) history.shift();
      draw();
    }
    frames = 0;
    worst = 0;
    start = now;
  };

  const loop = (now: number): void => {
    if (!manual) count(now);
    flush(now);
    rafId = requestAnimationFrame(loop);
  };

  const handle: FpsMonitor = {
    element: row,
    tick() {
      if (disposed) return;
      const now = performance.now();
      if (!manual) {
        manual = true;
        frames = 0;
        worst = 0;
        start = last = now;
        return;
      }
      count(now);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      row.remove();
      section.children.delete(child);
    },
  };
  const child = { refresh() {}, dispose: () => handle.dispose() };
  section.mount(row);
  section.children.add(child);
  rafId = requestAnimationFrame(loop);
  return handle;
}
