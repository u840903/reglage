import { createControl, report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { ButtonControl, Container, KeysOf } from '../core/types.js';
import { names } from '../core/types.js';

export const BUTTON_CSS: string = `/*rg:button*/.rg-btn{flex:1;height:22px;padding:0 8px;background:var(--f);border:0;border-radius:5px;cursor:pointer;transition:filter .15s}
.rg-btn:hover:not(:disabled){filter:brightness(1.25)}
.rg-btn:disabled{opacity:.4;cursor:default}
.rg-row>*>.rg-btn{display:flex;align-items:center;justify-content:space-between;height:24px;margin:0 -8px;background:0 0;text-align:left}
.rg-row>*>.rg-btn:hover:not(:disabled){filter:none;background:var(--f)}
.rg-row>*>.rg-btn::after{content:"";width:4px;height:4px;margin-right:3px;border:solid var(--mu);border-width:1.5px 1.5px 0 0;rotate:45deg}`;

/** A button that calls `obj[key]` with `obj` as `this`. */
export function button<T extends object, K extends KeysOf<T, () => unknown>>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string } = {},
): ButtonControl {
  let setDisabled: (flag: boolean) => void = () => {};
  const control = createControl<unknown>(parent, obj, key, 'button', null, (widget, ctx) => {
    adopt(ctx.root, 'button', BUTTON_CSS);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rg-btn';
    el.id = ctx.id;
    el.textContent = options.label ?? String(key);
    names.set(widget.parentElement as Element, `${el.textContent} ${String(key)}`);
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
