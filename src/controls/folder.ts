import { createSection, emit } from '../core/panel.js';
import { adopt } from '../core/styles.js';
import type { Child, Container, FinishListener, Folder } from '../core/types.js';
import { internals, setInternals } from '../core/types.js';

const CSS = `/*rg:folder*/.rg-folder{margin:0 0 0 6px;border-left:1px solid var(--vippa-border,#3a3a3a)}
.rg-folder>summary{font-weight:500}`;

/** Creates a collapsible group inside `parent`. */
export function folder(parent: Container, title: string, options: { open?: boolean } = {}): Folder {
  const parentInternals = internals(parent);
  const { root } = parentInternals;
  adopt(root, 'folder', CSS);
  const controller = new AbortController();
  const children = new Set<Child>();
  const finish = new Set<FinishListener>();
  const { details, body } = createSection('rg-folder', title, options.open ?? true);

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
    mount: (row) => body.append(row),
    children,
    name: title,
    finish,
    finished(value, path) {
      emit(finish, value, path);
      parentInternals.finished(value, `${title}/${path}`);
    },
  });
  parentInternals.children.add(handle);
  parentInternals.mount(details);
  return handle;
}
