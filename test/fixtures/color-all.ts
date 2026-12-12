import { allSpaces, color } from '../../src/color.ts';
import { panel } from '../../src/index.ts';

export function run(): void {
  color(panel(), { c: '#ff8800' }, 'c', { spaces: allSpaces });
}
