import { adopt } from '../core/styles.js';
import type { Child, Entry, Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import { folder } from './folder.js';
import { accepts, copy, load, onFinishChange, walk } from './state.js';

const CSS = `/*rg:presets*/.rg-preset{display:flex;align-items:center;gap:8px;width:calc(100% - 8px);margin:0 4px;padding:6px 10px 6px 6px;border:0;border-radius:6px;background:0 0;text-align:left;cursor:pointer;transition:background .15s}
.rg-preset:hover{background:var(--f)}
.rg-preset:focus-visible{outline:1px solid var(--a);outline-offset:-1px}
.rg-preset>span{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
.rg-preset b{font-weight:500}
.rg-preset small{font-size:10.5px;line-height:1.35;color:var(--mu)}
.rg-preset svg{flex:none;width:12px;height:12px;fill:none;stroke:var(--mu);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;visibility:hidden}
[aria-checked=true] b{color:var(--a)}
[aria-checked=true] svg{visibility:visible;stroke:var(--a)}`;

const CHECK = '<path d="m3 7.4 2.6 2.6L11 4.5"/>';

/** One preset: its values by control path, as `changes()` gives them, and a short description. */
export interface Preset {
  values: Record<string, unknown>;
  description?: string;
}

/** Presets by name. */
export type Presets = Record<string, Preset>;

export interface PresetsControl {
  /** The presets section. */
  readonly element: HTMLDetailsElement;
  /** Applies the preset `name`, as clicking it does. */
  apply(name: string): void;
  /** Marks the preset the values match, after values were changed from code. */
  refresh(): void;
  dispose(): void;
}

/**
 * Adds a section at the top of the panel with one clickable row per preset: its name and
 * description. Clicking one sets every control it names to its value, and every control that
 * only other presets name back to the value it was created with, as user edits, so
 * `onFinishChange` and `persist` see them. Controls no preset names, such as `listen()`
 * readouts, are left alone and don't affect which preset is marked. The preset the current values match is marked. Call it after
 * `persist`, so it starts from the restored values. A preset that names a path no control has,
 * or gives a value its control rejects (such as a number outside a slider's range), throws.
 */
export function presets(
  panel: Panel,
  list: Presets,
  options: { label?: string; open?: boolean; icon?: Element } = {},
): PresetsControl {
  const section = internals(panel);
  const paths = walk(section);
  for (const [name, preset] of Object.entries(list)) {
    for (const path of Object.keys(preset.values)) {
      const entry = paths.get(path);
      if (!entry) throw new Error(`vippa: preset ${name} names ${path}, which no control has`);
      if (!accepts(entry, preset.values[path]))
        throw new Error(`vippa: preset ${name} gives ${path} a value its control rejects`);
    }
  }

  const box = folder(panel, options.label ?? 'Presets', { open: options.open, icon: options.icon });
  const inner = internals(box);
  adopt(inner.root, 'presets', CSS);
  section.body.prepend(box.element);
  inner.body.setAttribute('role', 'radiogroup');

  const buttons = new Map<string, HTMLButtonElement>();
  for (const [name, preset] of Object.entries(list)) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rg-preset';
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', 'false');
    const text = document.createElement('span');
    const title = document.createElement('b');
    title.textContent = name;
    text.append(title);
    if (preset.description) {
      const desc = document.createElement('small');
      desc.textContent = preset.description;
      text.append(desc);
    }
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 14 14');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = CHECK;
    el.append(text, icon);
    inner.body.append(el);
    buttons.set(name, el);
  }

  // Presets touch only the controls some preset names, so readouts (`listen()`) and settings
  // that no preset is about keep their values and don't stop a preset from matching.
  const named = new Set(Object.values(list).flatMap((preset) => Object.keys(preset.values)));
  const settable = (): [string, Entry][] => [...walk(section)].filter(([path]) => named.has(path));
  /**
   * The value `path` has under the preset `name`: its own, or the control's starting value. A
   * color value is laid over the current one, as `load` does, so a preset without alpha keeps it.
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
    const active = Object.keys(list).find(matches);
    // Only the checked preset is in the tab order, or the first when none is, as in a radio group.
    const focusable = active ?? Object.keys(list)[0];
    for (const [name, el] of buttons) {
      el.setAttribute('aria-checked', String(name === active));
      el.tabIndex = name === focusable ? 0 : -1;
    }
  };

  let applying = false;
  const apply = (name: string): void => {
    if (!Object.hasOwn(list, name)) throw new Error(`vippa: no preset named ${name}`);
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
  const names = [...buttons.keys()];
  for (const [name, el] of buttons) el.addEventListener('click', () => apply(name), { signal });
  // Arrow keys move to the next or previous preset and pick it, as in a radio group.
  inner.body.addEventListener(
    'keydown',
    (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      const at = names.findIndex((n) => buttons.get(n) === e.target);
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
  refresh();

  let disposed = false;
  const child: Child = { refresh, dispose: () => handle.dispose() };
  const handle: PresetsControl = {
    element: box.element,
    apply,
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      section.children.delete(child);
      box.dispose();
    },
  };
  section.children.add(child);
  return handle;
}
