import { describe, expect, test } from 'vitest';
import { folder, fps } from '../src/index.ts';
import { frames, makePanel, nextFrame, q } from './helpers.ts';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const barOf = (el: Element, name: string): HTMLElement => {
  const line = [...el.querySelectorAll<HTMLElement>('.rg-bars > div')].find(
    (d) => d.querySelector('span')?.textContent === name,
  );
  if (!line) throw new Error(`no bar ${name}`);
  return line;
};
const timeOf = (el: Element, name: string): string =>
  barOf(el, name).querySelector('output')?.textContent ?? '';
// Runs `work` once per animation frame for `ms`, then a couple more frames to flush.
async function everyFrame(work: () => void, ms = 700): Promise<void> {
  let running = true;
  const loop = (): void => {
    if (!running) return;
    work();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  await wait(ms);
  await frames(2);
  running = false;
}

// A stand-in for a WebGL2 context with EXT_disjoint_timer_query_webgl2: every query answers
// at once with the nanoseconds given for the phase that was last marked in `next`.
function fakeGl(ns: { compute: number; render: number } | null) {
  const answers = new Map<object, number>();
  let open: object | null = null;
  const gl = {
    QUERY_RESULT: 1,
    QUERY_RESULT_AVAILABLE: 2,
    next: 'render' as 'compute' | 'render',
    live: 0,
    getExtension: () => (ns ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null),
    getParameter: () => false,
    createQuery: () => {
      gl.live += 1;
      return {};
    },
    deleteQuery: () => {
      gl.live -= 1;
    },
    beginQuery: (_: number, query: object) => {
      open = query;
    },
    endQuery: () => {
      if (open && ns) answers.set(open, ns[gl.next]);
      open = null;
    },
    getQueryParameter: (query: object, name: number) =>
      name === gl.QUERY_RESULT_AVAILABLE ? answers.has(query) : answers.get(query),
  };
  return gl;
}

describe('fps', () => {
  test('takes an icon before its title', () => {
    const p = makePanel();
    const mark = document.createElement('span');
    const m = fps(p, { icon: mark });
    expect(m.element.querySelector('summary')?.firstElementChild).toBe(mark);
    m.dispose();
  });

  test('is its own section, titled Performance by default', () => {
    const p = makePanel();
    const m = fps(p);
    expect(m.element.tagName).toBe('DETAILS');
    expect(m.element.open).toBe(true);
    expect(q(m.element, 'summary > span').textContent).toBe('Performance');
    const named = fps(p, { label: 'Render', open: false });
    expect(q(named.element, 'summary > span').textContent).toBe('Render');
    expect(named.element.open).toBe(false);
  });

  test('an FPS bar shows the rate, with min, avg and max marked', async () => {
    const p = makePanel();
    const m = fps(p);
    expect(q(m.element, 'summary').textContent).toBe('Performance');
    expect(timeOf(m.element, 'FPS')).toBe('–');
    // A loaded machine can start late; wait for the first windows rather than a fixed time.
    await expect.poll(() => timeOf(m.element, 'FPS'), { timeout: 5000 }).toMatch(/^\d+ fps$/);
    await wait(600);
    expect(Number.parseInt(timeOf(m.element, 'FPS'), 10)).toBeGreaterThan(0);
    const line = barOf(m.element, 'FPS');
    expect(line.title).toMatch(/^min \d+ · avg \d+ · max \d+$/);
    const [lo, avg, hi] = (line.title.match(/\d+/g) ?? []).map(Number);
    expect(lo).toBeLessThanOrEqual(avg as number);
    expect(avg).toBeLessThanOrEqual(hi as number);
    expect(line.querySelectorAll('.rg-bar b')).toHaveLength(3);
  });

  test('the graph spans the full row', () => {
    const p = makePanel();
    const m = fps(p);
    const canvas = q(m.element, 'canvas');
    expect(canvas.getBoundingClientRect().width).toBe(
      q(m.element, '.rg-fps').getBoundingClientRect().width,
    );
  });

  test('counts only tick() calls once the app calls tick()', async () => {
    const p = makePanel();
    const m = fps(p);
    m.tick();
    await wait(600);
    await frames(2);
    expect(timeOf(m.element, 'FPS')).toMatch(/^0 fps/);
  });

  test('shows no CPU or GPU bar until the app reports timings', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(600);
    expect(barOf(m.element, 'CPU').hidden).toBe(true);
    expect(barOf(m.element, 'GPU').hidden).toBe(true);
    expect(q(m.element, 'small').hidden).toBe(true);
  });

  test('begin() and end() show the average CPU time per frame against the budget', async () => {
    const p = makePanel();
    const m = fps(p);
    const busy = (ms: number): void => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    await everyFrame(() => {
      m.begin();
      busy(1);
      m.end();
    });
    expect(barOf(m.element, 'CPU').hidden).toBe(false);
    expect(barOf(m.element, 'GPU').hidden).toBe(true);
    const ms = Number.parseFloat(timeOf(m.element, 'CPU'));
    expect(ms).toBeGreaterThanOrEqual(1);
    expect(timeOf(m.element, 'CPU')).toMatch(/ ms$/);
    expect(q(m.element, 'small').hidden).toBe(true);
  });

  test('gpu() splits the GPU bar into compute and render, with the GPU-only rate', async () => {
    const gl = fakeGl({ compute: 2e6, render: 3e6 });
    const p = makePanel();
    const m = fps(p, { gl: gl as unknown as WebGL2RenderingContext });
    let ran = 0;
    await everyFrame(() => {
      m.gpu('compute', () => {
        ran += 1;
        gl.next = 'compute';
      });
      m.gpu('render', () => {
        ran += 1;
        gl.next = 'render';
        // A nested call runs, but isn't timed on its own.
        m.gpu('render', () => {
          ran += 1;
        });
      });
    });
    expect(ran).toBeGreaterThan(0);
    const line = barOf(m.element, 'GPU');
    expect(line.hidden).toBe(false);
    expect(timeOf(m.element, 'GPU')).toBe('5.00 ms');
    expect(line.title).toBe('timer: compute 2.00 ms · render 3.00 ms');
    const [c, r] = [...line.querySelectorAll<HTMLElement>('i')].map((i) =>
      Number.parseFloat(i.style.width),
    );
    expect((c as number) / (r as number)).toBeCloseTo(2 / 3);
    expect(q(m.element, 'small').hidden).toBe(false);
    m.dispose();
    expect(gl.live).toBe(0);
  });

  test('the rate is marked when a frame was dropped', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(1200);
    // Block the page for longer than a frame, so the display drops at least one.
    const until = performance.now() + 100;
    while (performance.now() < until);
    let marked = false;
    for (let i = 0; i < 60 && !marked; i++) {
      await nextFrame();
      marked = !!barOf(m.element, 'FPS').querySelector('output.rg-over');
    }
    expect(marked).toBe(true);
  });

  test('GPU time is capped by the time between frames, and marked when frames come late', async () => {
    // The timer reports 50 ms a frame, more than the frames take.
    const gl = fakeGl({ compute: 0, render: 50e6 });
    const p = makePanel();
    const m = fps(p, { gl: gl as unknown as WebGL2RenderingContext });
    // Every other frame blocks the page for 40 ms, so frames come late but some on time.
    let odd = false;
    await everyFrame(() => {
      odd = !odd;
      if (odd) {
        const until = performance.now() + 40;
        while (performance.now() < until);
      }
      m.gpu('render', () => {});
    }, 1200);
    const shown = Number.parseFloat(timeOf(m.element, 'GPU'));
    expect(shown).toBeLessThan(50);
    expect(barOf(m.element, 'GPU').querySelector('output')?.classList.contains('rg-over')).toBe(
      true,
    );
    expect(barOf(m.element, 'GPU').title).toBe('timer: compute 0.00 ms · render 50.00 ms');
    // The graph goes above the budget line, there in the warning color.
    const canvas = q<HTMLCanvasElement>(m.element, 'canvas');
    const { data } = canvas
      .getContext('2d')
      ?.getImageData(0, 0, canvas.width, canvas.height / 2) ?? {
      data: [],
    };
    let warm = false;
    for (let i = 0; i < data.length && !warm; i += 4) {
      warm =
        (data[i] as number) > 200 && (data[i + 1] as number) < 140 && (data[i + 3] as number) > 0;
    }
    expect(warm).toBe(true);
    expect(q(m.element, 'small').hidden).toBe(true);
  });

  test('a MEM bar shows the JavaScript heap where the browser tells it', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(700);
    await frames(2);
    const line = barOf(m.element, 'MEM');
    if ('memory' in performance) {
      expect(line.hidden).toBe(false);
      expect(timeOf(m.element, 'MEM')).toMatch(/^\d+ MB$/);
      expect(line.title).toMatch(/^JS heap: \d+ MB used of \d+ MB reserved, limit \d+ MB$/);
    } else {
      expect(line.hidden).toBe(true);
    }
  });

  test('an app slower than the display is still marked, not taken as the display rate', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(1200);
    // Every frame now takes longer than a refresh, so none comes on time. Long enough that a
    // display rate taken from these frames alone would have dropped to the app's.
    await everyFrame(() => {
      const until = performance.now() + 30;
      while (performance.now() < until);
    }, 3000);
    expect(barOf(m.element, 'FPS').querySelector('output.rg-over')).not.toBeNull();
  });

  test('CPU time adds up every begin()/end() pair in a frame', async () => {
    const p = makePanel();
    const m = fps(p);
    const busy = (ms: number): void => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    await everyFrame(() => {
      for (let i = 0; i < 2; i++) {
        m.begin();
        busy(1);
        m.end();
      }
    });
    expect(Number.parseFloat(timeOf(m.element, 'CPU'))).toBeGreaterThanOrEqual(2);
  });

  test('a bar is hidden once its timings stop coming', async () => {
    const p = makePanel();
    const m = fps(p);
    await everyFrame(() => {
      m.begin();
      m.end();
    });
    expect(barOf(m.element, 'CPU').hidden).toBe(false);
    await wait(1200);
    await frames(2);
    expect(barOf(m.element, 'CPU').hidden).toBe(true);
  });

  test('reads the disjoint flag only once a GPU answer is ready', async () => {
    const gl = fakeGl({ compute: 0, render: 1e6 });
    let reads = 0;
    gl.getParameter = () => {
      reads += 1;
      return false;
    };
    const answer = gl.getQueryParameter;
    let ready = false;
    gl.getQueryParameter = (query, name) =>
      name === gl.QUERY_RESULT_AVAILABLE && !ready ? false : answer(query, name);
    const p = makePanel();
    const m = fps(p, { gl: gl as unknown as WebGL2RenderingContext });
    m.gpu('render', () => {});
    await frames(3);
    expect(reads).toBe(0);
    ready = true;
    await frames(2);
    expect(reads).toBe(1);
    m.dispose();
  });

  test('timing every frame writes hidden only when it changes', async () => {
    const p = makePanel();
    const m = fps(p);
    m.begin();
    m.end();
    const writes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(m.element, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    await everyFrame(() => {
      m.begin();
      m.end();
    }, 300);
    observer.disconnect();
    expect(writes).toHaveLength(0);
    m.dispose();
  });

  test('gpu() only runs the work without a context or the timer extension', () => {
    const p = makePanel();
    const plain = fps(p);
    const none = fps(p, { gl: fakeGl(null) as unknown as WebGL2RenderingContext });
    let ran = 0;
    plain.gpu('render', () => ran++);
    none.gpu('compute', () => ran++);
    expect(ran).toBe(2);
    expect(barOf(none.element, 'GPU').hidden).toBe(true);
  });

  test('dispose removes the section, and disposing the parent disposes it', () => {
    const p = makePanel();
    const f = folder(p, 'Stats');
    const m = fps(f);
    const n = fps(p);
    expect(m.element.isConnected).toBe(true);
    f.dispose();
    expect(m.element.isConnected).toBe(false);
    n.dispose();
    expect(n.element.isConnected).toBe(false);
    expect(() => n.dispose()).not.toThrow();
  });
});
