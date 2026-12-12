import { number, panel } from '../../src/index.ts';

export function run(): void {
  number(panel(), { v: 1 }, 'v', { min: 0, max: 2 });
}
