import { report } from '../core/control.js';
import { type Compiled, compile, same } from './compile.js';
import type { Binding, Effect, Player, Report, SequenceDef, Values } from './types.js';

const empty = (seek: boolean): Report => ({ changed: [], started: [], active: [], seek });

/**
 * Plays `def` into `binding`. The first `apply` or `seek` engages it: the bound values at that
 * moment become the rest values that `restore()` puts back, and while it is engaged, `persist`
 * saves nothing and Reset stops it. A bad definition throws here.
 */
export function sequence(binding: Binding, def: SequenceDef): Player {
  let rest: Values = binding.snapshot();
  let compiled: Compiled = compile(def, rest, binding);
  let engaged = false;
  let muted = false;
  let prev: number | undefined;
  // Keys the last frame's effect wrote that the value track doesn't hold.
  let effectKeys = new Set<string>();
  const listeners = new Set<(report: Report) => void>();

  const engage = (): void => {
    if (engaged) return;
    const values = binding.snapshot();
    const next = compile(def, values, binding);
    binding.engage(() => player.restore());
    rest = values;
    compiled = next;
    engaged = true;
    prev = undefined;
    effectKeys = new Set();
  };

  /** Writes the values at `t`; returns the cut keys written and the active effects. */
  const write = (t: number): { changed: string[]; active: Effect[] } => {
    const { values, active } = compiled.at(t, !muted);
    const keys = new Set(compiled.keys);
    const next = new Set<string>();
    for (const key of Object.keys(values)) if (!keys.has(key)) next.add(key);
    for (const key of effectKeys) if (!next.has(key)) values[key] = rest[key];
    effectKeys = next;
    const changed: string[] = [];
    for (const [key, value] of Object.entries(values)) {
      if (same(binding.read(key), value)) continue;
      binding.write(key, value);
      if (compiled.cut.has(key) || typeof value !== 'number') changed.push(key);
    }
    return { changed, active };
  };

  const player: Player = {
    get seconds() {
      return compiled.seconds;
    },
    get fps() {
      return compiled.fps;
    },
    get engaged() {
      return engaged;
    },
    get effects() {
      return engaged ? compiled.effects : compile(def, binding.snapshot(), binding).effects;
    },
    at(t) {
      const c = engaged ? compiled : compile(def, binding.snapshot(), binding);
      return c.at(t, !muted);
    },
    apply(t, options = {}) {
      engage();
      if (prev !== undefined && t < prev && !options.wrap) {
        throw new Error(
          'vippa: apply(t) went back in time; call seek(t), or apply(t, { wrap: true }) for a loop',
        );
      }
      const { changed, active } = write(t);
      const from = prev;
      prev = t;
      const window =
        from === undefined
          ? compiled.between(t, t, true)
          : options.wrap
            ? ((a, b) => ({
                effects: [...a.effects, ...b.effects],
                triggers: [...a.triggers, ...b.triggers],
              }))(compiled.between(from, compiled.seconds), compiled.between(0, t, true))
            : compiled.between(from, t);
      for (const trigger of window.triggers) {
        try {
          trigger.run({ t, rng: compiled.rng(trigger) });
        } catch (error) {
          report(error);
        }
      }
      return { changed, started: muted ? [] : window.effects, active, seek: false };
    },
    seek(t) {
      engage();
      const { changed, active } = write(t);
      prev = t;
      return { changed, started: [], active, seek: true };
    },
    mute(flag = true) {
      muted = flag;
    },
    restore() {
      if (!engaged) return empty(true);
      const changed = Object.keys(rest).filter(
        (key) =>
          (compiled.cut.has(key) || typeof rest[key] !== 'number') &&
          !same(binding.read(key), rest[key]),
      );
      binding.restore(rest);
      engaged = false;
      prev = undefined;
      effectKeys = new Set();
      binding.release();
      const result: Report = { ...empty(true), changed };
      for (const cb of [...listeners]) {
        try {
          cb(result);
        } catch (error) {
          report(error);
        }
      }
      return result;
    },
    onRestore(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  return player;
}
