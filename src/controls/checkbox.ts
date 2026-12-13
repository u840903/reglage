import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';

const CSS = `/*rg:checkbox*/[data-control=checkbox]{flex-direction:row;align-items:center;justify-content:space-between}
[data-control=checkbox] .rg-widget{flex:none}
input[type=checkbox]{appearance:none;position:relative;width:34px;height:20px;border-radius:10px;background:var(--f);cursor:pointer;transition:background .15s}
input[type=checkbox]::before{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:var(--mu);transition:translate .15s,background .15s}
input[type=checkbox]:checked{background:var(--a)}
input[type=checkbox]:checked::before{translate:14px;background:#1c1c1e}`;

/** A checkbox bound to a boolean. */
export function checkbox<T extends object, K extends KeysOf<T, boolean>>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string } = {},
): Control<boolean> {
  return createControl<boolean>(
    parent,
    obj,
    key,
    'checkbox',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'checkbox', CSS);
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.id = ctx.id;
      widget.append(box);
      box.addEventListener('change', () => ctx.commit(box.checked, true), { signal: ctx.signal });
      return {
        update(value) {
          box.checked = value;
        },
        disable(flag) {
          box.disabled = flag;
        },
        isEditing: () => false,
      };
    },
  );
}
