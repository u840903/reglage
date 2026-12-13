import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, ContainerInternals, Folder, Panel } from '../core/types.js';
import { internals, sectionOf } from '../core/types.js';
import { BUTTON_CSS } from './button.js';
import { changed, changes, onFinishChange, reset, walk } from './state.js';

const CSS = `/*rg:actions*/.rg-actions{position:sticky;bottom:0;display:flex;gap:6px;margin-top:-1px;padding:8px 12px;border-top:1px solid var(--l);background:var(--bg)}
.rg-actions .rg-btn{height:24px}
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

interface SectionButtons {
  copy: HTMLButtonElement;
  reset: HTMLButtonElement;
  /** Whether `copy` is showing its "copied" check. */
  done: boolean;
}

/** Every folder under `section`, with its path prefix (`A/B/`) relative to `section`. */
function folders(section: ContainerInternals, prefix = '', out: [Folder, string][] = []) {
  for (const child of section.children) {
    const sub = sectionOf(child);
    if (sub) {
      const path = `${prefix}${sub.name}/`;
      out.push([child as Folder, path]);
      folders(sub, path, out);
    }
  }
  return out;
}

/**
 * Adds a bar to the bottom of `panel` with "Copy changes" (the changed values as JSON, on the
 * clipboard) and "Reset all", and copy and reset buttons in the header of every section that
 * holds values. Each is disabled while nothing it covers differs from its starting value.
 */
export function actions(panel: Panel): Actions {
  const section = internals(panel);
  const { root, signal } = section;
  adopt(root, 'button', BUTTON_CSS);
  adopt(root, 'actions', CSS);
  const bar = document.createElement('div');
  bar.className = 'rg-actions';
  const make = (text: string, parent: Element, className: string): HTMLButtonElement => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.className = className;
    parent.append(el);
    return el;
  };
  const copy = make('Copy changes', bar, 'rg-btn');
  const resetAll = make('Reset all', bar, 'rg-btn');
  const sections = new Map<Folder, SectionButtons>();
  let copied = 0;
  let disposed = false;

  /** Copies `data` as JSON, then calls `show(true)` and, 1.2 s later, `show(false)`. */
  const toClipboard = async (data: unknown, show: (done: boolean) => void): Promise<number> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      show(true);
      return window.setTimeout(() => {
        show(false);
        refresh();
      }, 1200);
    } catch (error) {
      report(error);
      return 0;
    }
  };

  const update = (): void => {
    // One walk of the panel; each section counts the changed paths under its prefix.
    const changedPaths = [...walk(section)].filter(([, e]) => changed(e)).map(([path]) => path);
    const n = changedPaths.length;
    copy.disabled = resetAll.disabled = n === 0;
    if (!copied) copy.textContent = n ? `Copy ${n} change${n === 1 ? '' : 's'}` : 'Copy changes';
    for (const [folder, prefix] of folders(section)) {
      let buttons = sections.get(folder);
      if (!buttons) {
        if (walk(internals(folder)).size === 0) continue;
        const summary = folder.element.querySelector(':scope>summary') as HTMLElement;
        const button = (icon: string, title: string, run: () => void): HTMLButtonElement => {
          const el = make('', summary, 'rg-undo');
          el.innerHTML = icon;
          el.title = `${title} ${folder.element.querySelector(':scope>summary>span')?.textContent}`;
          el.setAttribute('aria-label', el.title);
          // The buttons sit in the section header; don't toggle the section.
          el.addEventListener(
            'click',
            (e) => {
              e.preventDefault();
              run();
            },
            { signal },
          );
          return el;
        };
        let timer = 0;
        const b: SectionButtons = {
          copy: button(COPY, 'Copy changes in', async () => {
            clearTimeout(timer);
            timer = await toClipboard(changes(folder), (done) => {
              b.done = done;
              b.copy.innerHTML = done ? DONE : COPY;
              b.copy.classList.toggle('rg-done', done);
            });
          }),
          reset: button(RESET, 'Reset', () => {
            reset(folder);
            refresh();
          }),
          done: false,
        };
        buttons = b;
        sections.set(folder, b);
      }
      const off = !changedPaths.some((p) => p.startsWith(prefix));
      if (!buttons.done) buttons.copy.disabled = off;
      buttons.reset.disabled = off;
    }
  };
  const refresh = (): void => {
    if (disposed) return;
    try {
      update();
    } catch (error) {
      // Duplicate paths make the walk throw; report it instead of breaking every edit.
      report(error);
    }
  };

  copy.addEventListener(
    'click',
    async () => {
      clearTimeout(copied);
      copied = await toClipboard(changes(panel), (done) => {
        if (done) copy.textContent = 'Copied';
        else copied = 0;
      });
    },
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
  // Sections and controls added later get their buttons and counts too. Mutations inside
  // section headers are this function's own buttons, so they don't count.
  const body = root.querySelector('.rg-panel>.rg-children') as HTMLElement;
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest('summary'))) refresh();
  });
  observer.observe(body, { childList: true, subtree: true });
  body.parentElement?.append(bar);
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
      clearTimeout(copied);
      bar.remove();
      for (const b of sections.values()) {
        b.copy.remove();
        b.reset.remove();
      }
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
