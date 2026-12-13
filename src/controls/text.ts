import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';

const CSS = `/*rg:text*/textarea{resize:vertical;min-height:4em;height:auto;padding:4px 7px;line-height:1.4}
[data-control=text]:has(textarea){align-items:flex-start}
[data-control=text]:has(textarea)>label{padding-top:4px}`;

/** A text field, or a textarea when `multiline` is set. */
export function text<T extends object, K extends KeysOf<T, string>>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string; multiline?: boolean } = {},
): Control<string> {
  return createControl<string>(
    parent,
    obj,
    key,
    'text',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'text', CSS);
      const { signal } = ctx;
      let field: HTMLInputElement | HTMLTextAreaElement;
      if (options.multiline) {
        field = document.createElement('textarea');
      } else {
        const input = document.createElement('input');
        input.type = 'text';
        field = input;
        input.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Enter') input.blur();
          },
          { signal },
        );
      }
      field.id = ctx.id;
      field.spellcheck = false;
      widget.append(field);
      field.addEventListener('input', () => ctx.commit(field.value, false), { signal });
      field.addEventListener('change', () => ctx.commit(field.value, true), { signal });
      return {
        update(value) {
          if (field.value !== value) field.value = value;
        },
        disable(flag) {
          field.disabled = flag;
        },
        isEditing: () => ctx.root.activeElement === field,
      };
    },
  );
}
