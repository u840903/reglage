import { createControl, report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { ButtonControl, Container, KeysOf } from '../core/types.js';

const CSS = `/*rg:button*/.rg-btn{flex:1;height:26px;padding:0 10px;background:var(--f);border:1px solid var(--l);border-radius:6px;cursor:pointer;font-weight:500;transition:background .15s,scale .1s}
.rg-btn:hover{background:var(--h)}
.rg-btn:active{scale:.98}
.rg-btn:disabled{opacity:.5;cursor:default}`;

/** A button that calls `obj[key]` with `obj` as `this`. */
export function button<T extends object, K extends KeysOf<T, () => unknown>>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string } = {},
): ButtonControl {
  let setDisabled: (flag: boolean) => void = () => {};
  const control = createControl<unknown>(parent, obj, key, 'button', null, (widget, ctx) => {
    adopt(ctx.root, 'button', CSS);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rg-btn';
    el.id = ctx.id;
    el.textContent = options.label ?? String(key);
    widget.append(el);
    let userDisabled = false;
    let busy = false;
    const sync = (): void => {
      el.disabled = userDisabled || busy;
    };
    setDisabled = (flag) => {
      userDisabled = flag;
      sync();
    };
    el.addEventListener(
      'click',
      () => {
        if (busy) return;
        let result: unknown;
        try {
          const fn = (obj as Record<PropertyKey, unknown>)[key] as () => unknown;
          result = fn.call(obj);
        } catch (error) {
          report(error);
          return;
        }
        if (result !== null && typeof result === 'object' && 'then' in result) {
          const then = (result as PromiseLike<unknown>).then;
          if (typeof then !== 'function') return;
          busy = true;
          sync();
          const settle = (): void => {
            busy = false;
            sync();
          };
          then.call(result, settle, (error: unknown) => {
            report(error);
            settle();
          });
        }
      },
      { signal: ctx.signal },
    );
    return { update() {}, disable: (flag) => setDisabled(flag), isEditing: () => false };
  });
  return {
    element: control.element,
    disable(flag = true) {
      control.element.classList.toggle('rg-disabled', flag);
      setDisabled(flag);
    },
    dispose: () => control.dispose(),
  };
}
