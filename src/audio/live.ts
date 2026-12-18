import { ATTACK, bandBins, bandDb, flux, GAP, N, RELEASE } from './analyse.js';
import type { Features, Onset } from './types.js';

/** dB between 0 and 1 for live input: the loud end follows the input, and this much below it is 0. */
const SPAN = 24;
/** dB that count as silence: the loud end never falls below this + `SPAN`, so quiet input reads 0. */
const FLOOR = -70;
/** How fast the loud end falls back after a loud moment, in dB a second. */
const FALL = 3;
/** Seconds of spectral flux that onsets are measured against. */
const WINDOW = 0.25;

/** One reading of live input: the features now and, if one starts now, an onset. */
export interface LiveReading extends Features {
  onset: Onset | null;
}

/**
 * Analyses live input frame by frame, as `analyse` does a whole track: loudness, three bands and
 * onsets, each 0–1. A track's range is known at load; live input's isn't, so the loud end follows
 * the input (jumping up, falling back `FALL` dB a second, never below `FLOOR` + `SPAN`) and 0 is
 * `SPAN` dB below it.
 * `read` takes the spectrum in dB (an AnalyserNode's, `N / 2` bins) and the waveform (`N` samples).
 */
export function liveAnalysis(sampleRate: number) {
  const bins = bandBins(sampleRate);
  const tops = [-Infinity, -Infinity, -Infinity, -Infinity];
  const ys = [0, 0, 0, 0];
  const previous = new Float32Array(N / 2);
  const current = new Float32Array(N / 2);
  const fluxes: [number, number][] = []; // [t, flux]
  let fluxTop = 0;
  let last = -Infinity; // the previous onset's time
  let then = -1; // the previous reading's time

  return (t: number, spectrum: Float32Array, wave: Float32Array): LiveReading => {
    const fresh = then < 0;
    const dt = fresh ? 0 : Math.max(0, t - then);
    then = t;
    let sum = 0;
    for (const x of wave) sum += x * x;
    const series = [10 * Math.log10(sum / wave.length + 1e-10)];
    for (let k = 0; k < N / 2; k++) current[k] = 10 ** ((spectrum[k] ?? -200) / 10); // power
    for (const band of bins) series.push(bandDb(current, band));
    const values = series.map((x, i) => {
      tops[i] = Math.max(x, (tops[i] as number) - FALL * dt, FLOOR + SPAN);
      const v = Math.min(1, Math.max(0, (x - ((tops[i] as number) - SPAN)) / SPAN));
      const y = ys[i] as number;
      ys[i] = v + (y - v) * Math.exp(-dt / (v > y ? ATTACK : RELEASE));
      return ys[i] as number;
    });
    // spectral flux against the previous reading, as in `analyse` (none at the first)
    let rise = flux(current, previous);
    if (fresh) rise = 0;
    previous.set(current);
    fluxTop = Math.max(rise, fluxTop * Math.exp(-dt / 10));
    while (fluxes.length && (fluxes[0] as [number, number])[0] < t - WINDOW) fluxes.shift();
    const sorted = fluxes.map(([, f]) => f).sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1] ?? rise;
    fluxes.push([t, rise]);
    let onset: Onset | null = null;
    if (fluxTop > 0 && rise > median + 0.1 * fluxTop && t - last >= GAP && sorted.length > 2) {
      onset = { t, strength: Math.min(1, rise / fluxTop) };
      last = t;
    }
    const [level, bass, mid, treble] = values as [number, number, number, number];
    return { level, bass, mid, treble, onset };
  };
}
