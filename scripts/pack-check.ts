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

const dir = mkdtempSync(path.join(os.tmpdir(), 'vippa-pack-'));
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
    JSON.stringify({ type: 'module', dependencies: { vippa: `file:${tarball}` } }, null, 2),
  );
  run('pnpm', ['install', '--ignore-workspace'], consumer);

  const smoke = `
import assert from 'node:assert/strict';
const core = await import('vippa');
const color = await import('vippa/color');
const icons = await import('vippa/icon');
const seq = await import('vippa/sequence');
const sound = await import('vippa/audio');
for (const name of ['panel', 'folder', 'number', 'text', 'checkbox', 'button', 'select', 'note', 'presets', 'scenes', 'isFromPanel']) {
  assert.equal(typeof core[name], 'function', name + ' is a function');
}
for (const name of ['sequence', 'fromObject', 'fromPanel', 'transport', 'states', 'stateButtons']) {
  assert.equal(typeof seq[name], 'function', name + ' is a function');
}
for (const name of ['audio', 'playlist', 'fileSource', 'loadAudio']) {
  assert.equal(typeof sound[name], 'function', name + ' is a function');
}
assert.equal(typeof color.color, 'function', 'color is a function');
assert.equal(typeof icons.icon, 'function', 'icon is a function');
assert.ok(color.oklch !== null && typeof color.oklch === 'object', 'oklch is an object');
assert.ok(Array.isArray(color.allSpaces) && color.allSpaces.length === 5, 'allSpaces has 5 entries');
assert.equal(typeof document, 'undefined');
console.log('node import: ok');
`;
  run(process.execPath, ['--input-type=module', '-e', smoke], consumer);

  writeFileSync(
    path.join(consumer, 'check.ts'),
    `import { folder, number, panel } from 'vippa';
import { color, oklch } from 'vippa/color';
import { icon } from 'vippa/icon';
import { fromObject, sequence } from 'vippa/sequence';
import { audio, fileSource, loadAudio, type AudioFrame } from 'vippa/audio';

number(panel(), { a: 1 }, 'a');
const frame: AudioFrame | null = audio(panel(), fileSource('a.mp3')).frame();
void loadAudio(fileSource(new ArrayBuffer(0))).then((track) => track.at(0).bass + (frame?.level ?? 0));
sequence(fromObject({ a: 0 }), { seconds: 1, keyframes: [{ at: 1, values: { a: 1 } }] });
folder(panel(), 'F', { icon: icon([['circle', { cx: 12, cy: 12, r: 10 }]]) });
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
