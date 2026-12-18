import { report } from '../core/control.js';
import type { Panel } from '../core/types.js';
import { N } from './analyse.js';
import { engine, frameOf, QUIET, section, type View, write } from './engine.js';
import { type LiveReading, liveAnalysis } from './live.js';
import { fileSource } from './load.js';
import type { AudioOptions, AudioSection, AudioSource, Features, Onset } from './types.js';

const CSS = `/*rg:audio*/.rg-audio{flex-wrap:wrap;gap:4px 8px}
.rg-audio>button{flex:none;height:22px;padding:0 8px;border:0;border-radius:6px;background:var(--f);font-weight:500;cursor:pointer}
.rg-audio>button[aria-pressed=true]{color:var(--a)}
.rg-audio>input[type=range]{flex:1;min-width:60px;accent-color:var(--a)}
.rg-audio>output,.rg-audio>small{font-variant-numeric:tabular-nums;color:var(--mu)}
.rg-audio>select{flex:1 0 100%}
.rg-audio>small{flex:1 0 100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-audio>i{flex:1;height:4px;border-radius:2px;background:var(--f);overflow:hidden}
.rg-audio>i>b{display:block;height:100%;width:0;background:var(--a)}
.rg-audio.rg-drop{outline:1px dashed var(--a)}`;

const BANDS = ['bass', 'mid', 'treble'] as const;

/**
 * Adds a section that plays music; `frame()` tells a piece what the music is doing now.
 * The section has play and pause, a scrub bar, the time, volume, Load (or drop a file on it),
 * meters for bass, mid and treble, `tracks` in a drop-down, and with `mic` a Mic button.
 * For a music app's player of tracks, see `playlist()`.
 */
export function audio<S = never>(
  panel: Panel,
  source: AudioSource<S> | null,
  options: AudioOptions<S> = {},
): AudioSection<S> {
  const f = section(panel, options, 'audio', CSS, 'rg-audio');
  const { add, text, on, push, widget } = f;
  // live input
  let listening = false;
  let disposed = false;
  let stream: MediaStream | null = null;
  let ownStream = false; // opened here, so closed here
  let input: MediaStreamAudioSourceNode | null = null;
  let reading: LiveReading | null = null;
  let heard: Onset[] = []; // live onsets since the previous frame()
  let liveRaf = 0;
  let liveStart = 0;

  const view: View = {
    track() {
      button.setAttribute('aria-pressed', String(m.playing));
      caption.data = m.playing ? 'Pause' : 'Play';
      idle();
      if (!choice) return;
      const current = e.current();
      if (current < 0 && m.track) {
        const extra = choice.options[names.length] ?? choice.appendChild(new Option());
        extra.text = m.track.name;
        extra.selected = true;
      } else {
        choice.options[names.length]?.remove();
        if (current >= 0) choice.selectedIndex = current;
      }
    },
    time(t) {
      e.bar(t);
      write(readout, `${(t + m.before).toFixed(1)} / ${(e.end() + m.before).toFixed(1)} s`);
      if (!listening && m.track) meter(e.at(t));
    },
    say(s) {
      if (s) status.data = s;
      else idle();
    },
  };
  const button = push('Play');
  const caption = button.firstChild as Text;
  const e = engine<S>(f, options.tracks ?? {}, options.loop ?? true, options.volume ?? 1, view);
  const m = e.handle as AudioSection<S>;
  const { names } = e;
  e.scrub(f);
  const readout = text(add('output'));
  const slider = add('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1';
  slider.step = '0.01';
  slider.value = String(options.volume ?? 1);
  slider.setAttribute('aria-label', 'Volume');
  on(slider, 'input', () => e.volume(Number(slider.value)));
  const load = push('Load');
  let mic: HTMLButtonElement | undefined;
  if (options.mic) {
    mic = push('Mic');
    mic.setAttribute('aria-pressed', 'false');
    on(mic, 'click', () => (listening ? m.stopListening() : m.listen().catch(report)));
  }
  const picker = add('input');
  picker.type = 'file';
  picker.accept = 'audio/*,.sid';
  picker.hidden = true;
  const meters = BANDS.map((name) => {
    const i = add('i');
    i.title = name;
    return add('b', i);
  });
  const widths = [-1, -1, -1]; // the meters' widths, in %, as last shown
  /** Shows loudness and the bands in the meters. */
  const meter = (x: Features): void => {
    BANDS.forEach((name, i) => {
      const w = Math.round(x[name] * 100);
      if (w === widths[i]) return;
      widths[i] = w;
      (meters[i] as HTMLElement).style.width = `${w}%`;
    });
  };
  // the drop-down; its last option, when it isn't one of the tracks, is a loaded file
  const choice = names.length ? add('select') : null;
  if (choice) {
    choice.setAttribute('aria-label', 'Track');
    for (const name of names) choice.add(new Option(name));
    on(choice, 'change', () => e.pick(choice.selectedIndex, false));
  }
  const status = text(add('small'));
  // with tracks, the track shows in the drop-down: this line is for loading and errors
  const idle = (): void => {
    status.data = listening ? 'Listening' : names.length || !m.track ? '' : m.track.name;
  };
  const open = (file: File): void => {
    m.load(options.fromFile?.(file) ?? (fileSource(file) as AudioSource<S>)).catch(report);
  };
  on(button, 'click', () => (m.playing ? m.pause() : void m.play()));
  on(load, 'click', () => picker.click());
  on(picker, 'change', () => picker.files?.[0] && open(picker.files[0]));
  on<DragEvent>(widget, 'dragover', (ev) => {
    ev.preventDefault();
    widget.classList.add('rg-drop');
  });
  on(widget, 'dragleave', () => widget.classList.remove('rg-drop'));
  on<DragEvent>(widget, 'drop', (ev) => {
    ev.preventDefault();
    widget.classList.remove('rg-drop');
    const file = ev.dataTransfer?.files[0];
    if (file) open(file);
  });

  // the microphone, in place of the track
  e.hooks.frame = () =>
    listening
      ? frameOf<S>(
          e.context().currentTime - liveStart,
          reading ?? QUIET,
          heard.splice(0),
          undefined,
        )
      : undefined;
  e.hooks.play = () => m.stopListening();
  e.hooks.dispose = () => {
    m.stopListening();
    disposed = true;
  };
  Object.defineProperty(m, 'listening', { get: () => listening });
  m.listen = async (given) => {
    if (disposed) return;
    m.pause();
    m.stopListening();
    const ctx = e.context();
    // not awaited: without a click it would wait for one; the Mic button is a click
    ctx.resume().catch(() => undefined);
    try {
      stream =
        given ??
        (await navigator.mediaDevices.getUserMedia({
          // raw input: these would flatten the dynamics the analysis looks for
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        }));
    } catch (error) {
      status.data = 'No microphone';
      throw error;
    }
    if (disposed) {
      if (!given) for (const tr of stream.getTracks()) tr.stop();
      return;
    }
    ownStream = !given;
    input = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = N;
    analyser.smoothingTimeConstant = 0;
    input.connect(analyser); // analysed only: not played, so no feedback
    const read = liveAnalysis(ctx.sampleRate);
    const spectrum = new Float32Array(N / 2);
    const wave = new Float32Array(N);
    liveStart = ctx.currentTime;
    reading = null;
    heard = [];
    listening = true;
    idle();
    mic?.setAttribute('aria-pressed', 'true');
    // read the analyser once an animation frame
    const listenTick = (): void => {
      if (!listening) return;
      analyser.getFloatFrequencyData(spectrum);
      analyser.getFloatTimeDomainData(wave);
      reading = read(ctx.currentTime - liveStart, spectrum, wave);
      if (reading.onset) heard.push(reading.onset);
      meter(reading);
      liveRaf = requestAnimationFrame(listenTick);
    };
    listenTick();
  };
  m.stopListening = () => {
    if (!listening) return;
    listening = false;
    cancelAnimationFrame(liveRaf);
    input?.disconnect();
    if (ownStream) for (const tr of stream?.getTracks() ?? []) tr.stop();
    input = stream = null;
    idle();
    mic?.setAttribute('aria-pressed', 'false');
    view.time(m.time);
  };

  view.track();
  view.time(0);
  // the first track: the source, or else the first of the tracks
  if (source) m.load(source).catch(report);
  else e.pick(0, false);
  return m;
}
