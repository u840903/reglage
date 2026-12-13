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
    // The host scrolls, not the panel, so the scrollbar sits in the host's right padding,
    // outside the panel. The top and left padding leave room for the panel's shadow; the
    // scroll area ends 16px above the bottom edge, so nothing shows below a sticky footer.
    // The panel sits 16px from the top and right edges.
    host.style.cssText =
      'position:fixed;top:8px;right:6px;z-index:2147483000;box-sizing:border-box;max-height:calc(100vh - 24px);padding:8px 10px 0 16px;overflow:auto;scrollbar-width:thin';
  }
  if (options.width !== undefined) host.style.setProperty('--vippa-width', `${options.width}px`);
  const lw = options.labelWidth;
  if (lw !== undefined) {
    host.style.setProperty('--vippa-label-width', typeof lw === 'number' ? `${lw}px` : lw);
  }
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
  const finish = new Set<FinishListener>();
  setInternals(handle, {
    root,
    signal,
    body,
    children,
    name: '',
    finish,
    finished: (value, path) => emit(finish, value, path),
  });
  (options.container ?? document.body).append(host);
  return handle;
}
