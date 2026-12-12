import { unwatch, type Watched, watch } from './listen.js';
import type { Container, Control } from './types.js';
import { internals } from './types.js';

export interface RenderContext<V> {
  readonly id: string;
  readonly root: ShadowRoot;
  readonly signal: AbortSignal;
  /** The bound value when the control was created. */
  readonly initial: V;
  /** Writes `obj[key]` and fires callbacks; `final` also fires `onFinishChange`. */
  commit(value: V, final: boolean): void;
}

export interface Renderer<V> {
  update(value: V): void;
  disable(flag: boolean): void;
  isEditing(): boolean;
  /** Value used to compare for change; defaults to the value itself. */
  snapshot?(value: V): unknown;
}

export type Render<V> = (widget: HTMLElement, ctx: RenderContext<V>) => Renderer<V>;

const counters = new WeakMap<ShadowRoot, number>();

/** Returns the next element ID for `root`: `rg-1`, `rg-2`, … */
export function nextId(root: ShadowRoot): string {
  const n = (counters.get(root) ?? 0) + 1;
  counters.set(root, n);
  return `rg-${n}`;
}

export function report(error: unknown): void {
  console.error('[reglage]', error);
}

function fire<V>(callbacks: Set<(value: V) => void>, value: V): void {
  for (const cb of [...callbacks]) {
    try {
      cb(value);
    } catch (error) {
      report(error);
    }
  }
}

/** Builds a control row, mounts it in `parent`, and returns its handle. */
export function createControl<V>(
  parent: Container,
  obj: object,
  key: PropertyKey,
  kind: string,
  label: string | null,
  render: Render<V>,
): Control<V> {
  const parentInternals = internals(parent);
  const { root } = parentInternals;
  const target = obj as Record<PropertyKey, unknown>;
  const read = (): V => target[key] as V;
  const write = (value: V): void => {
    try {
      target[key] = value;
    } catch (error) {
      report(error);
    }
  };

  const controller = new AbortController();
  const { signal } = controller;
  const id = nextId(root);
  const row = document.createElement('div');
  row.className = 'rg-row';
  row.dataset.control = kind;
  if (label !== null) {
    const labelEl = document.createElement('label');
    labelEl.htmlFor = id;
    labelEl.textContent = label;
    row.append(labelEl);
  }
  const widget = document.createElement('div');
  widget.className = 'rg-widget';
  row.append(widget);

  const changeCbs = new Set<(value: V) => void>();
  const finishCbs = new Set<(value: V) => void>();
  const initial = read();

  const renderer = render(widget, {
    id,
    root,
    signal,
    initial,
    commit(value, final) {
      write(value);
      shown = snap(value);
      fire(changeCbs, value);
      if (final) {
        const s = shown;
        if (!Object.is(s, lastFinal)) {
          lastFinal = s;
          fire(finishCbs, value);
        }
      }
    },
  });
  const snap = (value: V): unknown => (renderer.snapshot ? renderer.snapshot(value) : value);
  let shown = snap(initial);
  let lastFinal = shown;
  let pending = initial;
  renderer.update(initial);
  parentInternals.mount(row);

  const show = (value: V): void => {
    shown = snap(value);
    lastFinal = shown;
    renderer.update(value);
  };

  const watched: Watched = {
    row,
    isEditing: () => renderer.isEditing(),
    poll() {
      pending = read();
      return !Object.is(snap(pending), shown);
    },
    apply: () => show(pending),
    detached: 0,
  };

  let disposed = false;

  const handle: Control<V> = {
    element: row,
    get: read,
    set(value) {
      write(value);
      show(value);
    },
    onChange(cb) {
      changeCbs.add(cb);
      return () => changeCbs.delete(cb);
    },
    onFinishChange(cb) {
      finishCbs.add(cb);
      return () => finishCbs.delete(cb);
    },
    listen(flag = true) {
      if (flag && !disposed) watch(watched);
      else unwatch(watched);
      return handle;
    },
    refresh() {
      if (disposed) return;
      const value = read();
      if (!Object.is(snap(value), shown)) show(value);
    },
    disable(flag = true) {
      row.classList.toggle('rg-disabled', flag);
      renderer.disable(flag);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unwatch(watched);
      controller.abort();
      row.remove();
      parentInternals.children.delete(handle);
    },
  };
  parentInternals.children.add(handle);
  return handle;
}
