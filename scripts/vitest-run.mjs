// Runs Vitest with its arguments from the project root, spelled with an uppercase Windows drive letter.
// Why: a process started in "c:\..." (lowercase, as the Kiro IDE save hook starts it) makes Vitest load its runner
// and the test files' "vitest" import under two spellings of one path, so every suite fails with
// "Vitest failed to find the current suite" and 0 tests. Elsewhere (macOS, Linux, uppercase drive) nothing changes.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const upperDrive = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());
const root = upperDrive(dirname(dirname(fileURLToPath(import.meta.url))));
const cli = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
if (r.error) {
  console.error(`Could not start Vitest: ${r.error.message}`);
  process.exit(1);
}
process.exit(r.status ?? 1);
