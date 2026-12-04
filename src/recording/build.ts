/** The build identifier injected at build time, or "dev" when none was injected. */
export function getBuildId(): string {
  try {
    if (typeof __BUILD_ID__ === 'string' && __BUILD_ID__ !== '') return __BUILD_ID__;
  } catch {
    // the constant is not defined in this environment
  }
  return 'dev';
}
