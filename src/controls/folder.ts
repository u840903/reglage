import { createSection, emit } from '../core/panel.js';
import { adopt } from '../core/styles.js';
import type { Child, Container, FinishListener, Folder } from '../core/types.js';
import { internals, setInternals } from '../core/types.js';

const CSS = `/*rg:folder*/.rg-folder{margin:2px 4px;border-radius:8px}
.rg-folder>summary{height:28px;color:var(--fg);border-radius:6px}
.rg-folder>summary:hover{background:var(--h)}
.rg-folder>.rg-children{padding:0 0 2px 10px}
.rg-children>.rg-folder+.rg-row,.rg-children>.rg-row+.rg-folder{margin-top:4px}`;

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
