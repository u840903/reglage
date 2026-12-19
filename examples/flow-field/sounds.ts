// The example's sounds, generated here so it ships no audio files: each is a WAV file in an
// ArrayBuffer, which `fileSource` decodes like any other.

const RATE = 22050;

/** A mono 16-bit WAV of `seconds`, sample by sample from `at(t)` (-1 to 1). */
export function wav(seconds: number, at: (t: number) => number): ArrayBuffer {
  const n = Math.round(seconds * RATE);
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const ascii = (i: number, s: string): void => {
    for (let k = 0; k < s.length; k++) out.setUint8(i + k, s.charCodeAt(k));
  };
  ascii(0, 'RIFF');
  out.setUint32(4, 36 + n * 2, true);
  ascii(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); // PCM
  out.setUint16(22, 1, true); // mono
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  ascii(36, 'data');
  out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++)
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, at(i / RATE))) * 32767, true);
  return out.buffer;
}

const chord = (t: number, notes: number[]): number => {
  let v = 0;
  for (const [k, f] of notes.entries()) v += Math.sin(2 * Math.PI * f * t + k) / (k + 1);
  return v / 2.2;
};
/** A kick at each beat of `bpm`: a low thump that drops in pitch. */
const kick = (t: number, bpm: number): number => {
  const beat = 60 / bpm;
  const p = (t % beat) / beat;
  const since = t % beat;
  return Math.exp(-p * 18) * Math.sin(2 * Math.PI * 55 * since * (1 + 2 * Math.exp(-p * 30)));
};
/** A hi-hat halfway between beats of `bpm`: a short burst of noise. */
const hat = (t: number, bpm: number): number => {
  const p = (t / (60 / bpm) + 0.5) % 1;
  return Math.exp(-p * 25) * (Math.random() * 2 - 1);
};
/** Fades in and out over `edge` seconds, so a loop has no click. */
const fade = (t: number, seconds: number, edge = 0.05): number =>
  Math.min(1, t / edge, (seconds - t) / edge);

/** The sources the Audio section offers, by name: a loop of a few seconds each. */
export const SOUNDS: Record<string, () => ArrayBuffer> = {
  Pulse: () =>
    wav(
      16,
      (t) =>
        (chord(t, [110, 164.8, 220, 277.2]) * 0.3 + kick(t, 120) * 0.6 + hat(t, 120) * 0.35) *
        fade(t, 16),
    ),
  Drums: () =>
    wav(8, (t) => (kick(t, 96) * 0.8 + hat(t, 192) * 0.4 + hat(t + 0.13, 96) * 0.3) * fade(t, 8)),
  Drone: () =>
    wav(20, (t) => {
      const swell = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 10);
      return chord(t, [65.4, 98, 130.8, 196]) * (0.2 + 0.5 * swell) * fade(t, 20, 1);
    }),
};
