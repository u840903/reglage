import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';
import { internals } from '../core/types.js';
import { folder } from './folder.js';

const CSS = `/*rg:fps*/.rg-fps{flex-direction:column;align-items:stretch;gap:6px}
.rg-folder>.rg-children>.rg-row:has(>.rg-fps){padding-block:3px}
.rg-fps canvas{display:block;width:100%;height:40px;border-radius:5px;background:var(--f);color:var(--a)}
.rg-bars{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px 8px}
.rg-bars>div{display:contents}
.rg-fps [hidden]{display:none}
.rg-bars span,.rg-fps small{color:var(--mu)}
.rg-bar{position:relative;display:flex;height:6px;border-radius:3px;background:var(--f);overflow:hidden}
.rg-bar b{position:absolute;top:0;bottom:0;width:2px;translate:-50%;background:var(--bg)}
.rg-fps i{background:var(--a)}
.rg-fps i.rg-c{opacity:.45}
.rg-bars output{min-width:4.5em;text-align:right;font-variant-numeric:tabular-nums}
.rg-bars output.rg-over{color:var(--vippa-warn,#ff6b5e)}
.rg-fps small{font-size:10px;text-align:right}
.rg-fps small i{display:inline-block;width:7px;height:7px;border-radius:2px;margin:0 3px 0 6px}`;

const WINDOW_MS = 500;
const SAMPLES = 60;
// Queries the GPU hasn't answered yet; past this many, the oldest are dropped.
const MAX_PENDING = 64;

/** The two kinds of GPU work `gpu()` times. */
export type GpuPhase = 'compute' | 'render';

export interface FpsMonitor {
  /** The monitor's section. */
  readonly element: HTMLDetailsElement;
  /**
   * Counts one frame. Call it once per frame your app renders to measure those frames;
   * until the first call, the monitor counts browser animation frames.
   */
  tick(): void;
  /** Starts timing a frame's CPU work. Call `end()` when the frame's work is done. */
  begin(): void;
  /** Ends the CPU timing started by `begin()`; the monitor shows the average per frame. */
  end(): void;
  /**
   * Runs `draw` and times the GPU work it issues, as `compute` (simulation passes) or `render`
   * (drawing). Needs the `gl` option and the EXT_disjoint_timer_query_webgl2 extension; without
   * them it only runs `draw`. Several calls for one phase in a frame add up.
   */
  gpu(phase: GpuPhase, draw: () => void): void;
  dispose(): void;
}

// Chromium's performance.memory.
interface HeapMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

interface Pending {
  query: WebGLQuery;
  phase: GpuPhase;
  frame: number;
}

interface Sum {
  ms: number;
  frames: number;
  last: number;
}

const sum = (): Sum => ({ ms: 0, frames: 0, last: -1 });
// Adds time to a sum, counting each frame once however many times it's timed.
const add = (s: Sum, ms: number, frame: number): void => {
  s.ms += ms;
  if (s.last !== frame) {
    s.last = frame;
    s.frames += 1;
  }
};
const average = (s: Sum): number => (s.frames ? s.ms / s.frames : 0);
// A share as a CSS length, capped at the full width.
const share = (v: number): string => `${Math.min(v, 1) * 100}%`;
// Adds to a history, keeping the last SAMPLES.
const push = <T>(list: T[], v: T): void => {
  list.push(v);
  if (list.length > SAMPLES) list.shift();
};
// Sets `hidden` only when it changes, so an unchanged element isn't touched.
const hide = (e: HTMLElement, v: boolean): void => {
  if (e.hidden !== v) e.hidden = v;
};
// No dash, for the lines after the dashed budget line.
const SOLID: number[] = [];
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

/**
 * Adds a collapsible section about frame rate: a graph against the display's frame budget
 * (dashed), in the warning color where it goes above, over an FPS bar whose full width is the
 * display's rate, marked with the lowest, average and highest rate of the last 30 seconds; the
 * rate turns the warning color when a frame was dropped. Once the app reports timings, the graph
 * shows the work per frame (the slower of CPU and GPU, which run side by side) and bars show the
 * CPU and GPU time per frame (GPU split into compute and render) as a share of the budget; until
 * then it shows the slowest gap between frames.
 */
export function fps(
  parent: Container,
  options: { label?: string; open?: boolean; icon?: Element; gl?: WebGL2RenderingContext } = {},
): FpsMonitor {
  const section = folder(parent, options.label ?? 'Performance', {
    open: options.open,
    icon: options.icon,
  });
  const inner = internals(section);
  adopt(inner.root, 'fps', CSS);

  const row = el('div', 'rg-row');
  row.dataset.control = 'fps';
  const widget = el('div', 'rg-widget rg-fps');
  const canvas = el('canvas');
  const bars = el('div', 'rg-bars');
  // One bar: a label, a track with one fill per phase, and its value. Updating one text node is a
  // characterData change, so it doesn't wake childList observers.
  const bar = (name: string, phases: number) => {
    const line = el('div');
    const track = el('div', 'rg-bar');
    const fills = Array.from({ length: phases }, (_, i) => el('i', i < phases - 1 ? 'rg-c' : ''));
    const out = el('output');
    const value = document.createTextNode('–');
    out.append(value);
    track.append(...fills);
    line.append(el('span', '', name), track, out);
    line.hidden = true;
    bars.append(line);
    return { line, track, fills, out, value };
  };
  // The rate, against the display's: a full bar is a new frame on every refresh. Lines mark the
  // lowest, average and highest rate of the last 30 seconds.
  const fpsBar = bar('FPS', 1);
  fpsBar.line.hidden = false;
  const ticks = [el('b'), el('b'), el('b')];
  fpsBar.track.append(...ticks);
  const cpuBar = bar('CPU', 1);
  const gpuBar = bar('GPU', 2);
  // The JavaScript heap, where the browser tells (Chromium's performance.memory): used, against
  // what's reserved, so a garbage collection empties it a little. GPU memory isn't readable.
  const memBar = bar('MEM', 1);
  // The key to the GPU bar's two shades, shown once the app times compute work.
  const legend = el('small');
  legend.append(el('i', 'rg-c'), 'compute', el('i'), 'render');
  legend.hidden = true;
  widget.append(canvas, bars, legend);
  row.append(widget);

  const gl = options.gl;
  const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;

  const displays: number[] = [];
  const rates: number[] = [];
  // What the graph shows for each window, in ms: the work per frame (the slower of CPU and GPU)
  // once the app reports timings, until then the slowest gap between counted frames. `dropped`
  // is whether the last window's display waited longer than one and a half frames for a frame.
  const worst: number[] = [];
  let dropped = false;
  let lastShown = -1;
  // The gaps between animation frames in the window. The ones near the shortest
  // are frames that came on time: their average is one refresh, unaffected by timer jitter, as
  // long as some frames are on time, even when the app is slow.
  const gaps: number[] = [];
  let manual = false;
  let frames = 0;
  let frame = 0;
  let slowest = 0;
  let lastFrame = -1;
  let start = performance.now();
  let rafId = 0;
  let disposed = false;
  let cpuStart = -1;
  let compute = false;
  const cpu = sum();
  const gpu = { compute: sum(), render: sum() };
  const pending: Pending[] = [];
  const spare: WebGLQuery[] = [];
  let timing = false;

  // Counts one measured frame and keeps the longest gap between two of them (like the largest
  // of `gaps`, but between the app's frames once it calls tick()).
  const count = (now: number): void => {
    frames += 1;
    if (lastFrame >= 0) slowest = Math.max(slowest, now - lastFrame);
    lastFrame = now;
  };

  // Reads the answers the GPU has ready, oldest first; they arrive in the order asked. Most
  // frames have none, so the oldest's availability is asked before anything else.
  const poll = (): void => {
    let disjoint: unknown;
    while (gl && ext && pending.length) {
      const p = pending[0] as Pending;
      if (!gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) break;
      // A disjoint event (power state change, context switch) makes the timings meaningless.
      disjoint ??= gl.getParameter(ext.GPU_DISJOINT_EXT);
      pending.shift();
      if (!disjoint)
        add(gpu[p.phase], gl.getQueryParameter(p.query, gl.QUERY_RESULT) / 1e6, p.frame);
      spare.push(p.query);
    }
  };

  let ctx: CanvasRenderingContext2D | null = null;
  let budget = 1000 / 60;
  let color = '';
  let warn = '';
  let dash = SOLID;
  // The canvas's size in CSS pixels, kept by a ResizeObserver so no flush forces a layout, and
  // in device pixels, worked out at each flush.
  let box: DOMRectReadOnly = new DOMRect();
  const resize = new ResizeObserver(([e]) => {
    box = (e as ResizeObserverEntry).contentRect;
  });
  resize.observe(canvas);
  let width = 0;
  let height = 0;
  // The graph's fill and stroke, made at each flush (when the colors or size may change), and
  // the scroll offset last drawn, in device pixels: -1 when the next frame must draw.
  let paint: CanvasGradient | string = '';
  let drawn = -1;
  const gpuTimed = (): number => gpu.compute.frames || gpu.render.frames;
  // GPU answers come a few frames late, so a window that has none yet uses the last one's.
  let lastGpu = 0;
  // Time between the frames of the current window, `elapsed` ms in.
  const interval = (elapsed: number): number => (frames ? elapsed / frames : Infinity);
  // The current window's value for the graph (see `worst`). Work can't take longer than the time
  // between frames while frames keep coming: GPU timers report elapsed time, which on some GPUs
  // (Apple's, which overlap one frame with the next) runs far past it. So that caps it.
  const value = (elapsed: number): number => {
    if (gpuTimed()) lastGpu = average(gpu.compute) + average(gpu.render);
    return cpu.frames || lastGpu
      ? Math.min(Math.max(average(cpu), lastGpu), interval(elapsed))
      : slowest;
  };
  // Drawn while open, so the graph scrolls smoothly: the finished windows move left as the
  // current one fills, and the newest point follows the current window. A frame that wouldn't
  // move it a whole device pixel, the usual case at high refresh rates, draws nothing.
  const draw = (now: number): void => {
    ctx ??= canvas.getContext('2d');
    // A closed parent folder leaves the canvas without size: nothing to draw.
    if (!ctx || !width) return;
    const step = width / (SAMPLES - 1);
    const progress = Math.min((now - start) / WINDOW_MS, 1);
    const offset = Math.round(progress * step);
    if (offset === drawn) return;
    drawn = offset;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const scale = devicePixelRatio || 1;
    const n = worst.length;
    // Point i of the finished windows; the current window's point is at the right edge.
    const x = (i: number): number => width - (n - 1 - i + progress) * step;
    // Twice the budget fills the graph, so the budget line sits in the middle.
    const y = (v: number): number => height - Math.min(v / (budget * 2), 1) * (height - scale);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = color;
    ctx.lineWidth = scale;
    ctx.globalAlpha = 0.5;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.setLineDash(SOLID);
    ctx.globalAlpha = 1;
    if (!n) return;
    if (!paint) {
      // The usual color below the budget line, the warning color above.
      paint = ctx.createLinearGradient(0, 0, 0, height);
      paint.addColorStop(0.5, warn);
      paint.addColorStop(0.5, color);
    }
    ctx.strokeStyle = ctx.fillStyle = paint;
    ctx.beginPath();
    for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(worst[i] as number));
    ctx.lineTo(width, y(value(now - start) || (worst[n - 1] as number)));
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();
    ctx.lineTo(width, height);
    ctx.lineTo(x(0), height);
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  // Fills a bar: each part as a share of `full`, `text` as its value, marked when `over`.
  const show = (
    b: ReturnType<typeof bar>,
    parts: number[],
    full: number,
    text: string,
    over: boolean,
    title = '',
  ): void => {
    b.value.data = text;
    b.out.classList.toggle('rg-over', over);
    for (const [i, part] of parts.entries()) {
      const fill = b.fills[i];
      if (fill) fill.style.width = share(part / full);
    }
    b.line.title = title;
  };
  // A time per frame, marked when it doesn't fit the budget.
  const time = (b: ReturnType<typeof bar>, parts: number[], title?: string): void => {
    const total = parts.reduce((a, v) => a + v, 0);
    show(b, parts, budget, `${total.toFixed(2)} ms`, total > budget, title);
  };

  const flush = (now: number): void => {
    const elapsed = now - start;
    if (elapsed < WINDOW_MS) return;
    // A long gap (hidden tab, paused debugger) starts a new window instead of showing a dip.
    if (elapsed < WINDOW_MS * 4) {
      if (gaps.length) {
        const least = Math.min(...gaps) * 1.25;
        const on = gaps.filter((g) => g < least);
        push(displays, Math.round((1000 * on.length) / on.reduce((a, g) => a + g, 0)));
      }
      push(rates, (frames * 1000) / elapsed);
      push(worst, value(elapsed) || elapsed / Math.max(frames, 1));
      dropped = Math.max(...gaps) > budget * 1.5;
      if (section.element.open) {
        // The highest rate of the last ten seconds: an app slower than the display can't lower its
        // own budget unless it misses every refresh for that long. Moving to a faster screen
        // shows at once, to a slower one within ten seconds.
        const hz = Math.max(...displays.slice(-20));
        budget = 1000 / hz;
        const stats = [
          Math.min(...rates),
          rates.reduce((a, v) => a + v, 0) / rates.length,
          Math.max(...rates),
        ].map(Math.round);
        for (const [i, v] of stats.entries()) {
          (ticks[i] as HTMLElement).style.left = share(v / hz);
        }
        const rate = rates.at(-1) as number;
        // The rate is marked when its window dropped a frame.
        show(
          fpsBar,
          [rate],
          hz,
          `${Math.round(rate)} fps`,
          dropped,
          `min ${stats[0]} · avg ${stats[1]} · max ${stats[2]}`,
        );
        const scale = devicePixelRatio || 1;
        width = Math.round(box.width * scale);
        height = Math.round(box.height * scale);
        dash = [3 * scale, 3 * scale];
        // Read before this flush's writes below, so it doesn't force a restyle of them.
        const style = getComputedStyle(canvas);
        color = style.color;
        warn = style.getPropertyValue('--vippa-warn') || '#ff6b5e';
        paint = '';
        drawn = -1;
        // A bar whose timings stopped coming is hidden, until they come again.
        hide(cpuBar.line, !cpu.frames);
        hide(gpuBar.line, !gpuTimed());
        hide(legend, !compute || !gpuTimed());
        if (cpu.frames) time(cpuBar, [average(cpu)]);
        const mem = (performance as { memory?: HeapMemory }).memory;
        if (mem) {
          const mb = (v: number): number => Math.round(v / 1048576);
          const used = mem.usedJSHeapSize;
          hide(memBar.line, false);
          show(
            memBar,
            [used],
            mem.totalJSHeapSize,
            `${mb(used)} MB`,
            false,
            `JS heap: ${mb(used)} MB used of ${mb(mem.totalJSHeapSize)} MB reserved, limit ${mb(mem.jsHeapSizeLimit)} MB`,
          );
        }
        if (lastGpu && !gpuBar.line.hidden) {
          const c = average(gpu.compute);
          const r = average(gpu.render);
          // Capped like the graph: no more than the time between frames.
          const k = Math.min(1, interval(elapsed) / lastGpu);
          time(
            gpuBar,
            [c * k, r * k],
            `timer: compute ${c.toFixed(2)} ms · render ${r.toFixed(2)} ms`,
          );
        }
      }
    }
    frames = 0;
    slowest = 0;
    gaps.length = 0;
    start = now;
    // With no GPU answers this window, the app stopped timing the GPU: stop holding the last.
    if (!gpuTimed()) lastGpu = 0;
    for (const s of [cpu, gpu.compute, gpu.render]) Object.assign(s, sum());
  };

  const loop = (now: number): void => {
    if (!manual) count(now);
    frame += 1;
    if (lastShown >= 0) gaps.push(now - lastShown);
    lastShown = now;
    poll();
    flush(now);
    if (color && section.element.open) draw(now);
    rafId = requestAnimationFrame(loop);
  };

  // Called every frame the app times something: writes only what changes.
  const reveal = (b: ReturnType<typeof bar>): void => {
    hide(b.line, false);
    hide(legend, !compute);
  };

  const handle: FpsMonitor = {
    element: section.element,
    tick() {
      if (disposed) return;
      if (!manual) {
        manual = true;
        frames = 0;
        slowest = 0;
        start = lastFrame = performance.now();
        return;
      }
      count(performance.now());
    },
    begin() {
      cpuStart = performance.now();
    },
    end() {
      if (disposed || cpuStart < 0) return;
      reveal(cpuBar);
      add(cpu, performance.now() - cpuStart, frame);
      cpuStart = -1;
    },
    gpu(phase, run) {
      // Only one timer query can run at a time, so a nested call is timed by its outer call.
      if (disposed || !gl || !ext || timing) return run();
      const query = spare.pop() ?? gl.createQuery();
      if (!query) return run();
      compute ||= phase === 'compute';
      reveal(gpuBar);
      timing = true;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      try {
        run();
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        timing = false;
      }
      pending.push({ query, phase, frame });
      while (pending.length > MAX_PENDING) gl.deleteQuery((pending.shift() as Pending).query);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      resize.disconnect();
      if (gl) for (const q of [...spare, ...pending.map((p) => p.query)]) gl.deleteQuery(q);
      section.dispose();
    },
  };
  inner.body.append(row);
  // Disposing the section (directly or through its parent) stops the loop too.
  inner.children.add({ refresh() {}, dispose: () => handle.dispose() });
  rafId = requestAnimationFrame(loop);
  return handle;
}
