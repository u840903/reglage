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
.rg-preset[aria-pressed=true] b{color:var(--a)}
.rg-preset[aria-pressed=true] svg{visibility:visible;stroke:var(--a)}`;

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
 * description. Clicking one sets every control it names to its value and every other control
 * back to the value it was created with, as user edits, so `onFinishChange` and `persist` see
 * them. The preset the current values match is marked. Call it after adding the controls (and
 * after `persist`, so it starts from the restored values). A preset that names a path no control
 * has throws.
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
      if (!paths.has(path))
        throw new Error(`vippa: preset ${name} names ${path}, which no control has`);
    }
  }

  const box = folder(panel, options.label ?? 'Presets', { open: options.open, icon: options.icon });
  const inner = internals(box);
  adopt(inner.root, 'presets', CSS);
  section.body.prepend(box.element);

  const buttons = new Map<string, HTMLButtonElement>();
  for (const [name, preset] of Object.entries(list)) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rg-preset';
    el.setAttribute('aria-pressed', 'false');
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

  /** The value `path` has under the preset `name`: its own, or the control's starting value. */
  const target = (name: string, path: string, entry: Entry): unknown => {
    const values = list[name]?.values ?? {};
    return Object.hasOwn(values, path) ? values[path] : entry.start;
  };
  const matches = (name: string): boolean => {
    for (const [path, entry] of walk(section)) {
      if (!Object.is(entry.snap(entry.read()), entry.snap(target(name, path, entry)))) return false;
    }
    return true;
  };
  const refresh = (): void => {
    const active = Object.keys(list).find(matches);
    for (const [name, el] of buttons) el.setAttribute('aria-pressed', String(name === active));
  };

  let applying = false;
  const apply = (name: string): void => {
    if (!Object.hasOwn(list, name)) throw new Error(`vippa: no preset named ${name}`);
    applying = true;
    try {
      for (const [path, entry] of walk(section)) {
        const value = target(name, path, entry);
        if (Object.is(entry.snap(entry.read()), entry.snap(value)) || !accepts(entry, value))
          continue;
        load(entry, copy(value), true);
      }
    } finally {
      applying = false;
    }
    refresh();
  };

  const signal = inner.signal;
  for (const [name, el] of buttons) el.addEventListener('click', () => apply(name), { signal });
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
