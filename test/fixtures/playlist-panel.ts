import { fileSource, playlist } from '../../src/audio.ts';
import { number, panel } from '../../src/index.ts';

export function run(): void {
  const p = panel();
  const settings = { v: 0 };
  number(p, settings, 'v', { min: 0, max: 1 });
  const music = playlist(p, {
    A: fileSource('a.mp3'),
    B: { source: fileSource('b.mp3'), after: 1 },
  });
  music.on('end', () => console.log(music.time));
  console.log(music.frame());
}
