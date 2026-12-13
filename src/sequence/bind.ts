import { accepts, copy, engaged, load, walk } from '../controls/state.js';
import type { Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import type { Binding, Values } from './types.js';

/** The text after the last `/`: the property name of a panel path. */
const last = (name: string): string => name.slice(name.lastIndexOf('/') + 1);

const own = (obj: object | undefined, key: string): boolean => !!obj && Object.hasOwn(obj, key);

/** The parts of a binding that read and write a plain object. */
function plain(obj: object) {
  const o = obj as Record<string, unknown>;
  return {
    accepts(key: string, value: unknown): boolean {
      const current = o[key];
      if (value === null || typeof value !== typeof current) return false;
      if (typeof value !== 'object') return true;
      const v = value as Record<string, unknown>;
      return ['r', 'g', 'b'].every((c) => typeof v[c] === 'number');
    },
    read: (key: string): unknown => o[key],
    write(key: string, value: unknown): void {
      const current = o[key];
      if (current && typeof current === 'object' && value && typeof value === 'object') {
        Object.assign(current, value);
      } else {
        o[key] = copy(value);
      }
    },
  };
}

/**
 * Binds a sequence to a plain object, without a panel. A key is a property name; a panel path
 * such as `Look/SATURATION` is resolved by its last segment.
 */
export function fromObject(obj: object): Binding {
  const p = plain(obj);
  const binding: Binding = {
    key: (name) => (own(obj, last(name)) ? last(name) : undefined),
    ...p,
    snapshot: () => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, copy(v)])),
    restore(values) {
      for (const [key, value] of Object.entries(values)) p.write(key, value);
    },
    engage() {},
    release() {},
  };
  return binding;
}

/**
 * Binds a sequence to the controls in `panel`, keyed by path, and to `obj` for keys that no
 * control has. A name resolves to a control path, then to the one control whose property it
 * names, then to a property of `obj`. Controls added after this call are not bound. Values
 * are written without callbacks.
 */
export function fromPanel(panel: Panel, obj?: object): Binding {
  const section = internals(panel);
  const { root } = section;
  const paths = walk(section);
  const byName = new Map<string, string[]>();
  for (const path of paths.keys()) {
    const name = last(path);
    byName.set(name, [...(byName.get(name) ?? []), path]);
  }
  const p = plain(obj ?? {});
  const binding: Binding = {
    key(name) {
      if (paths.has(name)) return name;
      const found = byName.get(last(name)) ?? [];
      if (found.length > 1)
        throw new Error(`vippa: ${name} matches several controls; use its path`);
      if (found[0] !== undefined) return found[0];
      return own(obj, last(name)) ? last(name) : undefined;
    },
    accepts(key, value) {
      const entry = paths.get(key);
      return entry ? accepts(entry, value) : p.accepts(key, value);
    },
    read(key) {
      const entry = paths.get(key);
      return entry ? entry.read() : p.read(key);
    },
    write(key, value) {
      const entry = paths.get(key);
      if (entry) load(entry, copy(value), false);
      else p.write(key, value);
    },
    snapshot() {
      const out: Values = {};
      for (const [path, entry] of paths) out[path] = copy(entry.read());
      for (const [key, value] of Object.entries(obj ?? {})) {
        if (!byName.has(key)) out[key] = copy(value);
      }
      return out;
    },
    restore(values) {
      for (const [key, value] of Object.entries(values)) binding.write(key, value);
    },
    engage(stop) {
      if (engaged.has(root)) throw new Error('vippa: another sequence is engaged in this panel');
      engaged.set(root, stop);
      // So Reset buttons (`actions`) and scene marks see the change.
      panel.refresh();
    },
    release() {
      engaged.delete(root);
      panel.refresh();
    },
  };
  return binding;
}
