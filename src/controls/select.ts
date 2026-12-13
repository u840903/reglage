import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control } from '../core/types.js';

const CSS = `/*rg:select*/select{appearance:none;cursor:pointer;padding-right:30px}
[data-control=select] .rg-widget{position:relative}
[data-control=select] .rg-widget::after{content:"";position:absolute;right:14px;top:11px;width:5px;height:5px;border:solid var(--fg);border-width:0 1.5px 1.5px 0;rotate:45deg;pointer-events:none}`;

/** A drop-down whose options come from an array (label `String(v)`) or a label-to-value record. */
export function select<T extends object, K extends keyof T>(
  parent: Container,
  obj: T,
  key: K,
  options: { options: readonly T[K][] | Record<string, T[K]>; label?: string },
): Control<T[K]> {
  const source = options.options;
  const entries: [string, T[K]][] = Array.isArray(source)
    ? (source as readonly T[K][]).map((v): [string, T[K]] => [String(v), v])
    : Object.entries(source as Record<string, T[K]>);
  return createControl<T[K]>(
    parent,
    obj,
    key,
    'select',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'select', CSS);
      const el = document.createElement('select');
      el.id = ctx.id;
      for (const [label] of entries) {
        const option = document.createElement('option');
        option.textContent = label;
        el.append(option);
      }
      widget.append(el);
      el.addEventListener(
        'change',
        () => {
          const entry = entries[el.selectedIndex];
          if (entry) ctx.commit(entry[1], true);
        },
        { signal: ctx.signal },
      );
      return {
        update(value) {
          el.selectedIndex = entries.findIndex(([, v]) => Object.is(v, value));
        },
        disable(flag) {
          el.disabled = flag;
        },
        isEditing: () => false,
        accepts: (value) => entries.some(([, v]) => Object.is(v, value)),
      };
    },
  );
}
