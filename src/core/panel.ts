import { report } from './control.js';
import { installKeyIsolation } from './isolation.js';
import { adopt, BASE_CSS } from './styles.js';
import type { Child, FinishListener, Panel, PanelOptions } from './types.js';
import { setInternals } from './types.js';

/** Builds the `<details>` body shared by panels and folders. */
export function createSection(
  className: string,
  title: string,
  open: boolean,
): { details: HTMLDetailsElement; body: HTMLDivElement } {
  const details = document.createElement('details');
  details.className = className;
  details.open = open;
  const summary = document.createElement('summary');
  const name = document.createElement('span');
  name.textContent = title;
  summary.append(name);
  const body = document.createElement('div');
  body.className = 'rg-children';
  details.append(summary, body);
  return { details, body };
}

/** Runs container-level `onFinishChange` listeners; a throwing listener is reported. */
export function emit(listeners: Set<FinishListener>, value: unknown, path: string): void {
  for (const cb of [...listeners]) {
    try {
      cb(value, path);
    } catch (error) {
      report(error);
    }
  }
}

/** Text a row is found by: its label and the titles of the folders around it. */
function haystack(row: Element, body: Element): string {
  let text = row.firstElementChild?.textContent ?? '';
  for (let el = row.parentElement; el && el !== body; el = el.parentElement) {
    if (el.tagName === 'DETAILS') text += ` ${el.firstElementChild?.textContent}`;
  }
  return text.toLowerCase();
}

/** Adds the search field between the panel title and its rows. */
function installSearch(
  details: HTMLDetailsElement,
  body: HTMLElement,
  mode: boolean | undefined,
  signal: AbortSignal,
): void {
  const bar = document.createElement('div');
  bar.className = 'rg-search';
  const field = document.createElement('input');
  field.type = 'search';
  field.setAttribute('aria-label', 'Search controls');
  bar.append(field);
  const empty = document.createElement('div');
  empty.className = 'rg-empty';
  empty.textContent = 'No matching controls';
  empty.hidden = true;
  details.firstElementChild?.after(bar);
  body.after(empty);
  const opened = new Map<HTMLDetailsElement, boolean>();

  /** `typed`: the search text changed, so folders with matches are opened (or restored). */
  const filter = (typed = false): void => {
    const rows = body.querySelectorAll<HTMLElement>('.rg-row');
    bar.hidden = mode === false || (mode === undefined && rows.length < 8);
    // A hidden field can't be cleared, so it must not keep filtering.
    if (bar.hidden && field.value) {
      field.value = '';
      typed = true;
    }
    field.placeholder = `Search ${rows.length} controls`;
    const terms = field.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      const text = haystack(row, body);
      row.hidden = !terms.every((t) => text.includes(t));
      if (!row.hidden) shown++;
    }
    for (const folder of body.querySelectorAll<HTMLDetailsElement>('.rg-folder')) {
      folder.hidden = terms.length > 0 && !folder.querySelector('.rg-row:not([hidden])');
      if (!typed) continue;
      if (terms.length > 0) {
        if (!opened.has(folder)) opened.set(folder, folder.open);
        folder.open = true;
      } else if (opened.has(folder)) {
        folder.open = opened.get(folder) as boolean;
      }
    }
    if (typed && terms.length === 0) opened.clear();
    empty.hidden = shown > 0 || terms.length === 0;
  };

  field.addEventListener('input', () => filter(true), { signal });
  field.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && field.value) {
        field.value = '';
        filter(true);
      }
    },
    { signal },
  );
  filter();
  const observer = new MutationObserver(() => filter());
  observer.observe(body, { childList: true, subtree: true });
  signal.addEventListener('abort', () => observer.disconnect());
}

/** Creates a panel in its own shadow root. */
export function panel(options: PanelOptions = {}): Panel {
  const host = document.createElement('div');
  host.setAttribute('data-vippa', '');
  const root = host.attachShadow({ mode: 'open' });
  adopt(root, 'base', BASE_CSS);
  const controller = new AbortController();
  const { signal } = controller;
  const children = new Set<Child>();
  const { details, body } = createSection(
    'rg-panel',
    options.title ?? 'Controls',
    options.open ?? true,
  );
  root.append(details);

  if (!options.container) {
    host.style.setProperty('position', 'fixed');
    host.style.setProperty('top', '8px');
    host.style.setProperty('right', '16px');
    host.style.setProperty('z-index', '2147483000');
    details.classList.add('rg-fixed');
  }
  if (options.width !== undefined) host.style.setProperty('--vippa-width', `${options.width}px`);
  const lw = options.labelWidth;
  if (lw !== undefined) {
    host.style.setProperty('--vippa-label-width', typeof lw === 'number' ? `${lw}px` : lw);
  }
  installKeyIsolation(root, signal);
  installSearch(details, body, options.search, signal);

  let disposed = false;
  const handle: Panel = {
    host,
    root,
    open(flag = true) {
      details.open = flag;
    },
    refresh() {
      for (const child of [...children]) child.refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const child of [...children]) child.dispose();
      controller.abort();
      host.remove();
    },
  };
  const finish = new Set<FinishListener>();
  setInternals(handle, {
    root,
    signal,
    mount: (row) => body.append(row),
    children,
    name: '',
    finish,
    finished: (value, path) => emit(finish, value, path),
  });
  (options.container ?? document.body).append(host);
  return handle;
}
