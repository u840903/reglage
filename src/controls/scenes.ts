import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, Entry, Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import { folder } from './folder.js';
import { accepts, copy, engaged, load, onFinishChange, walk } from './state.js';

const CSS = `/*rg:scenes*/.rg-scene{display:flex;align-items:center;gap:8px;width:calc(100% - 8px);margin:0 4px;padding:6px 10px 6px 6px;border:0;border-radius:6px;background:0 0;text-align:left;cursor:pointer;transition:background .15s}
.rg-scene:hover{background:var(--f)}
.rg-scene:focus-visible{outline:1px solid var(--a);outline-offset:-1px}
.rg-scene>span{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
.rg-scene b{font-weight:500}
.rg-scene small{font-size:10.5px;line-height:1.35;color:var(--mu)}
.rg-scene svg{flex:none;width:12px;height:12px;fill:none;stroke:var(--mu);stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round;visibility:hidden}
.rg-scene[aria-checked=true] b{color:var(--a)}
.rg-scene[aria-checked=true] svg{visibility:visible;stroke:var(--a)}`;

// Lucide's check icon (ISC license).
const CHECK = '<path d="M20 6 9 17l-5-5"/>';

/** One scene: its values by control path, as `changes()` gives them, and a short description. */
export interface Scene {
  values: Record<string, unknown>;
  description?: string;
}

/** Scenes by name. */
export type Scenes = Record<string, Scene>;

export interface ScenesOptions {
  /** Section title. Default "Scenes". */
  label?: string;
  open?: boolean;
  /** Element before the title, such as `icon(Sparkles)` from `vippa/icon`. */
  icon?: Element;
  /**
   * Storage key for the chosen scene, so `reset` still returns to it after a reload. Use it
   * with `persist`, which restores the values themselves.
   */
  key?: string;
  /** Default `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

export interface ScenesControl {
  /** The scenes section. */
  readonly element: HTMLDetailsElement;
  /** Applies the scene `name`, as clicking it does. */
  apply(name: string): void;
  /** Marks the scene the values match, after values were changed from code. */
  refresh(): void;
  dispose(): void;
}

/**
 * Adds a section at the top of the panel with one clickable row per scene: its name and
 * description. Clicking one sets every control it names to its value, and every control that
 * only other scenes name back to the value it was created with, as user edits, so
 * `onFinishChange` and `persist` see them. Controls no scene names, such as `listen()`
 * readouts, are left alone. The scene the current values match is marked. Call it after
 * `persist`, so it starts from the restored values. A scene that names a path no control has,
 * or gives a value its control rejects (such as a number outside a slider's range), throws.
 */
export function scenes(panel: Panel, list: Scenes, options: ScenesOptions = {}): ScenesControl {
  const section = internals(panel);
  const paths = walk(section);
  for (const [name, scene] of Object.entries(list)) {
    for (const path of Object.keys(scene.values)) {
      const entry = paths.get(path);
      if (!entry) throw new Error(`vippa: scene ${name} names ${path}, which no control has`);
      if (!accepts(entry, scene.values[path]))
        throw new Error(`vippa: scene ${name} gives ${path} a value its control rejects`);
    }
  }

  const box = folder(panel, options.label ?? 'Scenes', { open: options.open, icon: options.icon });
  const inner = internals(box);
  adopt(inner.root, 'scenes', CSS);
  section.body.prepend(box.element);
  inner.body.setAttribute('role', 'radiogroup');

  const names = Object.keys(list);
  const buttons = new Map<string, HTMLButtonElement>();
  for (const [name, scene] of Object.entries(list)) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rg-scene';
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', 'false');
    const text = document.createElement('span');
    const title = document.createElement('b');
    title.textContent = name;
    text.append(title);
    if (scene.description) {
      const desc = document.createElement('small');
      desc.textContent = scene.description;
      text.append(desc);
    }
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = CHECK;
    el.append(text, icon);
    inner.body.append(el);
    buttons.set(name, el);
  }

  // Scenes touch only the controls some scene names, so readouts (`listen()`) and settings
  // that no scene is about keep their values and don't stop a scene from matching.
  const named = new Set(Object.values(list).flatMap((scene) => Object.keys(scene.values)));
  const settable = (): [string, Entry][] => [...walk(section)].filter(([path]) => named.has(path));
  /**
   * The value `path` has under the scene `name`: its own, or the control's starting value. A
   * color value is laid over the current one, as `load` does, so a scene without alpha keeps it.
   */
  const target = (name: string, path: string, entry: Entry): unknown => {
    const values = list[name]?.values ?? {};
    if (!Object.hasOwn(values, path)) return entry.start;
    const value = values[path];
    const current = entry.read();
    return current && typeof current === 'object' ? { ...current, ...(value as object) } : value;
  };
  const same = (name: string, path: string, entry: Entry): boolean =>
    Object.is(entry.snap(entry.read()), entry.snap(target(name, path, entry)));
  const matches = (name: string): boolean =>
    settable().every(([path, entry]) => same(name, path, entry));
  const refresh = (): void => {
    const active = names.find(matches);
    // Only the checked scene is in the tab order, or the first when none is, as in a radio group.
    const focusable = active ?? names[0];
    for (const [name, el] of buttons) {
      el.setAttribute('aria-checked', String(name === active));
      el.tabIndex = name === focusable ? 0 : -1;
    }
  };

  const key = options.key;
  const storage = key ? (options.storage ?? localStorage) : null;
  /** Makes `name` what `reset` returns to, and remembers it. */
  const choose = (name: string): void => {
    for (const [path, entry] of walk(section)) entry.base = copy(target(name, path, entry));
    try {
      if (key) storage?.setItem(key, name);
    } catch (error) {
      report(error);
    }
  };

  let applying = false;
  const apply = (name: string): void => {
    if (!Object.hasOwn(list, name)) throw new Error(`vippa: no scene named ${name}`);
    // A playing or paused sequence is stopped first, so the scene lands on the rest values.
    engaged.get(section.root)?.();
    // Before the values change, so listeners such as `actions` see the new reset target.
    choose(name);
    applying = true;
    try {
      for (const [path, entry] of settable()) {
        if (!same(name, path, entry)) load(entry, copy(target(name, path, entry)), true);
      }
    } finally {
      applying = false;
    }
    refresh();
  };

  const signal = inner.signal;
  for (const [name, el] of buttons) el.addEventListener('click', () => apply(name), { signal });
  // Arrow keys move to the next or previous scene and pick it, as in a radio group.
  inner.body.addEventListener(
    'keydown',
    (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      const at = [...buttons.values()].indexOf(e.target as HTMLButtonElement);
      if (!step || at < 0) return;
      e.preventDefault();
      const name = names[(at + step + names.length) % names.length] as string;
      apply(name);
      buttons.get(name)?.focus();
    },
    { signal },
  );
  const stop = onFinishChange(panel, () => {
    if (!applying) refresh();
  });
  let saved: string | null = null;
  try {
    saved = key ? (storage?.getItem(key) ?? null) : null;
  } catch {
    // Unreadable storage: no scene is chosen.
  }
  if (saved !== null && Object.hasOwn(list, saved)) choose(saved);
  refresh();

  let disposed = false;
  const child: Child = { refresh, dispose: () => handle.dispose() };
  const handle: ScenesControl = {
    element: box.element,
    apply,
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      // Reset no longer has a scene to return to.
      for (const [, entry] of walk(section)) entry.base = entry.start;
      section.children.delete(child);
      box.dispose();
    },
  };
  section.children.add(child);
  return handle;
}

/** @deprecated Use `Scene`. */
export type Preset = Scene;
/** @deprecated Use `Scenes`. */
export type Presets = Scenes;
/** @deprecated Use `ScenesOptions`. */
export type PresetsOptions = ScenesOptions;
/** @deprecated Use `ScenesControl`. */
export type PresetsControl = ScenesControl;

/** @deprecated Use `scenes()`. The same section, titled "Presets" by default. */
export function presets(panel: Panel, list: Scenes, options: ScenesOptions = {}): ScenesControl {
  return scenes(panel, list, { label: 'Presets', ...options });
}
