/** The internal record `createControl` keeps for a listened control. */
export interface Watched {
  readonly row: HTMLElement;
  isEditing(): boolean;
  /** Reads the bound value; true when it differs from what is shown. */
  poll(): boolean;
  /** Shows the value read by the last `poll()`. */
  apply(): void;
  detached: number;
}

const watched = new Set<Watched>();
let frameId = 0;

function visible(row: HTMLElement): boolean {
  return typeof row.checkVisibility === 'function' ? row.checkVisibility() : true;
}

function frame(): void {
  frameId = 0;
  const due: Watched[] = [];
  for (const w of watched) {
    if (!w.row.isConnected) {
      w.detached += 1;
      if (w.detached >= 60) watched.delete(w);
      continue;
    }
    w.detached = 0;
    if (visible(w.row) && !w.isEditing() && w.poll()) due.push(w);
  }
  for (const w of due) w.apply();
  if (watched.size > 0) frameId = requestAnimationFrame(frame);
}

export function watch(control: Watched): void {
  control.detached = 0;
  watched.add(control);
  if (frameId === 0) frameId = requestAnimationFrame(frame);
}

export function unwatch(control: Watched): void {
  watched.delete(control);
  if (watched.size === 0 && frameId !== 0) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

/** For tests: whether the shared animation-frame loop is scheduled. */
export function isLoopRunning(): boolean {
  return frameId !== 0;
}
