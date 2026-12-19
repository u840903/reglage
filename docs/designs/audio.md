# vippa/audio: music that drives a piece

> Superseded by [live.md](live.md) (0.6.0): `vippa/sequence`, `states()`, `audio()` and `playlist()` are gone.

> Since [D52](../../DECISIONS.md#d52-the-music-players-tell-events-the-playlist-is-its-own-builder-and-header-moves-to-the-core): the `sequence` option below is gone (follow a sequence from the player's events and `time`), and the playlist is its own builder, `playlist(panel, tracks)`.

A new entry point, `vippa/audio`, that plays music in a panel section and tells the piece what the music is doing, frame by frame, the same way live and in a render.

Agreed with the owner (2026-12-17): any audio through a source interface, with SID as an outside adapter; levels and bands, onsets, and the source's own state; one clock shared with `vippa/sequence`.

## Shape

```js
import { audio, fileSource, loadAudio } from 'vippa/audio';

// live: a section that plays the music, and drives a sequence by the music's time
const music = audio(p, fileSource('track.mp3'), { label: 'Music', sequence: player });
function frame() {
  const a = music.frame(); // null until loaded
  if (a) draw(a.level, a.bass, a.mid, a.treble, a.onsets, a.state);
  requestAnimationFrame(frame);
}

// headless, for a render: the same numbers at any time, and the samples for the audio track
const track = await loadAudio(fileSource('track.mp3'));
for (let i = 0; i < frames; i++) {
  const a = track.at(i / fps);
  const hits = track.onsets.filter((o) => o.t >= i / fps && o.t < (i + 1) / fps);
}
encodeAudio(track.buffer);
```

## Decisions

### Sources hand over a whole decoded track

A source is `{ load(context) → Promise<{ buffer, state?, name? }> }`. `buffer` is an `AudioBuffer` of the whole track; `state(t)`, if given, is the source's own state at `t`.

- `fileSource(input)` takes a URL, `Blob` or `ArrayBuffer` and decodes it with `decodeAudioData` (mp3, wav, ogg: whatever the browser decodes).
- A SID source renders the whole tune with an emulator when it loads, and records the chip's registers on every frame of the tune, so `state(t)` gives the voices' pitch, gate, waveform and envelope, and the filter. It lives outside vippa (the first one in a factory creation, with jsSID), so vippa carries no emulator and no GPL code.
- Why whole tracks, not streams: the analysis below needs the whole track, and a render needs the samples anyway. A piece's music is minutes long, so the memory (about 10 MB a minute, stereo float) is fine.

### Analysis comes from the track, once, not from the speakers

When a track loads, `analyse(buffer)` works out, every 512 samples (about 86 times a second at 44.1 kHz):

- `level`: loudness (RMS, in dB);
- `bass`, `mid`, `treble`: energy in 20–250 Hz, 250–2,000 Hz and 2,000–16,000 Hz (from a 2,048-point FFT with a Hann window, in dB);
- onsets: where the spectrum's rise (positive spectral flux) peaks above a moving median, at least 60 ms apart, each with a strength.

Each series is mapped to 0–1 against the music's own range, in decibels: the top is its 98th percentile, the bottom the 5th percentile of what lies within 50 dB of the top, at least 12 dB below it. Leaving silence out keeps an intro, a tail or a gap from squeezing the music into the top of the range (a SID tune that ended before its 3 minutes read 0.9–1.0 throughout). Each is then smoothed with a fast attack and a slower release (10 ms and 150 ms), all at load. `at(t)` interpolates.

- Why at load, not with an `AnalyserNode` while playing: the live page and a render see exactly the same numbers at the same time, and a paused or scrubbed page shows the right ones. An `AnalyserNode` only knows what just played, and nothing offline.
- Why "onsets", not beats: onsets fire on hits and note starts, which is what a flash wants. Beat tracking (tempo, the bar grid) is a bigger job, left for later.
- The cost: 350–425 ms for a 3-minute track (measured in Chrome on an Apple M-series Mac, mono 44.1 kHz to stereo 48 kHz), on the main thread, once per track; the browser decodes the file first anyway.

### One section, one clock

`audio(panel, source, options)` adds a section: Play/Pause, a scrub bar, the time, a volume slider, a Load button (and dropping a file on the section), and three small meters (bass, mid, treble).

- With `options.sequence`, the music drives that sequence: playing applies it at the music's time (wrapping when the music loops), scrubbing seeks it, pausing mutes its effects and seeks, as `transport` does. Keyframes then line up with the music, and there is one scrub bar, not two. `transport` is unchanged.
- Time comes from the `AudioContext`'s clock while playing, so the picture follows what is heard.
- `frame()` returns `{ t, level, bass, mid, treble, onsets, state }`: `onsets` are those since the previous `frame()` call (in play order, none while paused or after a seek), so a piece calls it once per drawn frame.
- The `AudioContext` is made on first use and resumed on Play (browsers require a click before sound).

### Headless

`loadAudio(source, { sampleRate? })` decodes in an `OfflineAudioContext` and returns `{ buffer, duration, name, onsets, at(t), state(t) }`, the same as the section's `track`. A render steps `at(i / fps)` and writes `buffer` as its audio track.

### Size

Its own guideline in `scripts/size.ts`, like the sequence's: about 2.5 KB gzip for analysis and loading, about 1.5 KB for the section. Nothing of it reaches the panel's other entries.
