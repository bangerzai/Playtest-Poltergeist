import { describe, expect, it } from 'vitest';
import { classifyKey } from '../../src/render/classify';
import type { PresentationState } from '../../src/render/presentation';
import { cameraX, roomA } from '../../src/sim/room';

function state(x: number, doorOpen: number, keyCollected = false): PresentationState {
  return {
    tick: 0,
    position: { x, y: roomA.vantagePoint.y },
    facing: 'right',
    camera: { x: cameraX(roomA, x), y: 0 },
    door: { open: doorOpen },
    keyCollected,
    keyDrawingState: null,
  };
}

describe('classifyKey', () => {
  const vx = roomA.vantagePoint.x;

  it('is fully drawn at the vantage point with the door closed', () => {
    expect(classifyKey(state(vx, 0), roomA)).toBe('fully drawn');
  });

  it('is fully covered at the vantage point with the door open', () => {
    expect(classifyKey(state(vx, roomA.doorSwingTicks), roomA)).toBe('fully covered');
  });

  it('is partly drawn when the viewport edge cuts the key', () => {
    // camera x = 450: key spans screen x -10..14
    expect(classifyKey(state(770, 0), roomA)).toBe('partly drawn');
  });

  it('is outside the viewport when the camera has scrolled past the key', () => {
    expect(classifyKey(state(800, 0), roomA)).toBe('outside the viewport');
  });

  it('returns null once the key is collected', () => {
    expect(classifyKey(state(vx, 0, true), roomA)).toBeNull();
  });
});
