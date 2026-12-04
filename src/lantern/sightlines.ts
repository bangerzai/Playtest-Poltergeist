import { visibility, type Frame, type Layout } from './model';

export type SignEdit = Exclude<Layout, 'original'>;
export interface Interval { first: number; last: number; count: number }

function interval(): Interval { return { first: 0, last: -1, count: 0 }; }

/** Longest uninterrupted span satisfying each condition; ties keep the earliest span. */
export function measureSightlines(frames: readonly Frame[], edit: SignEdit) {
  const longest = { original: interval(), edited: interval(), lost: interval(), restored: interval(), gained: interval() };
  type Metric = keyof typeof longest;
  const streak: Record<Metric, number> = { original: 0, edited: 0, lost: 0, restored: 0, gained: 0 };
  function record(key: Metric, hits: boolean, tick: number): void {
    streak[key] = hits ? streak[key] + 1 : 0;
    if (streak[key] > longest[key].count) {
      longest[key] = { first: tick - streak[key] + 1, last: tick, count: streak[key] };
    }
  }
  for (const frame of frames) {
    const old = visibility(frame, 'original');
    const fresh = visibility(frame, edit);
    const before = old === 'readable', after = fresh === 'readable';
    record('original', before, frame.tick);
    record('edited', after, frame.tick);
    record('lost', before && !after, frame.tick);
    record('restored', old === 'blocked' && after, frame.tick);
    record('gained', !before && after, frame.tick);
  }
  return longest;
}

export type Sightlines = ReturnType<typeof measureSightlines>;
export const middle = (span: Interval): number => Math.floor((span.first + span.last) / 2);
