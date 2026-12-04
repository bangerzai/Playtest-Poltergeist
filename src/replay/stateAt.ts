import type { PresentationState, Recording } from '../recording/types';

/**
 * The saved Presentation_State for a tick. Pure: reads only the recording and the tick,
 * never re-simulates and keeps no state between calls (Req 8.5).
 */
export function stateAt(recording: Pick<Recording, 'ticks'>, tick: number): PresentationState {
  const state = recording.ticks[tick];
  if (state === undefined || state === null) {
    throw new RangeError(`no saved state for tick ${tick}`);
  }
  return state;
}
