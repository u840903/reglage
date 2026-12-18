import { fire } from '../core/control.js';
import { type Compiled, carry, compile, restored, restoreRest, same } from './compile.js';
import type { Binding, Effect, Player, Report, SequenceDef, Values } from './types.js';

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
  const effectKeys = new Set<string>();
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
    effectKeys.clear();
  };

  /** Writes the values at `t`; returns the cut keys written and the active effects. */
  const write = (t: number): { changed: string[]; active: Effect[] } => {
    const { values, active } = compiled.at(t, !muted);
    carry(values, compiled.keys, effectKeys, rest);
    const changed: string[] = [];
    for (const key in values) {
      const value = values[key];
      if (same(binding.read(key), value)) continue;
      binding.write(key, value);
      if (compiled.cut.has(key) || typeof value !== 'number') changed.push(key);
    }
    return { changed, active };
  };

  /** The engaged compilation, or a fresh one against the values now. */
  const live = (): Compiled => (engaged ? compiled : compile(def, binding.snapshot(), binding));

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
      return live().effects;
    },
    at(t) {
      return live().at(t, !muted);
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
      const started = compiled.advance(
        from ?? t,
        t,
        from !== undefined && !!options.wrap,
        from === undefined,
      );
      return { changed, started: muted ? [] : started, active, seek: false };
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
      if (!engaged) return restored();
      const result = restoreRest(binding, rest, Object.keys(rest), compiled.cut);
      engaged = false;
      prev = undefined;
      effectKeys.clear();
      fire(listeners, result);
      return result;
    },
    onRestore(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  return player;
}
