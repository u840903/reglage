import { actions, number, panel } from '../../src/index.ts';

export function run(): void {
  const p = panel();
  number(p, { v: 1 }, 'v', { min: 0, max: 2 });
  actions(p);
}
