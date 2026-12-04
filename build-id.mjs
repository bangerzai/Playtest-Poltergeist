import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Build identifier: package version plus short git commit, or a UTC timestamp when git is unavailable. */
export function computeBuildId() {
  let version = '0.0.0';
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
    if (typeof pkg.version === 'string' && pkg.version) version = pkg.version;
  } catch {
    // keep the default version
  }
  try {
    const hash = execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim();
    if (/^[0-9a-f]{4,40}$/.test(hash)) return `${version}+${hash}`;
  } catch {
    // not a git checkout, or git is missing
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13); // YYYYMMDDTHHMM
  return `${version}+${stamp}Z`;
}
