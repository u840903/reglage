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

/** The music at the moment a frame is drawn. */
export interface AudioFrame<S = unknown> extends Features {
  /** Seconds from the start (while listening: since listening began). */
  t: number;
  /** Onsets since the previous `frame()` call while playing or listening; none while paused or after a seek. */
  onsets: Onset[];
  state: S | undefined;
}

export interface LoadOptions {
  /** Sample rate the track is decoded and analysed at. Default 44,100. */
  sampleRate?: number;
}

/** What `audio()` and `playlist()` share. */
export interface SectionOptions {
  /** Section title. Default "Music". */
  label?: string;
  /** Default true. */
  open?: boolean;
  /** Element before the title, as for `folder()`. */
  icon?: Element;
  /**
   * Whether the section has its title bar. Without it (false) the player sits on the panel in
   * its inset with no title above it, always open, as `folder()`'s `header`. Default true.
   */
  header?: boolean;
  /** 0–1. Default 1. */
  volume?: number;
}

export interface AudioOptions<S = unknown> extends SectionOptions {
  /**
   * Whether playback loops. Default true; without looping, the music stops at the end of the
   * track (or of its scene's after) and stays there.
   */
  loop?: boolean;
  /**
   * Tracks to choose from, by name: the section shows them in a drop-down, and loads the first
   * when `audio()` is given no source. A file loaded with Load joins the list. A track can be a
   * scene, `{ source, before, after }`, as in `playlist()`.
   */
  tracks?: Record<string, AudioSource<S> | AudioScene<S>>;
  /** The source for a file picked with Load or dropped on the section. Default `fileSource`. */
  fromFile?(file: File): AudioSource<S>;
  /** Shows a Mic button, which listens to the microphone in place of the track. Default false. */
  mic?: boolean;
}

export interface PlaylistOptions extends SectionOptions {
  /** Whether a track loops. Default false: a track that ends stops there, without moving on. */
  loop?: boolean;
}

/** What a music player tells its `on()` listeners, by event. */
export interface MusicEvents<S = unknown> {
  /** A track loaded and is now the player's (a 'seek' to its start follows). */
  load: Track<S>;
  /** Playing started. */
  play: undefined;
  /** Playing stopped by `pause()` (or by Pause, loading a track, or listening). */
  pause: undefined;
  /**
   * The time jumped, to the time given: `seek()`, scrubbing, Previous to the start, a track
   * loading (picked, skipped or given), and Play from the end, which starts over. Not a loop's
   * wrap.
   */
  seek: number;
  /** The timeline reached its end and stopped there (in place of 'pause'). Never while looping. */
  end: undefined;
}

/** A music player: the section `audio()` or `playlist()` adds. */
export interface Music<S = unknown> {
  /** The section. */
  readonly element: HTMLDetailsElement;
  /** The loaded track, or null until one loads. */
  readonly track: Track<S> | null;
  readonly playing: boolean;
  /**
   * Seconds from the start of the audio: below 0 in a scene's `before`, past the track's
   * duration in its `after`.
   */
  readonly time: number;
  /** The track's scene margins, in seconds (0 for a plain track). */
  readonly before: number;
  readonly after: number;
  /** Calls `listener` on each `event`; returns a function that stops it. */
  on<K extends keyof MusicEvents<S>>(
    event: K,
    listener: (value: MusicEvents<S>[K]) => void,
  ): () => void;
  /** The music now, for drawing a frame; null until a track loads (unless listening). */
  frame(): AudioFrame<S> | null;
  play(): Promise<void>;
  pause(): void;
  /** Moves to `t` seconds (within the timeline), playing on if it was playing. */
  seek(t: number): void;
  /** Loads another track (stopping this one); resolves when it is ready. */
  load(source: AudioSource<S>): Promise<Track<S>>;
  /** Stops, closes the audio, and removes the section. */
  dispose(): void;
}

/** The music section `audio()` adds: a player that can also listen to live input. */
export interface AudioSection<S = unknown> extends Music<S> {
  /** Whether the section is listening to live input (the microphone) in place of the track. */
  readonly listening: boolean;
  /**
   * Listens to live input in place of the track, stopping it: the microphone (asking the user)
   * or `stream`. `frame()` then gives the input's loudness, bands and onsets, analysed as they
   * arrive, with no state. The input is analysed, not played.
   */
  listen(stream?: MediaStream): Promise<void>;
  /** Stops listening; a stream the section opened is closed. */
  stopListening(): void;
}

/** A track with time around its audio, on the player's timeline. */
export interface AudioScene<S = never> {
  source: AudioSource<S>;
  /** Seconds before the audio starts. Default 0. */
  before?: number;
  /** Seconds after the audio ends. Default 0. */
  after?: number;
}
