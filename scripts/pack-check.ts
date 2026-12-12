// Package check: build, pack, install into a scratch consumer, import in Node, type-check.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(cmd: string, args: string[], cwd: string): string {
  console.log(`$ ${cmd} ${args.join(' ')}  (in ${cwd})`);
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'reglage-pack-'));
let failed = false;
try {
  run('pnpm', ['build'], root);

  const packed = JSON.parse(run('pnpm', ['pack', '--pack-destination', dir, '--json'], root)) as {
    filename?: string;
  };
  const tarball = packed.filename;
  if (!tarball) throw new Error('pnpm pack --json did not report a filename');

  const consumer = path.join(dir, 'consumer');
  mkdirSync(consumer);
  writeFileSync(
    path.join(consumer, 'package.json'),
    JSON.stringify({ type: 'module', dependencies: { reglage: `file:${tarball}` } }, null, 2),
  );
  run('pnpm', ['install', '--ignore-workspace'], consumer);

  const smoke = `
import assert from 'node:assert/strict';
const core = await import('reglage');
const color = await import('reglage/color');
for (const name of ['panel', 'folder', 'number', 'text', 'checkbox', 'button', 'select', 'isFromPanel']) {
  assert.equal(typeof core[name], 'function', name + ' is a function');
}
assert.equal(typeof color.color, 'function', 'color is a function');
assert.ok(color.oklch !== null && typeof color.oklch === 'object', 'oklch is an object');
assert.ok(Array.isArray(color.allSpaces) && color.allSpaces.length === 5, 'allSpaces has 5 entries');
assert.equal(typeof document, 'undefined');
console.log('node import: ok');
`;
  run(process.execPath, ['--input-type=module', '-e', smoke], consumer);

  writeFileSync(
    path.join(consumer, 'check.ts'),
    `import { number, panel } from 'reglage';
import { color, oklch } from 'reglage/color';

number(panel(), { a: 1 }, 'a');
color(panel(), { c: '#fff' }, 'c', { spaces: [oklch] });
`,
  );
  writeFileSync(
    path.join(consumer, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          module: 'nodenext',
          strict: true,
          lib: ['es2024', 'DOM'],
          skipLibCheck: false,
          noEmit: true,
          types: [],
        },
        include: ['check.ts'],
      },
      null,
      2,
    ),
  );
  run(path.join(root, 'node_modules', '.bin', 'tsc'), ['-p', consumer], consumer);
  console.log('pack check: ok');
} catch (error) {
  failed = true;
  console.error('FAIL:', error instanceof Error ? error.message : error);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
