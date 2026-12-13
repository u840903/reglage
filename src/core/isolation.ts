const FOCUSABLE = 'input,textarea,select,button,summary,[tabindex]';
const TEXT_TYPES = ['text', 'search', 'url', 'email', 'password', 'number', 'tel'];

/** True for fields where typing a letter enters text. */
export function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && TEXT_TYPES.includes(el.type);
}

function stopKeys(event: Event): void {
  const target = event.composedPath()[0];
  if (!(target instanceof Element) || !target.matches(FOCUSABLE)) return;
  if (event instanceof KeyboardEvent) {
    if (event.key === 'Tab' || event.key === 'Escape') return;
    if ((event.ctrlKey || event.metaKey) && !isTextEntry(target)) return;
  }
  event.stopPropagation();
}

/** Stops key events from panel controls before they leave the shadow root. */
export function installKeyIsolation(root: ShadowRoot, signal: AbortSignal): void {
  for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput']) {
    root.addEventListener(type, stopKeys, { signal });
  }
}

/** True when the event came from inside a vippa panel (any copy of the library). */
export function isFromPanel(event: Event): boolean {
  for (const node of event.composedPath()) {
    if (node instanceof Element && node.hasAttribute('data-vippa')) return true;
  }
  return false;
}
