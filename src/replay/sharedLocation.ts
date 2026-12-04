import type { Recording } from '../recording/types';
import type { KeyDrawingState } from '../render/presentation';

export interface SharedLocation {
  tickA: number;
  tickB: number;
  position: { x: number; y: number };
  stateA: KeyDrawingState;
  stateB: KeyDrawingState;
}

export type SharedLocationResult =
  | { found: true; location: SharedLocation }
  | { found: false; reason: string };

export const NO_SHARED_LOCATION_REASON =
  'I found no spot where one run drew the key fully and the other had it fully covered';

const DRAWN: KeyDrawingState = 'fully drawn';
const COVERED: KeyDrawingState = 'fully covered';

/** Per position: ticks (ascending) where the key is uncollected and fully drawn / fully covered. */
function index(rec: Recording): Map<string, { drawn: number[]; covered: number[] }> {
  const map = new Map<string, { drawn: number[]; covered: number[] }>();
  for (const s of rec.ticks) {
    if (s.keyCollected || s.keyDrawingState === null) continue;
    if (s.keyDrawingState !== DRAWN && s.keyDrawingState !== COVERED) continue;
    const k = `${s.position.x},${s.position.y}`;
    let e = map.get(k);
    if (!e) map.set(k, (e = { drawn: [], covered: [] }));
    (s.keyDrawingState === DRAWN ? e.drawn : e.covered).push(s.tick);
  }
  return map;
}

/**
 * Lowest-tickA, then lowest-tickB pair with the same world position, key uncollected in both,
 * one stored state `fully drawn` and the other `fully covered`. Pure; positions come from the
 * stored presentation states.
 */
export function findSharedLocationDetailed(a: Recording, b: Recording): SharedLocationResult {
  const ia = index(a);
  const ib = index(b);
  const h: { best: SharedLocation | null } = { best: null };
  const consider = (tickA: number, tickB: number, key: string, stateA: KeyDrawingState, stateB: KeyDrawingState): void => {
    const best = h.best;
    if (best && (tickA > best.tickA || (tickA === best.tickA && tickB >= best.tickB))) return;
    const [x, y] = key.split(',').map(Number) as [number, number];
    h.best = { tickA, tickB, position: { x, y }, stateA, stateB };
  };
  for (const [key, ea] of ia) {
    const eb = ib.get(key);
    if (!eb) continue;
    // Lists are ascending, so the first element is the minimum.
    if (ea.drawn.length && eb.covered.length) consider(ea.drawn[0]!, eb.covered[0]!, key, DRAWN, COVERED);
    if (ea.covered.length && eb.drawn.length) consider(ea.covered[0]!, eb.drawn[0]!, key, COVERED, DRAWN);
  }
  return h.best ? { found: true, location: h.best } : { found: false, reason: NO_SHARED_LOCATION_REASON };
}

export function findSharedLocation(a: Recording, b: Recording): SharedLocation | null {
  const r = findSharedLocationDetailed(a, b);
  return r.found ? r.location : null;
}
