import { cameraX, type RoomRevision } from '../sim/room';
import type { Facing, SimState } from '../sim/step';

export type KeyDrawingState = 'fully drawn' | 'partly drawn' | 'fully covered' | 'outside the viewport';

export interface DoorState {
  /** 0 = closed ... doorSwingTicks = open. */
  open: number;
}

/** The displayed state saved at every tick. Replay reads it and never re-simulates. */
export interface PresentationState {
  tick: number;
  position: { x: number; y: number };
  facing: Facing;
  camera: { x: number; y: number };
  door: DoorState;
  keyCollected: boolean;
  /** null if and only if keyCollected. */
  keyDrawingState: KeyDrawingState | null;
}

/**
 * Build the presentation state for a simulation state. The key drawing state comes from
 * classifyKey (task 3.2) while the key is uncollected, and is always null once collected.
 */
export function toPresentationState(
  sim: SimState,
  room: RoomRevision,
  keyDrawingState: KeyDrawingState | null,
): PresentationState {
  return {
    tick: sim.tick,
    position: { x: sim.position.x, y: sim.position.y },
    facing: sim.facing,
    camera: { x: cameraX(room, sim.position.x), y: 0 },
    door: { open: sim.door },
    keyCollected: sim.keyCollected,
    keyDrawingState: sim.keyCollected ? null : keyDrawingState,
  };
}
