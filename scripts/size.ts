// Size and tree-shake check: bundles each fixture with culori included and measures gzip size.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKERS = [
  'number',
  'text',
  'checkbox',
  'button',
  'select',
  'folder',
  'color',
  'fps',
  'search',
  'note',
  'scenes',
  'transport',
  'audio',
  'playlist',
];

interface Measure {
  raw: number;
  gzip: number;
  code: string;
}

async function measure(name: string): Promise<Measure> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    build: {
      write: false,
      minify: true,
      modulePreload: false,
      rolldownOptions: {
        input: path.join(root, 'test/fixtures', `${name}.ts`),
        preserveEntrySignatures: 'exports-only',
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rolldown.RolldownOutput[];
  let raw = 0;
  let gzip = 0;
  let code = '';
  for (const out of outputs) {
    for (const chunk of out.output) {
      if (chunk.type !== 'chunk') continue;
      const buf = Buffer.from(chunk.code);
      raw += buf.length;
      gzip += gzipSync(buf, { level: 9 }).length;
      code += chunk.code;
    }
  }
  return { raw, gzip, code };
}

const names = [
  'empty',
  'panel-only',
  'panel-number',
  'basic',
  'color-all',
  'extras',
  'actions',
  'search',
  'sequence',
  'sequence-panel',
  'transport',
  'audio',
  'audio-panel',
  'playlist-panel',
];
const results = new Map<string, Measure>();
for (const name of names) results.set(name, await measure(name));

console.table(
  names.map((name) => {
    const m = results.get(name) as Measure;
    return { fixture: name, bytes: m.raw, gzip: m.gzip };
  }),
);

const failures: string[] = [];
const get = (name: string): Measure => results.get(name) as Measure;

if (get('empty').raw >= 100) failures.push(`empty is ${get('empty').raw} bytes, expected < 100`);

const pn = get('panel-number').code;
if (!pn.includes('/*rg:number*/')) failures.push('panel-number lacks the /*rg:number*/ marker');
for (const kind of MARKERS) {
  if (kind !== 'number' && pn.includes(`/*rg:${kind}*/`)) {
    failures.push(`panel-number contains /*rg:${kind}*/`);
  }
}
if (pn.includes('share the path')) failures.push('panel-number contains the state functions');
for (const word of ['oklab', 'lrgb']) {
  if (pn.includes(word)) failures.push(`panel-number contains culori code (${word})`);
}
if (pn.includes('which nothing has')) failures.push('panel-number contains the sequence');
if (pn.includes('decodeAudioData')) failures.push('panel-number contains the audio code');
// audio() and playlist() each carry only their own elements and styles
const ap = get('audio-panel').code;
const pp = get('playlist-panel').code;
if (ap.includes('/*rg:playlist*/')) failures.push('audio-panel contains the playlist');
if (pp.includes('/*rg:audio*/')) failures.push('playlist-panel contains the audio section');
if (pp.includes('getUserMedia')) failures.push('playlist-panel contains the microphone');
for (const word of ['oklab', 'lrgb']) {
  if (get('sequence').code.includes(word)) {
    failures.push(`sequence contains culori code (${word})`);
  }
}

const extrasCost = get('extras').gzip - get('panel-number').gzip;
console.log(`fps and state cost over panel-number: ${extrasCost} B gzip (budget 3456)`);
console.log(
  `actions cost over panel-number: ${get('actions').gzip - get('panel-number').gzip} B gzip (no budget)`,
);
console.log(
  `search cost over panel-number: ${get('search').gzip - get('panel-number').gzip} B gzip (no budget)`,
);
// Guidelines only: printed, never failing the run.
console.log(`sequence core: ${get('sequence').gzip - get('empty').gzip} B gzip (guideline 2048)`);
console.log(
  `transport: ${get('transport').gzip - get('sequence-panel').gzip} B gzip (guideline 1536)`,
);
const audioCore = get('audio').gzip - get('empty').gzip;
console.log(`audio core: ${audioCore} B gzip (guideline 2048)`);
console.log(
  `music section: ${get('audio-panel').gzip - get('panel-number').gzip - audioCore} B gzip (guideline 2048)`,
);
console.log(
  `playlist: ${get('playlist-panel').gzip - get('panel-number').gzip - audioCore} B gzip (guideline 3072)`,
);
if (extrasCost > 3456) failures.push(`fps and state add ${extrasCost} B gzip, budget 3456`);
const BASIC_BUDGET = 7168;
if (get('basic').gzip > BASIC_BUDGET)
  failures.push(`basic is ${get('basic').gzip} B gzip, budget ${BASIC_BUDGET}`);
const colorCost = get('color-all').gzip - get('panel-only').gzip;
const COLOR_BUDGET = 13824;
console.log(`color cost over panel: ${colorCost} B gzip (budget ${COLOR_BUDGET})`);
if (colorCost > COLOR_BUDGET)
  failures.push(`color adds ${colorCost} B gzip, budget ${COLOR_BUDGET}`);

if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log('size: ok');
