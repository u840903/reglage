import type { Scenes } from '../controls/scenes.js';

/** Values by key: a panel path such as `Look/SATURATION`, or a property name. */
export type Values = Record<string, unknown>;

/**
 * How a keyframe fades in: the seconds before its time that the fade starts (0 is a cut), or
 * `'since'` to fade from the previous keyframe that names the same key.
 */
export type Fade = number | 'since';

/** Reads a value by key: the value track's value at the current time, or the rest value. */
export type Get = (key: string) => unknown;

/** A point on the value track: a scene, custom values, or both, reached at `at` seconds. */
export interface Keyframe {
  /** Seconds from the start; snapped to frames when compiling. */
  at: number;
  /** A name in the definition's `scenes`; only its values are used. */
  scene?: string;
  /** Custom values, laid over the scene's. `null` goes back to the key's rest value. */
  values?: Values;
  /** Default: the definition's `fade`. */
  fade?: Fade;
  /** Shapes the fade; gets and returns 0 to 1. Default smoothstep, `x * x * (3 - 2 * x)`. */
  ease?: (x: number) => number;
}

/** Something on the effect track that changes values while it lasts. */
export interface Effect {
  /** Start, in seconds. */
  at: number;
  /** Seconds it lasts. */
  length: number;
  /** How strong it is: among overlapping effects, the strongest wins. */
  strength: number;
  /** Its strength at `t`, for choosing among overlaps. Default `strength`. */
  level?(t: number): number;
  /** The values it sets at `t` (partial). `get` reads the value track and the rest values. */
  values(get: Get, effect: Effect, t: number): Values;
  /** Generator data, such as a seed. */
  [extra: string]: unknown;
}

/** Something on the effect track that runs once, when playback passes `at`. */
export interface Trigger {
  /** Seconds from the start. */
  at: number;
  /** Called with the time of the frame and a seeded random generator, the same on every pass. */
  run(ctx: { t: number; rng: () => number }): void;
}

/** Fills the effect track from code when the sequence compiles. */
export interface Generator {
  /** `get` reads the rest values; `rng` is seeded from the definition's `seed`. */
  generate(ctx: {
    seconds: number;
    seed: number;
    get: Get;
    rng: () => number;
  }): (Effect | Trigger)[];
}

/** What a sequence does over time. */
export interface SequenceDef {
  /** Clip length in seconds. */
  seconds: number;
  /** Seed for generators and triggers. Default 0. */
  seed?: number;
  /** Frame rate that keyframe times snap to. Default 60. */
  fps?: number;
  /** Default fade for keyframes. Default 0 (a cut). */
  fade?: Fade;
  /**
   * Keys that never fade: settings that rebuild, numbers that move in steps, and colours held
   * as numbers (such as `0xff0000`), which would fade as garbage.
   */
  cut?: string[];
  /** Scenes that keyframes name, as given to `scenes()`. */
  scenes?: Scenes;
  keyframes?: Keyframe[];
  effects?: (Effect | Trigger | Generator)[];
}

/** What one call to `apply`, `seek` or `restore` did. */
export interface Report {
  /** Keys that cut (in `cut`, or holding a non-number) and were written. */
  changed: string[];
  /** Effects that started in this call's window. */
  started: Effect[];
  /** Effects active at the time (empty while muted). */
  active: Effect[];
  /** True for `seek()` and `restore()`. */
  seek: boolean;
}

/** Maps a sequence's keys to a project's settings, through a panel or without one. */
export interface Binding {
  /** The canonical key for `name`, or undefined if nothing has it. */
  key(name: string): string | undefined;
  /** Whether `value` can be written to `key`. */
  accepts(key: string, value: unknown): boolean;
  read(key: string): unknown;
  /** Writes without callbacks; colour objects are changed in place. */
  write(key: string, value: unknown): void;
  /** Every bound key, canonical, with objects copied. */
  snapshot(): Values;
  /** Writes every value back. */
  restore(values: Values): void;
  /** Marks the binding's panel as playing a sequence; `stop` restores it. */
  engage(stop: () => void): void;
  release(): void;
}

/** Plays a sequence into its binding. */
export interface Player {
  readonly seconds: number;
  readonly fps: number;
  /** True from the first `apply` or `seek` until `restore()`. */
  readonly engaged: boolean;
  /** Every effect, compiled with the current values. Compiles on each read while not engaged. */
  readonly effects: readonly Effect[];
  /** The values at `t` and the active effects. Writes nothing. */
  at(t: number): { values: Values; active: Effect[] };
  /**
   * Writes the values at `t`, and runs the triggers and starts the effects between the
   * previous `t` and this one. Time only moves forward; pass `wrap` for a loop.
   */
  apply(t: number, options?: { wrap?: boolean }): Report;
  /** Writes the values at `t` and fires nothing. */
  seek(t: number): Report;
  /** Turns effects off (true, the default) or on (false). */
  mute(flag?: boolean): void;
  /** Puts back the values from before the sequence engaged. */
  restore(): Report;
  /** Calls `cb` after every restore, including Reset and scene clicks. Returns an unsubscribe. */
  onRestore(cb: (report: Report) => void): () => void;
}

export interface TransportOptions {
  /** Section title. Default "Sequence". */
  label?: string;
  /** Default true. */
  open?: boolean;
  /** Element before the title, as for `folder()`. */
  icon?: Element;
  /** Whether playback loops. Default true. */
  loop?: boolean;
  /** Called with every report, including a restore's, and the transport's time. */
  onFrame?(report: Report, t: number): void;
}

/** The transport section: play and pause, scrub, loop and the current time. */
export interface Transport {
  /** The section. */
  readonly element: HTMLDetailsElement;
  readonly playing: boolean;
  /** Seconds from the start. */
  readonly time: number;
  /** The sequence playing, when the transport has several by name. */
  readonly name: string | undefined;
  /** Switches to another of its sequences, by name: stops, restores the one before, and starts at 0. */
  select(name: string): void;
  play(): void;
  pause(): void;
  /** Pauses and seeks to `t`. */
  seek(t: number): void;
  /** Stops playback, restores the values, and removes the section. */
  dispose(): void;
}

/** A state: a sequence that loops while the state lasts, or plays once and hands over. */
export interface StateDef<N extends string = string> extends SequenceDef {
  /** Repeat while the state lasts. */
  loop?: boolean;
  /** Seconds a switch into this state fades over. Default the states' `fade`. */
  enter?: number;
  /** The state to go to when this one ends (unless it loops). Without it, the last frame holds. */
  next?: N;
}

export interface StatesOptions<N extends string = string> {
  /** The state to start in. Default the first. */
  initial?: N;
  /** Seconds a switch fades over. Default 0.6. */
  fade?: number;
}

/** Named sequences, switched by name; see `states()`. */
export interface States<N extends string = string> {
  readonly names: readonly N[];
  readonly current: N;
  /** True from the first `update` until `restore()`. */
  readonly engaged: boolean;
  /**
   * Switches to `name`, fading from the values shown at the next `update` (over `fade`, the
   * state's `enter`, or the states' `fade`). With `at`, the state starts that many seconds into
   * its own time, as when scrubbing a timeline: triggers and effects before then don't fire.
   */
  go(name: N, options?: { fade?: number; at?: number }): void;
  /** Writes the values for the wall-clock time `now`, in seconds; fires triggers and effects. */
  update(now: number): Report;
  /** Puts back the values from before the states engaged. */
  restore(): Report;
  /** Calls `cb` on every switch, including a `next`. Returns an unsubscribe. */
  onChange(cb: (name: N, previous: N) => void): () => void;
}

/** The section that `stateButtons()` adds. */
export interface StateButtons {
  readonly element: HTMLDetailsElement;
  dispose(): void;
}
