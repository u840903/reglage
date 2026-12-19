// Dependency-direction check for src/.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const SPECIFIER =
  /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const failures: string[] = [];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full);
    return entry.name.endsWith('.ts') ? [full] : [];
  });
}

const rel = (file: string): string => path.relative(root, file);

for (const file of files(path.join(src, 'core'))) {
  const code = readFileSync(file, 'utf8');
  for (const match of code.matchAll(SPECIFIER)) {
    const spec = match[1] ?? match[2] ?? '';
    if (!spec.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), spec);
    for (const banned of ['controls', 'color']) {
      const dir = path.join(src, banned);
      if (target === dir || target.startsWith(`${dir}${path.sep}`)) {
        failures.push(`${rel(file)} imports ${spec} (core must not import from src/${banned}/)`);
      }
    }
  }
}

// vippa/live reaches sounds only through SoundPort, so a piece without sound bundles no audio code.
for (const file of files(path.join(src, 'live'))) {
  const code = readFileSync(file, 'utf8');
  for (const match of code.matchAll(SPECIFIER)) {
    const spec = match[1] ?? match[2] ?? '';
    const target = path.resolve(path.dirname(file), spec);
    const dir = path.join(src, 'audio');
    if (target === dir || target.startsWith(`${dir}${path.sep}`)) {
      failures.push(`${rel(file)} imports ${spec} (live must not import from src/audio/)`);
    }
  }
}

for (const entry of ['index.ts', 'color.ts', 'icon.ts', 'live.ts', 'audio.ts']) {
  const file = path.join(src, entry);
  const code = readFileSync(file, 'utf8');
  const withoutBlockComments = code.replace(/\/\*[\s\S]*?\*\//g, '');
  let statement = '';
  for (const line of withoutBlockComments.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('//')) continue;
    if (statement === '' && !trimmed.startsWith('export')) {
      failures.push(`${rel(file)}: line does not start with export: ${trimmed}`);
    }
    statement += `${trimmed} `;
    if (trimmed.endsWith(';')) {
      if (/\b(setInternals|internals)\b/.test(statement)) {
        failures.push(`${rel(file)} re-exports internals: ${statement.trim()}`);
      }
      statement = '';
    }
  }
}

if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log('boundaries: ok');
