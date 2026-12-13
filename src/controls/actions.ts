import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, Container, Panel } from '../core/types.js';
import { internals, sectionOf } from '../core/types.js';
import { changed, changes, onFinishChange, reset, walk } from './state.js';

const CSS = `/*rg:actions*/.rg-undo{flex:none;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:4px;background:0 0;color:var(--mu);cursor:pointer;transition:color .15s,background .15s}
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
  /** Updates the buttons, for values changed outside the panel. */
  refresh(): void;
  dispose(): void;
}

interface SectionButtons {
  copy: HTMLButtonElement;
  reset: HTMLButtonElement;
  /** Whether `copy` is showing its "copied" check. */
  done: boolean;
}

/** `owner` and every folder under it, with its path prefix (`A/B/`) relative to `owner`. */
function sections(owner: Container, prefix = '', out: [Container, string][] = []) {
  out.push([owner, prefix]);
  for (const child of internals(owner).children) {
    const sub = sectionOf(child);
    if (sub) sections(child as Container, `${prefix}${sub.name}/`, out);
  }
  return out;
}

/**
 * Adds copy and reset buttons to the header of the panel and of every section that holds
 * values. Copy puts that section's changed values on the clipboard as JSON (the panel's keyed by
 * full path, a section's by path within it); reset puts them back. Each is disabled while
 * nothing it covers differs from its starting value.
 */
export function actions(panel: Panel): Actions {
  const section = internals(panel);
  const { root, signal, body } = section;
  adopt(root, 'actions', CSS);
  const added = new Map<Container, SectionButtons>();
  let disposed = false;
  // Set while a reset commits its values, so their finish events don't each refresh.
  let resetting = false;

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
    // One walk of the panel; each section looks for a changed path under its prefix.
    const changedPaths = [...walk(section)].filter(([, e]) => changed(e)).map(([path]) => path);
    for (const [owner, prefix] of sections(panel)) {
      let buttons = added.get(owner);
      if (!buttons) {
        const sec = internals(owner);
        if (walk(sec).size === 0) continue;
        const all = owner === panel;
        const summary = sec.body.parentElement!.querySelector(':scope>summary') as HTMLElement;
        const button = (icon: string, title: string, run: () => void): HTMLButtonElement => {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'rg-undo';
          el.innerHTML = icon;
          el.title = title;
          el.setAttribute('aria-label', title);
          summary.append(el);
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
          copy: button(COPY, all ? 'Copy all changes' : `Copy changes in ${sec.name}`, async () => {
            clearTimeout(timer);
            timer = await toClipboard(changes(owner), (done) => {
              b.done = done;
              b.copy.innerHTML = done ? DONE : COPY;
              b.copy.classList.toggle('rg-done', done);
            });
          }),
          reset: button(RESET, all ? 'Reset all' : `Reset ${sec.name}`, () => {
            resetting = true;
            try {
              reset(owner);
            } finally {
              resetting = false;
            }
            refresh();
          }),
          done: false,
        };
        buttons = b;
        added.set(owner, b);
      }
      const off = !changedPaths.some((p) => p.startsWith(prefix));
      if (!buttons.done) buttons.copy.disabled = off;
      buttons.reset.disabled = off;
    }
  };
  const refresh = (): void => {
    if (disposed || resetting) return;
    try {
      update();
    } catch (error) {
      // Duplicate paths make the walk throw; report it instead of breaking every edit.
      report(error);
    }
  };

  const off = onFinishChange(panel, refresh);
  // Sections and controls added later get their buttons too. Mutations inside section
  // headers are this function's own buttons, so they don't count.
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest('summary'))) refresh();
  });
  observer.observe(body, { childList: true, subtree: true });
  refresh();

  const child: Child = { refresh, dispose: () => handle.dispose() };
  const handle: Actions = {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      observer.disconnect();
      for (const b of added.values()) {
        b.copy.remove();
        b.reset.remove();
      }
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
