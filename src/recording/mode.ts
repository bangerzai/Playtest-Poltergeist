/** True only when the query string has the parameter `mode` with the exact value `reviewer`. */
export function isReviewerMode(search: string): boolean {
  try {
    return new URLSearchParams(search).getAll('mode').includes('reviewer');
  } catch {
    return false;
  }
}

/**
 * True when the query string has `mode=judge` and not `mode=playtest`. Playtest takes precedence on mixed URLs,
 * so a blind playtest link can never open the judge entrance. A judge's own run is tagged `developer`.
 */
export function isJudgeMode(search: string): boolean {
  try {
    const modes = new URLSearchParams(search).getAll('mode');
    return modes.includes('judge') && !modes.includes('playtest');
  } catch {
    return false;
  }
}

/**
 * True only when the query string has the parameter `mode` with the exact value `playtest`.
 *
 * Precedence if both `mode=playtest` and `mode=reviewer` appear: playtest wins for entry gating
 * (the start screen is shown and Begin run starts the run) and the origin stays `human`.
 * The `developer` origin applies only when `mode=reviewer` is present without `mode=playtest`
 * (see `defaultOrigin` in recorder.ts).
 */
export function isPlaytestMode(search: string): boolean {
  try {
    return new URLSearchParams(search).getAll('mode').includes('playtest');
  } catch {
    return false;
  }
}
