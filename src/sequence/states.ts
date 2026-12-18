import { folder } from '../controls/folder.js';
import { fire } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import {
  type Compiled,
  carry,
  compile,
  NONE,
  restored,
  restoreRest,
  same,
  smoothstep,
} from './compile.js';
import type { Binding, StateButtons, StateDef, States, StatesOptions, Values } from './types.js';

/**
 * Named sequences, one per state, switched by name with a fade between them
 * ([design](../../docs/designs/states.md)). A looping state repeats while it lasts; one with
 * `next` hands over to that state when it ends. `update(now)` writes the values for the
 * wall-clock time `now`, in seconds. A bad definition throws here.
 */
export function states<N extends string>(
  binding: Binding,
  defs: Record<N, StateDef<NoInfer<N>>>,
  options: StatesOptions<N> = {},
): States<N> {
  const names = Object.keys(defs) as N[];
  const first = options.initial ?? names[0];
  if (first === undefined || !(first in defs)) throw new Error('vippa: states need a first state');
  for (const name of names) {
    const next = defs[name].next;
    if (next !== undefined && !(next in defs)) {
      throw new Error(`vippa: state "${name}" goes to "${next}", which isn't a state`);
    }
  }
  const enter = (name: N): number => defs[name].enter ?? options.fade ?? 0.6;
  let rest: Values = binding.snapshot();
  const build = (): Record<N, Compiled> =>
    Object.fromEntries(names.map((n) => [n, compile(defs[n], rest, binding)])) as Record<
      N,
      Compiled
    >;
  let compiled = build(); // throws on a bad definition; rebuilt against the rest values on engage
  let keys = new Set<string>(); // every key any state's value track names
  let cut = new Set<string>();

  let engaged = false;
  let current: N = first;
  let entered: number | undefined; // wall-clock time the current state began (set by update)
  let prev: number | undefined; // the state's time at the previous update
  let startAt = 0; // seconds into the state at which it begins (go's `at`)
  let from: Values | null = null; // the values shown when the fade began
  let fadeStart: number | undefined;
  let fade = 0;
  // Keys the last frame's effect wrote that no value track holds.
  const effectKeys = new Set<string>();
  let target: Values = {}; // the values to show, reused frame to frame
  let shown: Values = {};
  const listeners = new Set<(change: [N, N]) => void>();

  const switchTo = (name: N, seconds: number, at = 0): void => {
    const previous = current;
    current = name;
    entered = undefined;
    startAt = at;
    prev = undefined;
    from = engaged ? { ...shown } : null;
    fadeStart = undefined;
    fade = seconds;
    fire(listeners, [name, previous]);
  };

  const machine: States<N> = {
    names,
    get current() {
      return current;
    },
    get engaged() {
      return engaged;
    },
    go(name, opts = {}) {
      if (!(name in defs)) throw new Error(`vippa: no state "${name}"`);
      switchTo(name, opts.fade ?? enter(name), Math.max(0, opts.at ?? 0));
    },
    update(now) {
      if (!engaged) {
        rest = binding.snapshot();
        compiled = build();
        keys = new Set(names.flatMap((n) => [...compiled[n].keys]));
        cut = new Set(names.flatMap((n) => [...compiled[n].cut]));
        binding.engage(() => machine.restore());
        engaged = true;
        target = {};
      }
      // a one-shot state that has ended hands over (possibly several, if frames were long)
      for (let hops = 0; hops < names.length; hops++) {
        const def = defs[current];
        if (entered === undefined || def.loop || now - entered < compiled[current].seconds) break;
        if (def.next === undefined) break;
        const done = entered + compiled[current].seconds;
        switchTo(def.next, enter(def.next));
        entered = done;
        fadeStart = done;
      }
      const c = compiled[current];
      const def = defs[current];
      if (entered === undefined) {
        entered = now - startAt;
        // begun part-way (go's `at`): what came before that point has passed, unfired
        if (startAt > 0) prev = def.loop ? startAt % c.seconds : Math.min(startAt, c.seconds);
      }
      fadeStart ??= now;
      const raw = now - entered;
      const wrapped = def.loop ? raw % c.seconds : Math.min(raw, c.seconds);
      const { values: track, active } = c.at(wrapped, true);
      // an effect's own key given its rest value last frame is done with
      for (const key in target) if (!keys.has(key) && !effectKeys.has(key)) delete target[key];
      for (const key of keys) target[key] = key in track ? track[key] : rest[key];
      carry(track, keys, effectKeys, rest, target);

      const u = from && fade > 0 ? Math.min(1, Math.max(0, (now - fadeStart) / fade)) : 1;
      if (u >= 1) from = null;
      const e = smoothstep(u);
      let changed: string[] | undefined;
      for (const key in target) {
        const a = from?.[key];
        const b = target[key];
        const value =
          from && typeof a === 'number' && typeof b === 'number' && !cut.has(key)
            ? a + (b - a) * e
            : from && u < 0.5 && key in from
              ? a
              : b;
        shown[key] = value;
        if (same(binding.read(key), value)) continue;
        binding.write(key, value);
        if (cut.has(key) || typeof value !== 'number') {
          changed ??= [];
          changed.push(key);
        }
      }
      // triggers and effects starting since the previous update, on the state's own time
      const started = c.advance(
        prev ?? 0,
        wrapped,
        prev !== undefined && wrapped < prev,
        prev === undefined,
      );
      prev = wrapped;
      return { changed: changed ?? NONE, started, active, seek: false };
    },
    restore() {
      if (!engaged) return restored();
      const result = restoreRest(binding, rest, keys, cut);
      engaged = false;
      entered = prev = fadeStart = undefined;
      from = null;
      shown = {};
      effectKeys.clear();
      return result;
    },
    onChange(cb) {
      const listener = ([name, previous]: [N, N]): void => cb(name, previous);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return machine;
}

const CSS = `/*rg:states*/.rg-states{flex-wrap:wrap;gap:4px}
.rg-states>button{flex:none;height:22px;padding:0 8px;border:0;border-radius:6px;background:var(--f);font-weight:500;cursor:pointer}
.rg-states>button[aria-pressed=true]{color:var(--a)}`;

/** Adds a section with a button per state, the current one pressed; a click switches to it. */
export function stateButtons<N extends string>(
  panel: Panel,
  machine: States<N>,
  options: { label?: string; open?: boolean; icon?: Element } = {},
): StateButtons {
  const box = folder(panel, options.label ?? 'States', { open: options.open, icon: options.icon });
  const inner = internals(box);
  adopt(inner.root, 'states', CSS);
  const row = inner.body.appendChild(document.createElement('div'));
  row.className = 'rg-row';
  row.dataset.control = 'states';
  const widget = row.appendChild(document.createElement('div'));
  widget.className = 'rg-widget rg-states';
  const buttons = machine.names.map((name) => {
    const b = widget.appendChild(document.createElement('button'));
    b.type = 'button';
    b.textContent = name;
    b.addEventListener('click', () => machine.go(name), { signal: inner.signal });
    return b;
  });
  const mark = (): void => {
    buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(machine.names[i] === machine.current));
    });
  };
  mark();
  const off = machine.onChange(mark);
  return {
    element: box.element,
    dispose() {
      off();
      box.dispose();
    },
  };
}
