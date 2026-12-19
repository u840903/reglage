import { report } from './control.js';
import { installKeyIsolation } from './isolation.js';
import { adopt, BASE_CSS } from './styles.js';
import type { Child, FinishListener, Panel, PanelOptions } from './types.js';
import { hiddenRoots, setInternals } from './types.js';

/**
 * Builds the `<details>` body shared by panels and folders, open by default. Without `header`
 * (false) it is always open and its summary is hidden: a `<details>` with none would show the
 * browser's own.
 */
export function createSection(
  className: string,
  title: string,
  { open = true, icon, header }: { open?: boolean; icon?: Element; header?: boolean },
): { details: HTMLDetailsElement; body: HTMLDivElement } {
  const details = document.createElement('details');
  details.className = className;
  const summary = document.createElement('summary');
  summary.hidden = header === false;
  details.open = open || summary.hidden;
  const name = document.createElement('span');
  name.textContent = title;
  if (icon) summary.append(icon);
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
  const { details, body } = createSection('rg-panel', options.title ?? 'Controls', options);
  root.append(details);
  if (options.hidden) {
    host.hidden = true;
    hiddenRoots.add(root);
  }

  if (!options.container) {
    // The host scrolls, not the panel, so the scrollbar sits in the host's right padding,
    // outside the panel. The scroll area starts and ends 16px from the window edges. A mask
    // rounds its corners like the panel's (two crossed rectangles plus a circle in each
    // corner, all in the content box) and keeps the scrollbar strip, so rows scrolling past
    // the pinned header or the bottom edge never show in the corners. `--r` is set on :host.
    const d = 'calc(2*var(--r))';
    const fill = 'linear-gradient(#000 0 0)';
    host.style.cssText = `position:fixed;top:16px;right:6px;z-index:2147483000;box-sizing:border-box;max-height:calc(100vh - 32px);padding-right:10px;overflow:auto;scrollbar-width:thin;mask:${fill} 50%/calc(100% - ${d}) 100% no-repeat content-box,${fill} 50%/100% calc(100% - ${d}) no-repeat content-box,${['0 0', '100% 0', '0 100%', '100% 100%'].map((at) => `radial-gradient(closest-side,#000 97%,#0000) ${at}/${d} ${d} no-repeat content-box,`).join('')}${fill} 100% 0/10px 100% no-repeat border-box`;
    details.classList.add('rg-fixed');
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
