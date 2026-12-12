import { changes, fps, number, onFinishChange, panel, persist, reset } from '../../src/index.ts';

export function run(): void {
  const p = panel();
  number(p, { v: 1 }, 'v', { min: 0, max: 2 });
  fps(p);
  persist(p, { key: 'k' });
  onFinishChange(p, () => reset(p));
  console.log(changes(p));
}
