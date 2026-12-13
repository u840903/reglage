import { fromObject, sequence } from '../../src/sequence.ts';

export function run(): void {
  const settings = { v: 0, glitch: 0 };
  const player = sequence(fromObject(settings), {
    seconds: 2,
    keyframes: [{ at: 1, fade: 1, values: { v: 1 } }],
    effects: [
      { at: 0.5, length: 0.2, strength: 1, values: () => ({ glitch: 1 }) },
      { at: 1, run: ({ rng }) => console.log(rng()) },
    ],
  });
  console.log(player.apply(1.5));
  player.restore();
}
