/** Keys of `T` whose values are assignable to `V`. */
export type KeysOf<T, V> = { [K in keyof T]-?: T[K] extends V ? K : never }[keyof T];

export interface PanelOptions {
  /** Title shown in the panel header. Default `'Controls'`. */
  title?: string;
  /** Element to append the panel to. Default `document.body`, placed fixed top-right. */
  container?: HTMLElement;
  /** Width in px; sets `--reglage-width` on the host. Default 260. */
  width?: number;
  /** Whether the panel starts open. Default true. */
  open?: boolean;
}

export interface Panel {
  readonly host: HTMLDivElement;
  readonly root: ShadowRoot;
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export interface Folder {
  readonly element: HTMLDetailsElement;
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export type Container = Panel | Folder;

export interface Control<V> {
  readonly element: HTMLElement;
  get(): V;
  set(value: V): void;
  onChange(cb: (value: V) => void): () => void;
  onFinishChange(cb: (value: V) => void): () => void;
  listen(flag?: boolean): Control<V>;
  refresh(): void;
  disable(flag?: boolean): void;
  dispose(): void;
}

export interface ButtonControl {
  readonly element: HTMLElement;
  disable(flag?: boolean): void;
  dispose(): void;
}

/** A child of a container, as seen by the container's `refresh()` and `dispose()`. */
export interface Child {
  refresh(): void;
  dispose(): void;
}

export interface ContainerInternals {
  readonly root: ShadowRoot;
  readonly signal: AbortSignal;
  mount(row: HTMLElement): void;
  readonly children: Set<Child>;
}

const registry = new WeakMap<Container, ContainerInternals>();

export function internals(container: Container): ContainerInternals {
  const value = registry.get(container);
  if (!value) throw new Error('reglage: not a panel or folder, or already disposed');
  return value;
}

export function setInternals(container: Container, value: ContainerInternals): void {
  registry.set(container, value);
}
