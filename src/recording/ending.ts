import type { Recording } from './types';

export type EndingKind = 'exit' | 'time-limit' | 'early' | 'unknown';

type EventsOnly = Pick<Recording, 'events'>;

/**
 * How a run ended, from its events alone. Works for any recording, including ones made before
 * `time_limit_reached` existed. `unknown` means no ending event was recorded.
 */
export function endingKind(rec: EventsOnly): EndingKind {
  const has = (name: string): boolean => rec.events.some((e) => e.name === name);
  if (has('exit_reached')) return 'exit';
  if (has('time_limit_reached')) return 'time-limit';
  if (has('run_ended')) return 'early';
  return 'unknown';
}

/** Plain-text ending. A time limit never reads as success. `unknown` makes no claim about the ending. */
export function endingText(rec: EventsOnly): string {
  switch (endingKind(rec)) {
    case 'exit':
      return 'Exit reached with the key';
    case 'early':
      return 'Ended early by the player';
    case 'time-limit':
      return rec.events.some((e) => e.name === 'key_collected')
        ? 'Time limit reached (2:00); the key was collected but the exit was not reached'
        : 'Time limit reached (2:00); the key was not collected';
    default:
      return 'Ended';
  }
}
