// Save-hook wrapper for "Capture check on save": runs the capture tests through scripts/vitest-run.mjs (which
// restarts Vitest from the project root with an uppercase Windows drive letter, because the Kiro IDE starts hooks
// in "c:\..." and Vitest then finds no suites), passes its output through, and keeps a short outcome record in
// .kiro/hooks/capture-check.last.txt (times, exit status, drive-letter case, test files, first output lines).
// Sibling of scripts/replay-check-diag.mjs. It records no environment variables, credentials or user paths.
//
// Test files: every tests/capture/*.test.ts (the recorder-checks property and regression tests) and every
// tests/replay/capture-*.test.ts (the example tests for the recorder and the capture screen), listed at run time
// so a new file in either place is picked up without editing this script.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const list = (dir, keep) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir))
        .filter(keep)
        .sort()
        .map((name) => `${dir}/${name}`)
    : [];
const files = [
  ...list('tests/capture', (n) => n.endsWith('.test.ts')),
  ...list('tests/replay', (n) => n.startsWith('capture-') && n.endsWith('.test.ts')),
];

const started = new Date().toISOString();
const t0 = Date.now();
const r = files.length
  ? spawnSync(process.execPath, [join(root, 'scripts', 'vitest-run.mjs'), '--run', ...files], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 55000,
    })
  : { status: 1, signal: null, error: null, stdout: '', stderr: 'No capture test files were found.\n' };
const seconds = ((Date.now() - t0) / 1000).toFixed(1);
const clip = (s) => (s ?? '').split('\n').slice(0, 40).join('\n').slice(0, 4000);
// Vitest prints its summary last; keep it even when the first lines are taken up by failures.
const tail = (s) => (s ?? '').split('\n').slice(-12).join('\n').slice(-1500);
const drive = /^([A-Za-z]):/.exec(process.cwd())?.[1];
const report = [
  `started: ${started}`,
  `finished: ${new Date().toISOString()}`,
  `duration: ${seconds}s (limit 55s)`,
  `exit status: ${r.status} signal: ${r.signal ?? 'none'} spawn error: ${r.error ? r.error.code ?? r.error.message : 'none'}`,
  `node: ${process.version}`,
  `hook working-directory drive letter: ${drive ? (drive === drive.toLowerCase() ? 'lowercase' : 'uppercase') : 'none'}`,
  `test files (${files.length}): ${files.join(' ')}`,
  '--- stdout (first lines) ---',
  clip(r.stdout),
  '--- stdout (last lines) ---',
  tail(r.stdout),
  '--- stderr (first lines) ---',
  clip(r.stderr),
].join('\n');
writeFileSync(join(root, '.kiro', 'hooks', 'capture-check.last.txt'), `${report}\n`);
process.stdout.write(`${r.stdout ?? ''}${r.stderr ?? ''}`);
process.exit(r.status ?? 1);
