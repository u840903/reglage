import { button, checkbox, folder, number, panel, select, text } from '../../src/index.ts';

export function run(): void {
  const p = panel();
  const f = folder(p, 'Folder');
  const o = { n: 1, s: 'a', b: true, go() {}, pick: 'x' };
  number(f, o, 'n');
  text(f, o, 's');
  checkbox(f, o, 'b');
  button(f, o, 'go');
  select(f, o, 'pick', { options: ['x', 'y'] });
}
