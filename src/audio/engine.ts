// What `audio()` and `playlist()` share: the section's frame, the audio clock, loading, the
// events. Each builder adds only its own elements and styles.
import { folder } from '../controls/folder.js';
import { fire, report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { ContainerInternals, Folder, Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import { toTrack } from './load.js';
import type {
  AudioFrame,
  AudioScene,
  AudioSource,
  Features,
  Music,
  MusicEvents,
  Onset,
  SectionOptions,
  Track,
} from './types.js';

/** m:ss */
export const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Sets a text node's text only when it changes: every write is a DOM mutation. */
export const write = (node: Text, s: string): void => {
  if (node.data !== s) node.data = s;
};
/** The index of the first onset after `t`, among onsets in time order. */
const firstAfter = (onsets: readonly Onset[], t: number): number => {
  let lo = 0;
  let hi = onsets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((onsets[mid] as Onset).t > t) hi = mid;
    else lo = mid + 1;
  }
  return lo;
};
export const frameOf = <S>(
  t: number,
  f: Features,
  onsets: Onset[],
  state: S | undefined,
): AudioFrame<S> => ({
  t,
  level: f.level,
  bass: f.bass,
  mid: f.mid,
  treble: f.treble,
  onsets,
  state,
});
export const QUIET: Features = { level: 0, bass: 0, mid: 0, treble: 0 };

/** A track on the timeline, with the scene's seconds before and after its audio. */
interface Entry<S> {
  source: AudioSource<S>;
  before: number;
  after: number;
}

/** The section's frame and the helpers that build its elements. */
export interface Section {
  box: Folder;
  inner: ContainerInternals;
  widget: HTMLDivElement;
  add<K extends keyof HTMLElementTagNameMap>(tag: K, parent?: Element): HTMLElementTagNameMap[K];
  text(parent: Element, s?: string): Text;
  on<E extends Event>(target: EventTarget, type: string, fn: (e: E) => void): void;
  /** A button with `label`, or with an icon of `path` labelled `label`. */
  push(label: string, path?: string): HTMLButtonElement;
}

/** Adds the section (a folder) with one row, its widget classed `className`, and `css`. */
export function section(
  panel: Panel,
  options: SectionOptions,
  name: string,
  css: string,
  className: string,
): Section {
  const box = folder(panel, options.label ?? 'Music', {
    open: options.open,
    icon: options.icon,
    header: options.header,
  });
  const inner = internals(box);
  adopt(inner.root, name, css);
  const add = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    parent: Element = widget,
  ): HTMLElementTagNameMap[K] => parent.appendChild(document.createElement(tag));
  const text = (parent: Element, s = ''): Text => parent.appendChild(document.createTextNode(s));
  const on = <E extends Event>(target: EventTarget, type: string, fn: (e: E) => void): void =>
    target.addEventListener(type, fn as EventListener, { signal: inner.signal });
  const row = add('div', inner.body);
  row.className = 'rg-row';
  row.dataset.control = 'audio';
  const widget: HTMLDivElement = add('div', row);
  widget.className = `rg-widget ${className}`;
  const push = (label: string, path?: string): HTMLButtonElement => {
    const b = add('button');
    b.type = 'button';
    if (path) {
      const svg = b.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.appendChild(document.createElementNS(svg.namespaceURI, 'path')).setAttribute('d', path);
      b.setAttribute('aria-label', label);
    } else text(b, label);
    return b;
  };
  return { box, inner, widget, add, text, on, push };
}

/** What the engine shows through: the builder's own elements. */
export interface View {
  /** Shows what changes with the track, and with play and pause. */
  track(): void;
  /** Shows the time: once a frame while playing, so it writes only what changed. */
  time(t: number): void;
  /** Shows a message under the player ('' when there is none). */
  say(s: string): void;
}

/** The engine's internals, for its builder. */
export interface Engine<S> {
  handle: Music<S>;
  /** The track's place in the tracks, or -1 when it isn't one of them. */
  current(): number;
  names: string[];
  /** Loads track `i`, and plays it with `play`. */
  pick(i: number, play: boolean): void;
  context(): AudioContext;
  /** The analysis at `t`: silence outside the audio (in a scene's before and after). */
  at(t: number): Features;
  volume(v: number): void;
  /** The timeline's start (the scene's before, below 0) and end. */
  start(): number;
  end(): number;
  /** Builds the scrub bar; it seeks, and `bar(t)` moves it by thousandths of the timeline. */
  scrub(f: Section): HTMLInputElement;
  /** Moves the scrub bar when it moves a thousandth; gives its new place, in thousandths. */
  bar(t: number): number | undefined;
  /** Hooks for a builder with more than the track (the mic). */
  hooks: {
    frame?(): AudioFrame<S> | undefined;
    play?(): void;
    dispose?(): void;
  };
}

/**
 * The shared player: the context, its clock, play, pause, seek and load, the loaded tracks,
 * `frame()` and the events. `view` is called back once the handle exists.
 */
export function engine<S>(
  f: Section,
  tracks: Record<string, AudioSource<S> | AudioScene<S>>,
  loop: boolean,
  volume: number,
  view: View,
): Engine<S> {
  const names = Object.keys(tracks);
  const entries: Entry<S>[] = names.map((name) => {
    const x = tracks[name] as AudioSource<S> | AudioScene<S>;
    return 'source' in x
      ? { source: x.source, before: Math.max(0, x.before ?? 0), after: Math.max(0, x.after ?? 0) }
      : { source: x, before: 0, after: 0 };
  });
  // loaded tracks, so playing one again doesn't load and analyse it again
  const cache = new WeakMap<AudioSource<S>, Track<S>>();
  const subs: { [K in keyof MusicEvents<S>]?: Set<(value: never) => void> } = {};
  const emit = <K extends keyof MusicEvents<S>>(event: K, value: MusicEvents<S>[K]): void => {
    const set = subs[event] as Set<(value: MusicEvents<S>[K]) => void> | undefined;
    if (set) fire(set, value);
  };

  let context: AudioContext | null = null;
  let gain: GainNode | null = null;
  let node: AudioBufferSourceNode | null = null;
  let track: Track<S> | null = null;
  let current = -1;
  let playing = false;
  let disposed = false;
  let t = 0; // the time while paused
  let lead = 0; // the scene's seconds before the audio, and after it
  let tail = 0;
  let started = 0; // the context's time at which the track was at 0
  let raf = 0;
  let frameT = 0; // the time of the previous frame() call
  let loading = 0; // counts loads, so a slow one that is overtaken is dropped
  let range: HTMLInputElement | undefined;
  let shown = -1; // the scrub bar's place, in thousandths of the timeline, as last shown

  const audioContext = (): AudioContext => {
    if (!context) {
      context = new AudioContext();
      gain = context.createGain();
      gain.gain.value = volume;
      gain.connect(context.destination);
    }
    return context;
  };
  const duration = (): number => track?.duration ?? 0;
  const end = (): number => duration() + tail;
  const start = (): number => (lead ? -lead : 0); // (not -0)
  /** The music's time now: from the audio clock while playing, held at the end. */
  const now = (): number => {
    if (!playing || !context) return t;
    const d = duration();
    const x = context.currentTime - started;
    return loop && d > 0 ? x % d : Math.min(x, end());
  };
  /** The analysis at `time`: silence outside the audio (in a scene's before and after). */
  const at = (time: number): Features =>
    time < 0 || time > duration() ? QUIET : (track as Track<S>).at(time);
  const stopNode = (): void => {
    node?.stop();
    node?.disconnect();
    node = null;
  };
  /** Stops the audio and the frame loop, where they are. */
  const stop = (): void => {
    t = now();
    playing = false;
    cancelAnimationFrame(raf);
    stopNode();
    frameT = t;
  };
  /** Plays from `at` on the timeline: the audio starts later when `at` is in the scene's before. */
  const startNode = (at: number): void => {
    const ctx = audioContext();
    stopNode();
    started = ctx.currentTime - at;
    if (at >= duration() && !loop) return; // in the after: nothing to play
    node = ctx.createBufferSource();
    node.buffer = (track as Track<S>).buffer;
    node.loop = loop;
    node.connect(gain as GainNode);
    node.start(at < 0 ? ctx.currentTime - at : 0, Math.max(0, at));
  };
  /** Stopped, by pause() or at the end of the timeline. */
  const stopped = (event: 'pause' | 'end'): void => {
    stop();
    view.track();
    view.time(t);
    emit(event, undefined);
  };
  const tick = (): void => {
    if (!playing) return;
    const time = now();
    // the end of the timeline, where now() holds: the audio's end, or its scene's after's
    if (!loop && time >= end()) {
      stopped('end');
      return;
    }
    view.time(time);
    raf = requestAnimationFrame(tick);
  };
  /** Moves to `time` (within the timeline), playing on if playing, and tells 'seek'. */
  const jump = (time: number): void => {
    t = frameT = Math.min(Math.max(start(), time), end());
    if (playing) startNode(t);
    view.time(t);
    emit('seek', t);
  };
  const hooks: Engine<S>['hooks'] = {};

  const handle: Music<S> = {
    element: f.box.element,
    get track() {
      return track;
    },
    get playing() {
      return playing;
    },
    get time() {
      return now();
    },
    get before() {
      return lead;
    },
    get after() {
      return tail;
    },
    on(event, listener) {
      const set = subs[event] ?? new Set();
      subs[event] = set;
      set.add(listener);
      return () => void set.delete(listener);
    },
    frame() {
      const live = hooks.frame?.();
      if (live) return live;
      if (!track) return null;
      const time = now();
      let onsets: Onset[] = [];
      if (playing) {
        // the onsets in (frameT, time], or on both sides of the loop when the music wrapped
        const all = track.onsets;
        const from = firstAfter(all, frameT);
        const to = firstAfter(all, time);
        onsets = time >= frameT ? all.slice(from, to) : all.slice(from).concat(all.slice(0, to));
      }
      frameT = time;
      return frameOf(time, at(time), onsets, track.state(Math.min(Math.max(0, time), duration())));
    },
    async play() {
      if (playing || disposed || !track) return;
      hooks.play?.();
      const ctx = audioContext();
      await ctx.resume().catch(() => undefined); // fails only once closed
      if (playing || disposed || !track) return;
      if (t >= end()) jump(start());
      playing = true;
      frameT = t;
      startNode(t);
      view.track();
      emit('play', undefined);
      tick();
    },
    pause() {
      if (playing) stopped('pause');
    },
    seek(time) {
      if (!disposed && track) jump(time);
    },
    async load(next) {
      const id = ++loading;
      handle.pause();
      view.say('Loading…');
      let loaded: Track<S>;
      try {
        loaded = cache.get(next) ?? toTrack(await next.load(new OfflineAudioContext(2, 1, 44100)));
      } catch (error) {
        if (id === loading) view.say('Could not load');
        throw error;
      }
      cache.set(next, loaded);
      if (id !== loading || disposed) return track as Track<S>;
      track = loaded;
      if (entries[current]?.source !== next)
        current = entries.findIndex((entry) => entry.source === next);
      lead = entries[current]?.before ?? 0;
      tail = entries[current]?.after ?? 0;
      t = frameT = start();
      if (range) {
        range.min = String(t);
        range.max = String(end());
      }
      shown = -1;
      view.say('');
      view.track();
      view.time(t);
      emit('load', loaded);
      emit('seek', t); // a new track starts at its timeline's start
      return loaded;
    },
    dispose() {
      if (disposed) return;
      hooks.dispose?.();
      disposed = true;
      stop();
      void context?.close();
      f.box.dispose();
    },
  };
  f.inner.children.add({ refresh() {}, dispose: () => handle.dispose() });

  // Starting the audio device takes 100 ms or more: do it while the page is idle, not on the
  // first Play (a context made without a click starts suspended; play() resumes it).
  (globalThis.requestIdleCallback ?? setTimeout)(() => disposed || audioContext());

  return {
    handle,
    names,
    hooks,
    current: () => current,
    pick(i, play) {
      const entry = entries[i];
      if (!entry) return;
      current = i;
      handle
        .load(entry.source)
        .then(() => (play ? handle.play() : undefined))
        .catch(report);
    },
    context: audioContext,
    at,
    volume(v) {
      volume = v;
      if (gain) gain.gain.value = v;
    },
    start,
    end,
    scrub(fr) {
      const r = fr.add('input');
      r.type = 'range';
      r.min = '0';
      r.max = '0';
      r.step = 'any';
      r.setAttribute('aria-label', 'Time');
      fr.on(r, 'input', () => handle.seek(Number(r.value)));
      range = r;
      return r;
    },
    bar(time) {
      const span = end() + lead;
      const p = span ? Math.round(((time + lead) / span) * 1000) : 0;
      if (p === shown || !range) return;
      range.value = String(time);
      shown = p;
      return p;
    },
  };
}
