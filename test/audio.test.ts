import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { liveAnalysis } from '../src/audio/live.ts';
import { type AudioSource, audio, fileSource, loadAudio, playlist } from '../src/audio.ts';
import { number } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

const RATE = 44100;

/** A mono buffer of `seconds`, filled sample by sample. */
function buffer(seconds: number, sample: (t: number) => number): AudioBuffer {
  const b = new OfflineAudioContext(1, 1, RATE).createBuffer(1, Math.round(seconds * RATE), RATE);
  const data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = sample(i / RATE);
  return b;
}

/** A source that hands over a buffer as it is, with an optional state. */
const bufferSource = <S>(b: AudioBuffer, state?: (t: number) => S): AudioSource<S> => ({
  load: async () => ({ buffer: b, state, name: 'test' }),
});

/** A 16-bit mono WAV file of a buffer. */
function wav(b: AudioBuffer): ArrayBuffer {
  const data = b.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  out.setUint32(4, 36 + data.length * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, b.sampleRate, true);
  out.setUint32(28, b.sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) {
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i] as number)) * 32767, true);
  }
  return out.buffer;
}

// 1 s of 100 Hz, then 1 s of 5 kHz, twice
const lowHigh = () =>
  buffer(4, (t) => 0.5 * Math.sin(2 * Math.PI * (Math.floor(t) % 2 ? 5000 : 100) * t));

// short noise bursts over silence; a fixed generator, so the test sees the same noise each time
const HITS = [0.5, 1, 1.5, 2.25];
function clicks(): AudioBuffer {
  let seed = 1;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 2 ** 32) * 2 - 1;
  };
  return buffer(3, (t) => {
    const since = Math.min(...HITS.map((h) => (t >= h ? t - h : 9)));
    return since < 0.03 ? noise() * Math.exp(-since * 100) : 0;
  });
}

describe('loadAudio and the analysis', () => {
  test('bass and treble follow where the energy is', async () => {
    const track = await loadAudio(bufferSource(lowHigh()));
    expect(track.duration).toBeCloseTo(4, 3);
    for (const t of [0.5, 2.5]) {
      expect(track.at(t).bass).toBeGreaterThan(0.8);
      expect(track.at(t).treble).toBeLessThan(0.2);
    }
    for (const t of [1.5, 3.5]) {
      expect(track.at(t).treble).toBeGreaterThan(0.8);
      expect(track.at(t).bass).toBeLessThan(0.2);
    }
  });

  test('level goes from 0 in silence to 1 when loud, smoothed in between', async () => {
    const track = await loadAudio(
      bufferSource(buffer(2, (t) => (t < 1 ? 0 : 0.8 * Math.sin(2 * Math.PI * 440 * t)))),
    );
    expect(track.at(0.5).level).toBeLessThan(0.05);
    expect(track.at(1.5).level).toBeGreaterThan(0.95);
    // the release is slower than the attack
    const fall = await loadAudio(
      bufferSource(buffer(2, (t) => (t < 1 ? 0.8 * Math.sin(2 * Math.PI * 440 * t) : 0))),
    );
    expect(fall.at(1.05).level).toBeGreaterThan(0.3);
    expect(track.at(1.05).level).toBeGreaterThan(0.9);
  });

  test('a long silence does not squeeze the music into the top of the range', async () => {
    // 2 s of a tone that swells by 9 dB each second, then 3 s of silence
    const tone = (t: number) =>
      t < 2 ? (Math.floor(t * 2) % 2 ? 0.6 : 0.21) * Math.sin(2 * Math.PI * 440 * t) : 0;
    const track = await loadAudio(bufferSource(buffer(5, tone)));
    const quiet = track.at(0.4).level;
    const loud = track.at(0.9).level;
    expect(loud).toBeGreaterThan(0.95);
    expect(quiet).toBeLessThan(0.5);
    expect(quiet).toBeGreaterThan(0.1);
    expect(track.at(4).level).toBeLessThan(0.05);
  });

  test('onsets land on the hits, once each', async () => {
    const track = await loadAudio(bufferSource(clicks()));
    expect(track.onsets.length).toBe(HITS.length);
    track.onsets.forEach((o, i) => {
      expect(Math.abs(o.t - (HITS[i] as number))).toBeLessThan(0.025);
      expect(o.strength).toBeGreaterThan(0);
      expect(o.strength).toBeLessThanOrEqual(1);
    });
  });

  test('a source state passes through, and is undefined without one', async () => {
    const withState = await loadAudio(bufferSource(lowHigh(), (t) => ({ twice: t * 2 })));
    expect(withState.state(1.5)).toEqual({ twice: 3 });
    expect((await loadAudio(bufferSource(lowHigh()))).state(1)).toBeUndefined();
  });

  test('fileSource decodes a WAV from an ArrayBuffer, a Blob and a URL, and names it', async () => {
    const bytes = wav(lowHigh());
    const a = await loadAudio(fileSource(bytes, 'mine'));
    expect(a.duration).toBeCloseTo(4, 2);
    expect(a.name).toBe('mine');
    expect(bytes.byteLength).toBeGreaterThan(0); // not detached
    const b = await loadAudio(fileSource(new File([bytes], 'tune.wav')));
    expect(b.name).toBe('tune.wav');
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const c = await loadAudio(fileSource(url));
    URL.revokeObjectURL(url);
    expect(c.duration).toBeCloseTo(4, 2);
    expect(c.at(0.5).bass).toBeCloseTo(a.at(0.5).bass, 3);
  });
});

describe('live analysis', () => {
  const N = 1024;
  const RATE = 48000;
  /** A spectrum in dB: `db` in the bins from `lo` to `hi` Hz, silence elsewhere. */
  const spectrum = (parts: [number, number, number][]) => {
    const s = new Float32Array(N / 2).fill(-140);
    for (const [lo, hi, db] of parts)
      for (let k = Math.round((lo * N) / RATE); k < Math.round((hi * N) / RATE); k++) s[k] = db;
    return s;
  };
  const wave = (amp: number) => Float32Array.from({ length: N }, (_, i) => amp * Math.sin(i * 0.3));

  test('bands follow where the energy is, against the loud end of the input', () => {
    const read = liveAnalysis(RATE);
    let r = read(0, spectrum([[50, 200, -20]]), wave(0.5));
    for (let i = 1; i <= 30; i++) r = read(i / 60, spectrum([[50, 200, -20]]), wave(0.5));
    expect(r.bass).toBeGreaterThan(0.9);
    expect(r.treble).toBeLessThan(0.1);
    expect(r.level).toBeGreaterThan(0.9);
    for (let i = 31; i <= 90; i++) r = read(i / 60, spectrum([[3000, 8000, -20]]), wave(0.5));
    expect(r.treble).toBeGreaterThan(0.9);
    expect(r.bass).toBeLessThan(0.1);
  });

  test('a quieter passage reads lower, and silence reads 0', () => {
    const read = liveAnalysis(RATE);
    let r = read(0, spectrum([[50, 200, -20]]), wave(0.5));
    for (let i = 1; i <= 30; i++) r = read(i / 60, spectrum([[50, 200, -20]]), wave(0.5));
    for (let i = 31; i <= 60; i++) r = read(i / 60, spectrum([[50, 200, -32]]), wave(0.125));
    expect(r.level).toBeGreaterThan(0.2);
    expect(r.level).toBeLessThan(0.7);
    for (let i = 61; i <= 120; i++) r = read(i / 60, spectrum([]), wave(0));
    expect(r.level).toBeLessThan(0.05);
  });

  test('a sudden rise is an onset, a steady sound is not', () => {
    const read = liveAnalysis(RATE);
    const onsets: number[] = [];
    for (let i = 0; i < 120; i++) {
      const hit = i === 60 || i === 90;
      const r = read(i / 60, spectrum([[50, 16000, hit ? -10 : -60]]), wave(hit ? 0.8 : 0.05));
      if (r.onset) onsets.push(i);
    }
    expect(onsets).toEqual([60, 90]);
  });
});

describe('audio section', () => {
  async function setup() {
    const p = makePanel();
    number(p, { v: 0 }, 'v', { min: 0, max: 10 });
    const music = audio(p, null);
    const loaded = vi.fn();
    music.on('load', loaded);
    await music.load(bufferSource(clicks()));
    return { p, music, loaded };
  }

  test('renders its row with its style, and loads a track', async () => {
    const { p, music, loaded } = await setup();
    expect(q(music.element, 'summary').textContent).toBe('Music');
    expect(q(music.element, '.rg-audio>button').textContent).toBe('Play');
    expect(q<HTMLInputElement>(music.element, 'input[aria-label=Time]').max).toBe(
      String(music.track?.duration),
    );
    expect(q(music.element, '.rg-audio>small').textContent).toBe('test');
    expect(music.element.querySelectorAll('.rg-audio>i').length).toBe(3);
    const css = p.root.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    expect(css.some((rule) => rule.includes('.rg-audio'))).toBe(true);
    expect(loaded).toHaveBeenCalledWith(music.track);
    // only its own styles: the playlist's stay out
    expect(css.some((rule) => rule.includes('.rg-list'))).toBe(false);
  });

  test('frame() gives the music at the current time, with no onsets while paused', async () => {
    const { music } = await setup();
    expect(music.frame()).toMatchObject({ t: 0, onsets: [], state: undefined });
    music.seek(1.6);
    const f = music.frame();
    expect(f?.t).toBeCloseTo(1.6, 6);
    expect(f?.onsets).toEqual([]);
    expect(f?.level).toBeCloseTo(music.track?.at(1.6).level ?? -1, 6);
  });

  test('frame() is null until a track loads', () => {
    const p = makePanel();
    expect(audio(p, null).frame()).toBeNull();
  });

  test('dispose removes the section', async () => {
    const { p, music } = await setup();
    music.dispose();
    expect(p.root.querySelector('.rg-audio')).toBeNull();
    expect(() => music.dispose()).not.toThrow();
  });

  test('tracks show in a drop-down: the first loads, choosing one loads it, a loaded file joins', async () => {
    const p = makePanel();
    const low = bufferSource(buffer(1, (t) => 0.5 * Math.sin(2 * Math.PI * 100 * t)));
    const high = bufferSource(buffer(2, (t) => 0.5 * Math.sin(2 * Math.PI * 5000 * t)));
    const music = audio(p, null, { tracks: { Low: low, High: high } });
    const choice = q<HTMLSelectElement>(music.element, 'select[aria-label=Track]');
    expect([...choice.options].map((o) => o.text)).toEqual(['Low', 'High']);
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    choice.value = 'High';
    choice.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(2, 3));
    expect(q(music.element, '.rg-audio>small').textContent).toBe('');
    await music.load(bufferSource(lowHigh()));
    expect([...choice.options].map((o) => o.text)).toEqual(['Low', 'High', 'test']);
    expect(choice.value).toBe('test');
    choice.value = 'Low';
    choice.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    expect(choice.options.length).toBe(2);
  });

  test('playlist: a music app player; rows, next and previous pick tracks, wrapping', async () => {
    const p = makePanel();
    const tone = (seconds: number, hz: number) =>
      bufferSource(buffer(seconds, (t) => 0.5 * Math.sin(2 * Math.PI * hz * t)));
    const music = playlist(p, { A: tone(1, 100), B: tone(2, 300), C: tone(3, 900) });
    // only the playlist's own elements: no volume, drop-down, readout, Load, picker or meters
    for (const sel of ['input[aria-label=Volume]', 'select', 'output', 'input[type=file]', 'i'])
      expect(music.element.querySelector(`.rg-list>${sel}`)).toBeNull();
    expect(music.element.querySelector('.rg-audio')).toBeNull();
    const css = p.root.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    expect(css.some((rule) => rule.includes('.rg-audio'))).toBe(false);
    const buttons = [...music.element.querySelectorAll('.rg-list>button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Previous', 'Play', 'Next']);
    const rows = [...music.element.querySelectorAll<HTMLButtonElement>('.rg-list>ol button')];
    expect(rows.map((r) => r.title)).toEqual(['A', 'B', 'C']);
    const button = (label: string) =>
      q<HTMLButtonElement>(music.element, `button[aria-label=${label}]`);
    const playingNow = () => q(music.element, '.rg-np>b').textContent;
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    // now playing: its name and place, the times under the bar, its row marked
    expect(q(music.element, '.rg-np>b').textContent).toBe('A');
    expect(q(music.element, '.rg-np>span').textContent).toBe('1 of 3');
    expect(q(music.element, '.rg-times').textContent).toBe('0:00-0:01');
    expect(rows.map((r) => r.getAttribute('aria-current'))).toEqual(['true', 'false', 'false']);
    rows[2]?.click(); // a row picks its track
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(3, 3));
    expect(q(music.element, '.rg-np>span').textContent).toBe('3 of 3');
    rows[0]?.click();
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    music.pause(); // (picking plays; whether it starts depends on the browser's autoplay rules)
    button('Next').click();
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(2, 3));
    expect(playingNow()).toBe('B');
    button('Previous').click();
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    button('Previous').click(); // wraps to the last
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(3, 3));
    expect(playingNow()).toBe('C');
    music.seek(2.5);
    button('Previous').click(); // more than 2 s in: back to its start
    expect(music.time).toBe(0);
    expect(playingNow()).toBe('C');
  });

  test('a scene: seconds before and after the audio are on the timeline', async () => {
    const p = makePanel();
    const tone = bufferSource(buffer(1, (t) => 0.5 * Math.sin(2 * Math.PI * 200 * t)));
    const music = playlist(p, { Hello: { source: tone, before: 2, after: 1 } });
    await vi.waitFor(() => expect(music.track?.duration).toBeCloseTo(1, 3));
    expect([music.before, music.after, music.time]).toEqual([2, 1, -2]);
    const range = q<HTMLInputElement>(music.element, 'input[aria-label=Time]');
    expect([range.min, range.max]).toEqual(['-2', String((music.track?.duration as number) + 1)]);
    expect(q(music.element, '.rg-times').textContent).toBe('0:00-0:04');
    music.seek(-1); // in the before: the audio is silent there
    expect(music.frame()?.level).toBe(0);
    music.seek(0.5); // in the audio
    expect(music.frame()?.level).toBeGreaterThan(0.5);
    expect(q(music.element, '.rg-times').textContent).toBe('0:02-0:01');
    music.seek(9); // past the end: held at the end of the after
    expect(music.time).toBeCloseTo(2, 3);
  });

  test('a track that ends stops there, at its end; a scene stops at the end of its after', async ({
    skip,
  }) => {
    for (const after of [0, 0.2]) {
      const p = makePanel();
      const tone = bufferSource(buffer(0.3, (t) => 0.5 * Math.sin(2 * Math.PI * 200 * t)));
      const music = playlist(p, { A: { source: tone, after } });
      const ends = vi.fn();
      const pauses = vi.fn();
      music.on('end', ends);
      music.on('pause', pauses);
      await vi.waitFor(() => expect(music.track).not.toBeNull());
      // a real click, so the browser lets the audio start
      await userEvent.click(q(music.element, 'button[aria-label=Play]'));
      // started (or already ended), unless the browser kept it from starting
      const started = await vi
        .waitFor(() => expect(music.playing || music.time > 0).toBe(true), { timeout: 1000 })
        .then(
          () => true,
          () => false,
        );
      if (!started) skip('the browser did not let the audio start');
      await vi.waitFor(() => expect(music.playing).toBe(false), { timeout: 2000 });
      const end = (music.track?.duration as number) + after;
      expect(music.time).toBe(end);
      expect(music.frame()?.t).toBe(end);
      expect(q(music.element, 'button[aria-label=Play]').getAttribute('aria-pressed')).toBe(
        'false',
      );
      // 'end' once, in place of 'pause'
      await new Promise((r) => setTimeout(r, 100));
      expect(ends).toHaveBeenCalledTimes(1);
      expect(pauses).not.toHaveBeenCalled();
    }
  });

  test('a track loads once: loading its source again reuses it', async () => {
    const p = makePanel();
    const b = lowHigh();
    const load = vi.fn(async () => ({ buffer: b, name: 'once' }));
    const tone: AudioSource = { load };
    const music = audio(p, null, { tracks: { A: tone, B: bufferSource(clicks()) } });
    await vi.waitFor(() => expect(music.track?.name).toBe('once'));
    const first = music.track;
    await music.load(bufferSource(clicks()));
    expect(await music.load(tone)).toBe(first);
    expect(load).toHaveBeenCalledTimes(1);
    expect(q<HTMLSelectElement>(music.element, 'select').value).toBe('A');
  });

  test('without tracks there is no drop-down', async () => {
    const { music } = await setup();
    expect(music.element.querySelector('select')).toBeNull();
  });

  test('listening to a stream: frame() gives live readings, Mic stops it, Play stops it', async () => {
    const p = makePanel();
    const music = audio(p, null, { mic: true, tracks: { Low: bufferSource(lowHigh()) } });
    await vi.waitFor(() => expect(music.track).not.toBeNull());
    const mic = [...music.element.querySelectorAll('button')].find((b) => b.textContent === 'Mic');
    expect(mic?.getAttribute('aria-pressed')).toBe('false');
    const ctx = new AudioContext();
    const stream = ctx.createMediaStreamDestination().stream;
    await music.listen(stream);
    expect(music.listening).toBe(true);
    expect(mic?.getAttribute('aria-pressed')).toBe('true');
    expect(q(music.element, '.rg-audio>small').textContent).toBe('Listening');
    const f = music.frame();
    expect(f).toMatchObject({ onsets: [], state: undefined });
    expect(f?.level).toBeGreaterThanOrEqual(0);
    mic?.click();
    expect(music.listening).toBe(false);
    expect(stream.getTracks().every((t) => t.readyState === 'live')).toBe(true); // a given stream stays open
    expect(q(music.element, '.rg-audio>small').textContent).toBe('');
    await music.listen(stream);
    music.seek(0);
    const playing = music.play();
    expect(music.listening).toBe(false);
    music.dispose();
    // not awaited: without a real click, WebKit never lets the audio start
    void playing;
    void ctx.close();
  });

  test('without mic there is no Mic button', async () => {
    const { music } = await setup();
    expect([...music.element.querySelectorAll('button')].map((b) => b.textContent)).not.toContain(
      'Mic',
    );
  });

  test('a file picked with Load goes through fromFile', async () => {
    const p = makePanel();
    const seen: string[] = [];
    const music = audio(p, null, {
      fromFile: (file) => {
        seen.push(file.name);
        return bufferSource(lowHigh());
      },
    });
    const picker = q<HTMLInputElement>(music.element, 'input[type=file]');
    const files = new DataTransfer();
    files.items.add(new File(['x'], 'tune.sid'));
    picker.files = files.files;
    picker.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(music.track).not.toBeNull());
    expect(seen).toEqual(['tune.sid']);
    expect(music.track?.duration).toBeCloseTo(4, 3);
  });

  test('playlist with header: false has no title bar and stays open', async () => {
    const p = makePanel();
    const tone = bufferSource(buffer(1, (t) => 0.5 * Math.sin(2 * Math.PI * 200 * t)));
    const music = playlist(p, { A: tone }, { header: false, open: false });
    expect(music.element.open).toBe(true);
    expect(getComputedStyle(q(music.element, 'summary')).display).toBe('none');
  });
});

describe('music events', () => {
  const tone = (seconds: number) =>
    bufferSource(buffer(seconds, (t) => 0.5 * Math.sin(2 * Math.PI * 200 * t)));

  test("'load' then 'seek' to the start when a track loads; 'seek' on seek() and scrubbing", async () => {
    const p = makePanel();
    const music = audio<unknown>(p, null);
    const seen: unknown[] = [];
    music.on('load', (track) => seen.push(['load', track]));
    const off = music.on('seek', (t) => seen.push(['seek', t, music.time]));
    const track = await music.load(tone(2));
    expect(seen).toEqual([
      ['load', track],
      ['seek', 0, 0],
    ]);
    seen.length = 0;
    music.seek(1.25);
    const range = q<HTMLInputElement>(music.element, 'input[aria-label=Time]');
    range.value = '0.5';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    music.seek(9); // held at the end
    expect(seen).toEqual([
      ['seek', 1.25, 1.25],
      ['seek', 0.5, 0.5],
      ['seek', 2, 2],
    ]);
    off();
    music.seek(1);
    expect(seen.length).toBe(3);
  });

  test("picking, skipping and Previous in a playlist 'seek' to the timeline's start", async () => {
    const p = makePanel();
    const music = playlist(p, {
      A: { source: tone(1), before: 2 },
      B: { source: tone(3), after: 1 },
    });
    await vi.waitFor(() => expect(music.track).not.toBeNull());
    const seeks: number[] = [];
    const loads: string[] = [];
    music.on('seek', (t) => seeks.push(t));
    music.on('load', () => loads.push(music.before ? 'A' : 'B'));
    const rows = [...music.element.querySelectorAll<HTMLButtonElement>('ol button')];
    rows[1]?.click();
    await vi.waitFor(() => expect(loads).toEqual(['B']));
    expect(seeks).toEqual([0]);
    music.pause();
    q<HTMLButtonElement>(music.element, 'button[aria-label=Next]').click();
    await vi.waitFor(() => expect(loads).toEqual(['B', 'A']));
    expect(seeks).toEqual([0, -2]);
    music.pause();
    music.seek(0.5);
    q<HTMLButtonElement>(music.element, 'button[aria-label=Previous]').click(); // 2.5 s in
    expect(seeks).toEqual([0, -2, 0.5, -2]);
    expect(music.time).toBe(-2);
  });

  test("'play' and 'pause', once each; a throwing listener is reported, not thrown", async ({
    skip,
  }) => {
    const p = makePanel();
    const music = playlist(p, { A: tone(5) });
    await vi.waitFor(() => expect(music.track).not.toBeNull());
    const seen: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    music.on('play', () => {
      throw new Error('boom');
    });
    music.on('play', () => seen.push('play'));
    music.on('pause', () => seen.push('pause'));
    music.on('end', () => seen.push('end'));
    await userEvent.click(q(music.element, 'button[aria-label=Play]'));
    const started = await vi
      .waitFor(() => expect(music.playing).toBe(true), { timeout: 1000 })
      .then(
        () => true,
        () => false,
      );
    if (!started) {
      error.mockRestore();
      skip('the browser did not let the audio start');
    }
    expect(error).toHaveBeenCalledWith('[vippa]', expect.any(Error));
    error.mockRestore();
    music.pause();
    music.pause();
    expect(seen).toEqual(['play', 'pause']);
    music.dispose();
  });
});
