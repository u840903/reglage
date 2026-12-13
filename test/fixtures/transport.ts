import { number, panel } from '../../src/index.ts';
import { fromPanel, sequence, transport } from '../../src/sequence.ts';

export function run(): void {
  const p = panel();
  const settings = { v: 0, glitch: 0 };
  number(p, settings, 'v', { min: 0, max: 1 });
  const player = sequence(fromPanel(p, settings), {
    seconds: 2,
    keyframes: [{ at: 1, fade: 1, values: { v: 1 } }],
    effects: [
      { at: 0.5, length: 0.2, strength: 1, values: () => ({ glitch: 1 }) },
      { at: 1, run: ({ rng }) => console.log(rng()) },
    ],
  });
  transport(p, player, { onFrame: (report) => console.log(report) }).play();
}
