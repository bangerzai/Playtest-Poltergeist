import type { Recording } from '../recording/types';
import { resolvePresentationVersion } from '../render/version';

/**
 * True when two recordings replay identically: the same replay context (room revision, viewport, tick rate and the
 * effective renderer version) and exactly the same saved ticks and events. Run ID, label, origin and build are
 * ignored, so two stored copies of one file match whatever IDs they were given. An exact field-by-field
 * comparison, not a hash, so "identical" is never a probabilistic claim. Says nothing about who played.
 */
export function sameReplayData(a: Recording, b: Recording): boolean {
  if (a === b) return true;
  if (a.roomRevision !== b.roomRevision || a.tickRate !== b.tickRate) return false;
  if (a.viewport.width !== b.viewport.width || a.viewport.height !== b.viewport.height) return false;
  if (resolvePresentationVersion(a) !== resolvePresentationVersion(b)) return false;
  if (a.ticks.length !== b.ticks.length || a.events.length !== b.events.length) return false;
  for (let i = 0; i < a.ticks.length; i++) {
    const p = a.ticks[i];
    const q = b.ticks[i];
    if (
      p.tick !== q.tick ||
      p.position.x !== q.position.x ||
      p.position.y !== q.position.y ||
      p.facing !== q.facing ||
      p.camera.x !== q.camera.x ||
      p.camera.y !== q.camera.y ||
      p.door.open !== q.door.open ||
      p.keyCollected !== q.keyCollected ||
      p.keyDrawingState !== q.keyDrawingState
    ) {
      return false;
    }
  }
  for (let i = 0; i < a.events.length; i++) {
    const e = a.events[i];
    const f = b.events[i];
    if (e.name !== f.name || e.tick !== f.tick || e.seq !== f.seq) return false;
  }
  return true;
}
