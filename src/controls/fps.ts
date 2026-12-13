import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';
import { internals } from '../core/types.js';
import { folder } from './folder.js';

const CSS = `/*rg:fps*/.rg-fps{flex-direction:column;align-items:stretch;gap:6px}
.rg-folder>.rg-children>.rg-row:has(>.rg-fps){padding-block:3px}
.rg-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.rg-stats div{display:flex;flex-direction:column;gap:1px;padding:4px 6px;border-radius:5px;background:var(--f)}
.rg-stats span{font-size:9.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--mu)}
.rg-stats output{font-size:13px;font-weight:500;font-variant-numeric:tabular-nums}
.rg-fps canvas{display:block;width:100%;height:40px;background:var(--f);color:var(--a)}`;

const WINDOW_MS = 500;
const SAMPLES = 60;
const STATS = ['now', 'avg', 'min', 'max'];

export interface FpsMonitor {
  /** The monitor's section. */
  readonly element: HTMLDetailsElement;
  /**
   * Counts one frame. Call it once per frame your app renders to measure those frames;
   * until the first call, the monitor counts browser animation frames.
   */
  tick(): void;
  dispose(): void;
}

/**
 * Adds a collapsible section with frames per second: the current rate and the average, lowest
 * and highest rate of the last 30 seconds, over a graph of that period.
 */
export function fps(
  parent: Container,
  options: { label?: string; open?: boolean; icon?: Element } = {},
): FpsMonitor {
  const section = folder(parent, options.label ?? 'FPS', {
    open: options.open,
    icon: options.icon,
  });
  const inner = internals(section);
  adopt(inner.root, 'fps', CSS);
  const row = document.createElement('div');
  row.className = 'rg-row';
  row.dataset.control = 'fps';
  const widget = document.createElement('div');
  widget.className = 'rg-widget rg-fps';
  const stats = document.createElement('div');
  stats.className = 'rg-stats';
  const outs = STATS.map((name) => {
    const cell = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name;
    const out = document.createElement('output');
    // Updating one text node is a characterData change, so it doesn't wake childList observers.
    const value = document.createTextNode('–');
    out.append(value);
    cell.append(label, out);
    stats.append(cell);
    return value;
  });
  const canvas = document.createElement('canvas');
  widget.append(stats, canvas);
  row.append(widget);

  const history: number[] = [];
  let manual = false;
  let frames = 0;
  let start = performance.now();
  let rafId = 0;
  let disposed = false;

  let ctx: CanvasRenderingContext2D | null = null;
  const draw = (): void => {
    ctx ??= canvas.getContext('2d');
    if (!ctx) return;
    const scale = devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const top = Math.max(60, ...history) * 1.15;
    const step = width / (SAMPLES - 1);
    const x0 = width - (history.length - 1) * step;
    const y = (v: number): number => height - (v / top) * height;
    ctx.clearRect(0, 0, width, height);
    if (history.length < 2) return;
    ctx.beginPath();
    for (const [i, v] of history.entries()) ctx.lineTo(x0 + i * step, y(v));
    ctx.strokeStyle = ctx.fillStyle = getComputedStyle(canvas).color;
    ctx.lineWidth = 1.5 * scale;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(width, height);
    ctx.lineTo(x0, height);
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  const flush = (now: number): void => {
    const elapsed = now - start;
    if (elapsed < WINDOW_MS) return;
    // A long gap (hidden tab, paused debugger) starts a new window instead of showing a dip.
    if (elapsed < WINDOW_MS * 4) {
      const rate = (frames * 1000) / elapsed;
      history.push(rate);
      if (history.length > SAMPLES) history.shift();
      if (section.element.open) {
        const avg = history.reduce((a, b) => a + b, 0) / history.length;
        const values = [rate, avg, Math.min(...history), Math.max(...history)];
        for (const [i, v] of values.entries()) {
          const out = outs[i];
          if (out) out.data = String(Math.round(v));
        }
        draw();
      }
    }
    frames = 0;
    start = now;
  };

  const loop = (now: number): void => {
    if (!manual) frames += 1;
    flush(now);
    rafId = requestAnimationFrame(loop);
  };

  const handle: FpsMonitor = {
    element: section.element,
    tick() {
      if (disposed) return;
      if (!manual) {
        manual = true;
        frames = 0;
        start = performance.now();
        return;
      }
      frames += 1;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      section.dispose();
    },
  };
  inner.body.append(row);
  // Disposing the section (directly or through its parent) stops the loop too.
  inner.children.add({ refresh() {}, dispose: () => handle.dispose() });
  rafId = requestAnimationFrame(loop);
  return handle;
}
