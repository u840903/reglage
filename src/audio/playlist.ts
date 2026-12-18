import type { Panel } from '../core/types.js';
import { clock, engine, section, type View, write } from './engine.js';
import type { AudioScene, AudioSource, Music, PlaylistOptions } from './types.js';

const CSS = `/*rg:playlist*/.rg-list{flex-wrap:wrap;gap:6px 0;padding:4px 0 2px}
.rg-np{flex:1 0 100%;min-width:0}
.rg-np>b,.rg-np>span,.rg-list>small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-np>b{font-size:13px;font-weight:600}
.rg-np>span,.rg-list>small{color:var(--mu)}
.rg-list>small{flex:1 0 100%}
.rg-list>input[type=range]{flex:1 0 100%;height:14px;margin:4px 0 0;appearance:none;background:none;cursor:pointer}
.rg-list>input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(90deg,var(--fg) var(--p,0%),var(--f) var(--p,0%))}
.rg-list>input[type=range]::-moz-range-track{height:4px;border-radius:2px;background:linear-gradient(90deg,var(--fg) var(--p,0%),var(--f) var(--p,0%))}
.rg-list>input[type=range]::-webkit-slider-thumb{appearance:none;width:10px;height:10px;margin-top:-3px;border-radius:50%;background:var(--fg)}
.rg-list>input[type=range]::-moz-range-thumb{width:10px;height:10px;border:0;border-radius:50%;background:var(--fg)}
.rg-times{flex:1 0 100%;display:flex;justify-content:space-between;font-size:10px;color:var(--mu);font-variant-numeric:tabular-nums}
.rg-list>button{flex:none;display:grid;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:50%;background:none;color:var(--fg);cursor:pointer}
.rg-list>button:hover{background:var(--f)}
.rg-list>button[aria-label=Previous]{margin-left:auto}
.rg-list>button[aria-label=Next]{margin-right:auto}
.rg-list>button[aria-pressed]{width:44px;height:44px;margin:0 14px;background:var(--fg);color:var(--bg)}
.rg-list>button[aria-pressed]:hover{background:var(--fg);opacity:.9}
.rg-list>button svg{width:16px;height:16px;fill:currentColor}
.rg-list>button[aria-pressed] svg{width:18px;height:18px}
.rg-list>ol{flex:1 0 100%;max-height:150px;overflow:auto;margin:6px 0 0;padding:6px 0 0;border-top:1px solid var(--f);list-style:none}
.rg-list>ol button{display:flex;gap:8px;width:100%;padding:5px 6px;border:0;border-radius:6px;background:none;color:var(--fg);text-align:left;cursor:pointer}
.rg-list>ol button:hover{background:var(--f)}
.rg-list>ol button>i{flex:none;width:14px;color:var(--mu);font-style:normal;font-variant-numeric:tabular-nums}
.rg-list>ol button>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-list>ol button[aria-current=true]{background:var(--f);font-weight:600}`;

// a music app's icons, 24 × 24
const PLAY = 'M8 5.5v13l11-6.5z';
const PAUSE = 'M7 5h3.5v14H7zm6.5 0H17v14h-3.5z';

/**
 * Adds a music app's player for `tracks`: the track playing and its place, a scrub bar with
 * elapsed and remaining time, Previous, Play/Pause and Next, and the tracks as a list. Picking a
 * track (a row, Previous, Next) plays it; a track that ends stops there. A track can be a scene,
 * `{ source, before, after }`: seconds before and after its audio on one timeline.
 */
export function playlist<S = never>(
  panel: Panel,
  tracks: Record<string, AudioSource<S> | AudioScene<S>>,
  options: PlaylistOptions = {},
): Music<S> {
  const f = section(panel, options, 'playlist', CSS, 'rg-list');
  const { add, text, on, push } = f;
  const view: View = {
    track() {
      const { playing } = m;
      const current = e.current();
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      path.setAttribute('d', playing ? PAUSE : PLAY);
      write(title, names[current] ?? m.track?.name ?? '');
      write(where, current < 0 ? '' : `${current + 1} of ${names.length}`);
      rows.forEach((r, i) => {
        r.setAttribute('aria-current', String(i === current));
      });
    },
    time(t) {
      const p = e.bar(t);
      if (p !== undefined) range.style.setProperty('--p', `${p / 10}%`);
      write(elapsed, clock(t + m.before));
      write(remaining, `-${clock(Math.max(0, e.end() - t))}`);
    },
    say(s) {
      write(status, s);
    },
  };
  const e = engine<S>(f, tracks, options.loop ?? false, options.volume ?? 1, view);
  const m = e.handle;
  const { names } = e;
  // now playing: the track's name, and where it is in the playlist
  const np = add('div');
  np.className = 'rg-np';
  const title = text(add('b', np));
  const where = text(add('span', np));
  const range = e.scrub(f);
  // elapsed and remaining, under the bar
  const times = add('div');
  times.className = 'rg-times';
  const elapsed = text(add('span', times));
  const remaining = text(add('span', times));
  /** Moves through the playlist by `by` (wrapping), and plays it. */
  const skip = (by: number): void =>
    e.pick((Math.max(0, e.current()) + by + names.length) % names.length, true);
  // more than 2 s in: back to the start of this one; otherwise the one before
  on(push('Previous', 'M6 5h2.5v14H6zm3 7 9.5 7V5z'), 'click', () =>
    m.time + m.before > 2 ? m.seek(e.start()) : skip(-1),
  );
  const button = push('Play', PLAY);
  const path = button.querySelector('path') as SVGPathElement;
  on(button, 'click', () => (m.playing ? m.pause() : void m.play()));
  on(push('Next', 'M15.5 5H18v14h-2.5zM5.5 5v14l9.5-7z'), 'click', () => skip(1));
  // the playlist: click one to play it
  const ol = add('ol');
  const rows = names.map((name, i) => {
    const b = add('button', add('li', ol));
    b.type = 'button';
    b.title = name;
    text(add('i', b), String(i + 1));
    text(add('span', b), name);
    on(b, 'click', () => e.pick(i, true));
    return b;
  });
  const status = text(add('small'));
  view.track();
  view.time(0);
  e.pick(0, false);
  return m;
}
