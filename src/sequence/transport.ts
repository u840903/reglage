import { folder } from '../controls/folder.js';
import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import type { Player, Report, Transport, TransportOptions } from './types.js';

const CSS = `/*rg:transport*/.rg-transport{flex-wrap:wrap;gap:4px 8px}
.rg-transport>button{flex:none;width:52px;height:22px;border:0;border-radius:6px;background:var(--f);font-weight:500;cursor:pointer}
.rg-transport>button[aria-pressed=true]{color:var(--a)}
.rg-transport>input[type=range]{flex:1;accent-color:var(--a)}
.rg-transport>select{flex:1 0 100%}
.rg-transport>output{flex:none;font-variant-numeric:tabular-nums;color:var(--mu)}
.rg-transport>label{display:flex;align-items:center;gap:4px;color:var(--mu);cursor:pointer}
.rg-transport>label>input{margin:0;accent-color:var(--a)}`;

/**
 * Adds a section that plays `player`, or one of several sequences by name (a drop-down picks
 * which; switching restores the one before): play and pause, a scrub bar, loop, and the time.
 * Live play runs on the wall clock. Pausing mutes the effects unless "Effects while paused" is
 * checked. Every report goes to `onFrame`, including the one from a restore (Reset).
 */
export function transport(
  panel: Panel,
  players: Player | Record<string, Player>,
  options: TransportOptions = {},
): Transport {
  const named: Record<string, Player> | null = 'apply' in players ? null : players;
  const names = named ? Object.keys(named) : [];
  let player = (named ? named[names[0] as string] : players) as Player;
  if (!player) throw new Error('vippa: transport needs a sequence');
  let name = names[0];
  const box = folder(panel, options.label ?? 'Sequence', {
    open: options.open,
    icon: options.icon,
  });
  const inner = internals(box);
  const { signal } = inner;
  adopt(inner.root, 'transport', CSS);
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    parent: Element,
  ): HTMLElementTagNameMap[K] => parent.appendChild(document.createElement(tag));
  const row = el('div', inner.body);
  row.className = 'rg-row';
  row.dataset.control = 'transport';
  const widget = el('div', row);
  widget.className = 'rg-widget rg-transport';
  const choice = names.length > 1 ? el('select', widget) : null;
  if (choice) {
    choice.setAttribute('aria-label', 'Sequence');
    for (const n of names) choice.add(new Option(n));
  }
  const button = el('button', widget);
  button.type = 'button';
  // Text nodes are updated through `data`, so no childList observer wakes each frame.
  const caption = button.appendChild(document.createTextNode('Play'));
  const range = el('input', widget);
  range.type = 'range';
  range.min = '0';
  const fitRange = (): void => {
    range.max = String(player.seconds);
    range.step = String(1 / player.fps);
  };
  fitRange();
  range.setAttribute('aria-label', 'Time');
  const readout = el('output', widget).appendChild(document.createTextNode(''));
  const check = (text: string, on: boolean): HTMLInputElement => {
    const label = el('label', widget);
    const input = el('input', label);
    input.type = 'checkbox';
    input.checked = on;
    label.append(text);
    return input;
  };
  let loop = options.loop ?? true;
  const loopBox = check('Loop', loop);
  const effectsBox = check('Effects while paused', false);

  let t = 0;
  let playing = false;
  let raf = 0;
  let last = 0;
  let disposed = false;

  const show = (): void => {
    caption.data = playing ? 'Pause' : 'Play';
    button.setAttribute('aria-pressed', String(playing));
    range.value = String(t);
    readout.data = `${t.toFixed(1)} / ${player.seconds.toFixed(1)} s`;
  };
  const emit = (r: Report): void => {
    show();
    try {
      options.onFrame?.(r, t);
    } catch (error) {
      report(error);
    }
  };
  const stop = (): void => {
    playing = false;
    cancelAnimationFrame(raf);
  };

  const frame = (now: number): void => {
    if (!playing) return;
    t += Math.max(0, now - last) / 1000;
    last = now;
    const seconds = player.seconds;
    try {
      if (t < seconds) emit(player.apply(t));
      else if (loop) {
        t %= seconds;
        emit(player.apply(t, { wrap: true }));
      } else {
        t = seconds;
        emit(player.apply(t));
        handle.pause();
        return;
      }
    } catch (error) {
      stop();
      show();
      report(error);
      return;
    }
    raf = requestAnimationFrame(frame);
  };

  /** Mutes the effects unless they show while paused, then seeks to `t`. */
  const hold = (): void => {
    player.mute(!effectsBox.checked);
    emit(player.seek(t));
  };

  const listen = (): (() => void) =>
    player.onRestore((r) => {
      stop();
      emit(r);
      if (!disposed) panel.refresh();
    });
  let off = listen();

  const handle: Transport = {
    element: box.element,
    get name() {
      return name;
    },
    select(next) {
      const p = named?.[next];
      if (!p) throw new Error(`vippa: no sequence "${next}"`);
      if (disposed || next === name) return;
      stop();
      off();
      const had = player.engaged;
      player.restore();
      player = p;
      name = next;
      off = listen();
      t = 0;
      fitRange();
      if (choice) choice.value = next;
      show();
      if (had) panel.refresh();
    },
    get playing() {
      return playing;
    },
    get time() {
      return t;
    },
    play() {
      if (playing || disposed) return;
      player.mute(false);
      if (t >= player.seconds) {
        t = 0;
        emit(player.engaged ? player.apply(0, { wrap: true }) : player.apply(0));
      } else if (!player.engaged) emit(player.apply(t));
      playing = true;
      show();
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!playing) return;
      stop();
      hold();
      panel.refresh();
    },
    seek(time) {
      if (disposed) return;
      stop();
      t = Math.min(Math.max(0, time), player.seconds);
      hold();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      player.restore();
      off();
      box.dispose();
    },
  };

  button.addEventListener('click', () => (playing ? handle.pause() : handle.play()), { signal });
  range.addEventListener('input', () => handle.seek(Number(range.value)), { signal });
  choice?.addEventListener('change', () => handle.select(choice.value), { signal });
  loopBox.addEventListener('change', () => (loop = loopBox.checked), { signal });
  effectsBox.addEventListener(
    'change',
    () => {
      if (!playing && player.engaged) hold();
    },
    { signal },
  );
  // Disposing the section (directly or through the panel) stops playback and restores.
  inner.children.add({ refresh() {}, dispose: () => handle.dispose() });
  show();
  return handle;
}
