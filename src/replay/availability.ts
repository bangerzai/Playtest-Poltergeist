import { playbackUnavailableMessage } from '../recording/store';
import type { Recording } from '../recording/types';

export type Availability =
  | { available: true }
  | { available: false; reason: 'revision' | 'gap'; message: string; missingTick?: number };

/** Lowest tick in 0..length-1 with no saved state, or null when none is missing. */
export function firstMissingTick(recording: Pick<Recording, 'ticks'>): number | null {
  const ticks = recording.ticks;
  if (ticks.length === 0) return 0;
  for (let i = 0; i < ticks.length; i++) {
    const s = ticks[i];
    if (s === undefined || s === null || s.tick !== i) return i;
  }
  return null;
}

/** Req 10: the revision check comes first, then the tick-gap check. */
export function checkAvailability(recording: Pick<Recording, 'roomRevision' | 'ticks'>): Availability {
  const revisionMessage = playbackUnavailableMessage(recording);
  if (revisionMessage) {
    return {
      available: false,
      reason: 'revision',
      message: revisionMessage,
    };
  }
  const missing = firstMissingTick(recording);
  if (missing !== null) {
    return {
      available: false,
      reason: 'gap',
      missingTick: missing,
      message: `I can’t play this run. The first missing frame is tick ${missing}. Pick a complete recording.`,
    };
  }
  return { available: true };
}
