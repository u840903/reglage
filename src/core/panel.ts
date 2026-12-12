import { installKeyIsolation } from './isolation.js';
import { adopt, BASE_CSS } from './styles.js';
import type { Child, Panel, PanelOptions } from './types.js';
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
  summary.className = 'rg-title';
  summary.textContent = title;
  const body = document.createElement('div');
  body.className = 'rg-children';
  details.append(summary, body);
  return { details, body };
}

/** Creates a panel in its own shadow root. */
export function panel(options: PanelOptions = {}): Panel {
  const host = document.createElement('div');
  host.setAttribute('data-reglage', '');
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
  if (options.width !== undefined) host.style.setProperty('--reglage-width', `${options.width}px`);
  installKeyIsolation(root, signal);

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
  setInternals(handle, { root, signal, mount: (row) => body.append(row), children });
  (options.container ?? document.body).append(host);
  return handle;
}
