// Save-hook wrapper: runs `node --run test:replay:quick`, passes its output through, and keeps a short outcome
// record in .kiro/hooks/replay-check.last.txt (times, exit status, drive-letter case, first output lines).
// It records no environment variables, credentials or user paths.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const started = new Date().toISOString();
const r = spawnSync(process.execPath, ['--run', 'test:replay:quick'], {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
  timeout: 55000,
});
const clip = (s) => (s ?? '').split('\n').slice(0, 40).join('\n').slice(0, 4000);
const drive = /^([A-Za-z]):/.exec(process.cwd())?.[1];
const report = [
  `started: ${started}`,
  `finished: ${new Date().toISOString()}`,
  `exit status: ${r.status} signal: ${r.signal ?? 'none'} spawn error: ${r.error ? r.error.code ?? r.error.message : 'none'}`,
  `node: ${process.version}`,
  `hook working-directory drive letter: ${drive ? (drive === drive.toLowerCase() ? 'lowercase' : 'uppercase') : 'none'}`,
  '--- stdout (first lines) ---',
  clip(r.stdout),
  '--- stderr (first lines) ---',
  clip(r.stderr),
].join('\n');
writeFileSync(join(root, '.kiro', 'hooks', 'replay-check.last.txt'), `${report}\n`);
process.stdout.write(`${r.stdout ?? ''}${r.stderr ?? ''}`);
process.exit(r.status ?? 1);
