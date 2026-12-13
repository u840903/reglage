import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, ContainerInternals, Folder, Panel } from '../core/types.js';
import { internals, sectionOf } from '../core/types.js';
import { changed, changes, onFinishChange, reset, walk } from './state.js';

const CSS = `/*rg:actions*/.rg-actions{position:sticky;bottom:0;display:flex;gap:6px;padding:8px 12px;border-top:1px solid var(--l);background:var(--bg)}
.rg-actions button{flex:1;height:24px;padding:0 8px;border:0;border-radius:5px;background:var(--f);font-weight:500;cursor:pointer}
.rg-actions button:hover:not(:disabled){filter:brightness(1.25)}
.rg-actions button:disabled{opacity:.4;cursor:default}
.rg-actions .rg-primary:not(:disabled){background:var(--a);color:#1c1c1e}
.rg-undo{margin-right:4px;padding:0;width:18px;height:18px;border:0;border-radius:4px;background:0 0;color:var(--mu);font-size:13px;line-height:1;cursor:pointer}
.rg-undo:hover:not(:disabled){color:var(--fg);background:var(--f)}
.rg-undo:disabled{opacity:.3;cursor:default}
.rg-undo:first-of-type{margin-left:auto}
.rg-undo:last-of-type{margin-right:10px}`;

export interface Actions {
  readonly element: HTMLElement;
  /** Updates the change counts, for values changed outside the panel. */
  refresh(): void;
  dispose(): void;
}

/** Every folder under `section`, with its internals. */
function folders(section: ContainerInternals, out: [Folder, ContainerInternals][] = []) {
  for (const child of section.children) {
    const sub = sectionOf(child);
    if (sub) {
      out.push([child as Folder, sub]);
      folders(sub, out);
    }
  }
  return out;
}

/**
 * Adds a bar to the bottom of `panel` with "Copy changes" (the changed values as JSON, on the
 * clipboard) and "Reset all", and a small reset button in the header of every section that
 * holds values. Each is disabled while nothing it covers differs from its starting value.
 */
export function actions(panel: Panel): Actions {
  const section = internals(panel);
  const { root, signal } = section;
  adopt(root, 'actions', CSS);
  const bar = document.createElement('div');
  bar.className = 'rg-actions';
  const make = (text: string, parent: Element, className = ''): HTMLButtonElement => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.className = className;
    parent.append(el);
    return el;
  };
  const copy = make('Copy changes', bar, 'rg-primary');
  const resetAll = make('Reset all', bar);
  const undos = new Map<Folder, [HTMLButtonElement, HTMLButtonElement]>();
  let timer = 0;

  /** Copies `data` as JSON; shows `done` on `el` for a moment, then refreshes. */
  const toClipboard = async (el: HTMLButtonElement, data: unknown, done: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      const before = el.textContent;
      el.textContent = done;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        if (el !== copy) el.textContent = before;
        refresh();
      }, 1200);
    } catch (error) {
      report(error);
    }
  };
  let disposed = false;

  const refresh = (): void => {
    if (disposed) return;
    const n = Object.keys(changes(panel)).length;
    copy.disabled = resetAll.disabled = n === 0;
    if (!timer) copy.textContent = n ? `Copy ${n} change${n === 1 ? '' : 's'}` : 'Copy changes';
    for (const [folder, sub] of folders(section)) {
      const values = [...walk(sub).values()];
      let pair = undos.get(folder);
      if (!pair && values.length > 0) {
        const summary = folder.element.firstElementChild as HTMLElement;
        const button = (text: string, title: string, run: () => void): HTMLButtonElement => {
          const el = make(text, summary, 'rg-undo');
          el.title = `${title} ${sub.name}`;
          el.setAttribute('aria-label', el.title);
          el.addEventListener(
            'click',
            (e) => {
              // The buttons sit in the section header; don't toggle the section.
              e.preventDefault();
              run();
            },
            { signal },
          );
          return el;
        };
        const copyOne: HTMLButtonElement = button('⧉', 'Copy changes in', () =>
          toClipboard(copyOne, changes(folder), '✓'),
        );
        const undo = button('↺', 'Reset', () => {
          reset(folder);
          refresh();
        });
        pair = [copyOne, undo];
        undos.set(folder, pair);
      }
      if (pair) {
        const off = !values.some(changed);
        if (!timer || pair[0].textContent !== '✓') pair[0].disabled = off;
        pair[1].disabled = off;
      }
    }
  };

  copy.addEventListener('click', () => toClipboard(copy, changes(panel), 'Copied'), { signal });
  resetAll.addEventListener(
    'click',
    () => {
      reset(panel);
      refresh();
    },
    { signal },
  );
  const off = onFinishChange(panel, refresh);
  // Sections and controls added later get their buttons and counts too.
  const observer = new MutationObserver(() => queueMicrotask(refresh));
  const body = root.querySelector('.rg-panel>.rg-children');
  if (body) observer.observe(body, { childList: true, subtree: true });
  body?.parentElement?.append(bar);
  refresh();

  const child: Child = { refresh, dispose: () => handle.dispose() };
  const handle: Actions = {
    element: bar,
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      observer.disconnect();
      clearTimeout(timer);
      bar.remove();
      for (const pair of undos.values()) for (const el of pair) el.remove();
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
