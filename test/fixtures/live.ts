import { number, panel } from '../../src/index.ts';
import { live } from '../../src/live.ts';

export function run(): void {
  const p = panel();
  const settings = { v: 0 };
  number(p, settings, 'v', { min: 0, max: 1 });
  const l = live(p, {
    scenes: { A: { values: { v: 1 } } },
    journeys: { J: { seconds: 2, keyframes: [{ at: 1, fade: 1, scene: 'A' }] } },
  });
  console.log(l.frame(0.1).of(settings));
}
