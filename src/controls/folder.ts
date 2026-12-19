import { createSection, emit } from '../core/panel.js';
import { adopt } from '../core/styles.js';
import type { Child, Container, FinishListener, Folder } from '../core/types.js';
import { internals, setInternals } from '../core/types.js';

const CSS = `/*rg:folder*/.rg-folder>summary{font-weight:600}
.rg-row+.rg-folder{margin-top:6px}
.rg-folder .rg-folder>summary{color:var(--mu);font-weight:500}
.rg-folder>.rg-children{margin:0 0 6px 6px;padding:7px 0;border-radius:8px 0 0 8px;background:var(--in)}`;

/**
 * Creates a collapsible group inside `parent`. `icon` is an element shown before the title,
 * such as `icon(Waves)` from `vippa/icon`. With `header: false` the group has no title bar and
 * is always open: its controls sit in the same inset as an open group's.
 */
export function folder(
  parent: Container,
  title: string,
  options: { open?: boolean; icon?: Element; header?: boolean } = {},
): Folder {
  const parentInternals = internals(parent);
  const { root } = parentInternals;
  adopt(root, 'folder', CSS);
  const controller = new AbortController();
  const children = new Set<Child>();
  const finish = new Set<FinishListener>();
  const { details, body } = createSection('rg-folder', title, options);

  let disposed = false;
  const handle: Folder = {
    element: details,
    open(flag = true) {
      details.open = flag;
    },
    refresh() {
      for (const c of [...children]) c.refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const c of [...children]) c.dispose();
      controller.abort();
      details.remove();
      parentInternals.children.delete(handle);
    },
  };
  setInternals(handle, {
    root,
    signal: controller.signal,
    body,
    children,
    name: title,
    finish,
    finished(value, path) {
      emit(finish, value, path);
      parentInternals.finished(value, `${title}/${path}`);
    },
  });
  parentInternals.children.add(handle);
  parentInternals.body.append(details);
  return handle;
}
