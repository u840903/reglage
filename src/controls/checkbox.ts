import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';

const CSS = `/*rg:checkbox*/input[type=checkbox]{appearance:none;position:relative;width:28px;height:16px;border-radius:8px;background:light-dark(#0000001f,#ffffff26);cursor:pointer;transition:background .15s}
input[type=checkbox]::before{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0004;transition:translate .15s}
input[type=checkbox]:checked{background:var(--a)}
input[type=checkbox]:checked::before{translate:12px}`;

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
