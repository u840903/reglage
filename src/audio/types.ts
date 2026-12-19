/** Loudness and three bands at a moment, each 0–1 against the track's own range, smoothed. */
export interface Features {
  level: number;
  /** 20–250 Hz. */
  bass: number;
  /** 250–2,000 Hz. */
  mid: number;
  /** 2,000–16,000 Hz. */
  treble: number;
}

/** A hit or note start: where the spectrum rises sharply. */
export interface Onset {
  /** Seconds from the start. */
  t: number;
  /** 0–1. */
  strength: number;
}

/** What a source hands over: the whole track, decoded, and its own state over time. */
export interface Loaded<S = unknown> {
  buffer: AudioBuffer;
  /** The source's state at `t` seconds, such as a sound chip's registers. */
  state?(t: number): S;
  name?: string;
}

/** Where a track comes from: a file, or anything that can render one, such as an emulator. */
export interface AudioSource<S = unknown> {
  /** Decodes or renders the whole track at the context's sample rate. */
  load(context: BaseAudioContext): Promise<Loaded<S>>;
  /** Sources with the same key share their decoded audio, such as two on one URL. */
  key?: string;
}

/** A loaded track and what it does over time. */
export interface Track<S = unknown> {
  readonly buffer: AudioBuffer;
  /** Seconds. */
  readonly duration: number;
  readonly name: string;
  /** Every onset, in time order. */
  readonly onsets: readonly Onset[];
  /** Loudness and bands at `t` seconds. */
  at(t: number): Features;
  /** The source's state at `t`, if it has one. */
  state(t: number): S | undefined;
}

export interface LoadOptions {
  /** Sample rate the track is decoded and analysed at. Default 44,100. */
  sampleRate?: number;
}
