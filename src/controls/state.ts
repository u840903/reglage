import { report } from '../core/control.js';
import type { Container, ContainerInternals, Entry } from '../core/types.js';
import { entries, internals, sectionOf } from '../core/types.js';

/** Every value control under `section`, keyed by `Folder/…/key`, relative to `section`. */
export function walk(
  section: ContainerInternals,
  prefix = '',
  out: Map<string, Entry> = new Map(),
): Map<string, Entry> {
  for (const child of section.children) {
    const sub = sectionOf(child);
    if (sub) {
      walk(sub, `${prefix}${sub.name}/`, out);
      continue;
    }
    const entry = entries.get(child);
    if (!entry) continue;
    const path = prefix + entry.name;
    if (out.has(path)) throw new Error(`vippa: two controls share the path ${path}`);
    out.set(path, entry);
  }
  return out;
}

/**
 * Panels with an engaged sequence, by shadow root, with the function that stops it (restoring
 * the values from before it engaged). A panel and its folders share one root. While a root is
 * here, `persist` saves nothing and `reset` stops the sequence instead.
 */
export const engaged: WeakMap<ShadowRoot, () => void> = new WeakMap();

export const copy = (v: unknown): unknown => (v && typeof v === 'object' ? { ...v } : v);
export const changed = (e: Entry): boolean => !Object.is(e.snap(e.read()), e.snap(e.start));
/** Whether `e` differs from where `reset` would put it. */
export const moved = (e: Entry): boolean => !Object.is(e.snap(e.read()), e.snap(e.base));

/** Writes `value`, changing a color object in place, as a user edit or silently. */
export function load(e: Entry, value: unknown, user: boolean): void {
  const current = e.read();
  const next = current && typeof current === 'object' ? Object.assign(current, value) : value;
  if (user) e.commit(next);
  else e.set(next);
}

export function accepts(e: Entry, value: unknown): boolean {
  if (e.start && typeof e.start === 'object') {
    const o = value as Record<string, unknown>;
    if (!o || typeof o !== 'object' || !['r', 'g', 'b'].every((c) => typeof o[c] === 'number')) {
      return false;
    }
  } else if (value === null || typeof value !== typeof e.start) {
    return false;
  }
  try {
    return !e.accepts || !!e.accepts(value);
  } catch {
    return false;
  }
}

/** Calls `cb(value, path)` after a committed user edit to any control inside `container`. */
export function onFinishChange(
  container: Container,
  cb: (value: unknown, path: string) => void,
): () => void {
  const { finish } = internals(container);
  finish.add(cb);
  return () => finish.delete(cb);
}

/** The values that differ from the values their controls were created with, by path. */
export function changes(container: Container): Record<string, unknown> {
  return values(container, changed);
}

/** Every value inside `container`, or those `keep` accepts, by path. */
export function values(
  container: Container,
  keep?: (e: Entry) => boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [path, entry] of walk(internals(container))) {
    if (!keep || keep(entry)) out[path] = copy(entry.read());
  }
  return out;
}

/**
 * Puts every control back to the value it was created with, or to the value the chosen scene
 * gave it, firing callbacks as a user edit. While a sequence is engaged in the panel, it stops
 * the sequence instead, which puts back the values from before it engaged.
 */
export function reset(container: Container): void {
  const section = internals(container);
  const stop = engaged.get(section.root);
  if (stop) {
    stop();
    return;
  }
  for (const entry of walk(section).values()) {
    if (moved(entry)) load(entry, copy(entry.base), true);
  }
}

export interface PersistOptions {
  /** Storage key. */
  key: string;
  /** Default `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

/**
 * Restores saved values into the controls inside `container` (without callbacks), then saves
 * `changes(container)` after every committed edit. Call it after adding the controls. While a
 * sequence is engaged in the panel, nothing is saved, so playback values never reach storage.
 * Returns a function that stops saving.
 */
export function persist(container: Container, options: PersistOptions): () => void {
  const section = internals(container);
  const storage = options.storage ?? localStorage;
  let saved: unknown = null;
  try {
    saved = JSON.parse(storage.getItem(options.key) ?? 'null');
  } catch {
    // Unreadable data is ignored and overwritten on the next save.
  }
  if (saved && typeof saved === 'object') {
    const values = saved as Record<string, unknown>;
    for (const [path, entry] of walk(section)) {
      if (Object.hasOwn(values, path) && accepts(entry, values[path])) {
        load(entry, values[path], false);
      }
    }
  }
  // One save per task: `reset` commits every control, which would otherwise save each time.
  let queued = false;
  return onFinishChange(container, () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (engaged.has(section.root)) return;
      try {
        storage.setItem(options.key, JSON.stringify(changes(container)));
      } catch (error) {
        report(error);
      }
    });
  });
}
