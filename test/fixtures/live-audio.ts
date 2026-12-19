import { fileSource, sound } from '../../src/audio.ts';
import { number, panel } from '../../src/index.ts';
import { live } from '../../src/live.ts';

export function run(): void {
  const p = panel();
  const settings = { v: 0 };
  number(p, settings, 'v', { min: 0, max: 1 });
  const l = live(p, {
    sounds: {
      Drums: sound(fileSource('drums.mp3'), {
        modifiers: [{ target: 'v', follows: 'onset', mode: 'add', amount: 0.5 }],
      }),
    },
  });
  console.log(l.frame().of(settings));
}
