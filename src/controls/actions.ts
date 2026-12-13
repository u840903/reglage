import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, ContainerInternals, Folder, Panel } from '../core/types.js';
import { internals, sectionOf } from '../core/types.js';
import { changed, changes, onFinishChange, reset, walk } from './state.js';

const CSS = `/*rg:actions*/.rg-actions{position:sticky;bottom:0;display:flex;gap:6px;padding:8px 12px;border-top:1px solid var(--l);background:var(--bg)}
.rg-actions button{flex:1;height:24px;padding:0 8px;border:0;border-radius:5px;background:var(--f);font-weight:500;cursor:pointer}
.rg-actions button:hover:not(:disabled){filter:brightness(1.25)}
.rg-actions button:disabled{opacity:.4;cursor:default}
.rg-actions .rg-primary:not(:disabled){background:var(--a);color:var(--bg)}
.rg-undo{flex:none;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:4px;background:0 0;color:var(--mu);cursor:pointer;transition:color .15s,background .15s}
.rg-undo svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.rg-undo:hover:not(:disabled){color:var(--fg);background:var(--f)}
.rg-undo:disabled{opacity:.35;cursor:default}
.rg-undo.rg-done{color:var(--a)}`;

const ICON = (paths: string): string =>
  `<svg viewBox="0 0 14 14" aria-hidden="true">${paths}</svg>`;
const COPY = ICON(
  '<rect x="5" y="5" width="7" height="7" rx="1.5"/><path d="M2.5 9.5V4A1.5 1.5 0 0 1 4 2.5h5.5"/>',
);
const RESET = ICON('<path d="M2.6 7.6a4.5 4.5 0 1 0 1.3-3.8"/><path d="M3.2 1.8v2.4h2.4"/>');
const DONE = ICON('<path d="m3 7.4 2.6 2.6L11 4.5"/>');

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

  /** Copies `data` as JSON, calls `show(true)` for a moment, then `show(false)` and refreshes. */
  const toClipboard = async (data: unknown, show: (done: boolean) => void): Promise<void> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      show(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        show(false);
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
        const button = (icon: string, title: string, run: () => void): HTMLButtonElement => {
          const el = make('', summary, 'rg-undo');
          el.innerHTML = icon;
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
        const copyOne: HTMLButtonElement = button(COPY, 'Copy changes in', () =>
          toClipboard(changes(folder), (done) => {
            copyOne.innerHTML = done ? DONE : COPY;
            copyOne.classList.toggle('rg-done', done);
          }),
        );
        const undo = button(RESET, 'Reset', () => {
          reset(folder);
          refresh();
        });
        pair = [copyOne, undo];
        undos.set(folder, pair);
      }
      if (pair) {
        const off = !values.some(changed);
        if (!pair[0].classList.contains('rg-done')) pair[0].disabled = off;
        pair[1].disabled = off;
      }
    }
  };

  copy.addEventListener(
    'click',
    () =>
      toClipboard(changes(panel), (done) => {
        if (done) copy.textContent = 'Copied';
      }),
    { signal },
  );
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
