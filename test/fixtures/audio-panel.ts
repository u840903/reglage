import { audio, fileSource } from '../../src/audio.ts';
import { number, panel } from '../../src/index.ts';

export function run(): void {
  const p = panel();
  const settings = { v: 0 };
  number(p, settings, 'v', { min: 0, max: 1 });
  const music = audio(p, fileSource('tune.mp3'));
  music.on('load', (track) => console.log(track.duration));
  console.log(music.frame());
}
