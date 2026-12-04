import { describe, expect, it } from 'vitest';
import { classifyKey } from '../../src/render/classify';
import { classifyKeyV2Commands } from '../../src/render/classifyV2';
import type { PresentationState } from '../../src/render/presentation';
import { buildScene, type DrawCommand } from '../../src/render/scene';
import { cameraX, doorLeafRect, roomA } from '../../src/sim/room';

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

const vx = roomA.vantagePoint.x;
const steps = Array.from({ length: roomA.doorSwingTicks + 1 }, (_, i) => i);

describe('version 2 scene', () => {
  it('has no text commands and is deterministic', () => {
    for (const x of [vx, 640, 1100]) {
      const a = buildScene(state(x, 3), roomA, 2);
      expect(a.some((c) => c.kind === 'text')).toBe(false);
      expect(buildScene(state(x, 3), roomA, 2)).toEqual(a);
    }
  });

  it('keeps every key shape inside the key rect', () => {
    const ps = state(vx, 0);
    const kx = roomA.key.x - ps.camera.x;
    const ky = roomA.key.y - ps.camera.y;
    const keyCmds = buildScene(ps, roomA, 2).filter((c) => c.kind !== 'text' && c.id === 'key');
    expect(keyCmds.length).toBeGreaterThanOrEqual(3);
    for (const c of keyCmds) {
      const [x0, y0, x1, y1] =
        c.kind === 'circle'
          ? [c.cx - c.r, c.cy - c.r, c.cx + c.r, c.cy + c.r]
          : c.kind === 'rect'
            ? [c.x, c.y, c.x + c.w, c.y + c.h]
            : [0, 0, 0, 0];
      expect(x0).toBeGreaterThanOrEqual(kx);
      expect(y0).toBeGreaterThanOrEqual(ky);
      expect(x1).toBeLessThanOrEqual(kx + roomA.key.w);
      expect(y1).toBeLessThanOrEqual(ky + roomA.key.h);
    }
  });

  it('draws the leaf rect exactly like version 1 and keeps extra leaf commands inside it', () => {
    for (const open of steps) {
      const ps = state(vx, open);
      const v1 = buildScene(ps, roomA, 1).find((c) => c.kind === 'rect' && c.id === 'door-leaf');
      const leafCmds = buildScene(ps, roomA, 2).filter((c) => c.kind === 'rect' && c.id === 'door-leaf');
      if (v1?.kind !== 'rect' || leafCmds[0].kind !== 'rect') throw new Error('missing leaf');
      const [first, ...rest] = leafCmds;
      if (first.kind !== 'rect') throw new Error('unreachable');
      expect([first.x, first.y, first.w, first.h]).toEqual([v1.x, v1.y, v1.w, v1.h]);
      expect(v1.x + ps.camera.x).toBe(doorLeafRect(roomA, open).x);
      for (const c of rest) {
        if (c.kind !== 'rect') throw new Error('unreachable');
        expect(c.x).toBeGreaterThanOrEqual(v1.x);
        expect(c.y).toBeGreaterThanOrEqual(v1.y);
        expect(c.x + c.w).toBeLessThanOrEqual(v1.x + v1.w);
        expect(c.y + c.h).toBeLessThanOrEqual(v1.y + v1.h);
      }
    }
  });

  it('draws the player and key before the leaf', () => {
    const cmds = buildScene(state(vx, 0), roomA, 2);
    const idx = (id: string): number => cmds.findIndex((c) => c.kind !== 'text' && c.id === id);
    const last = (id: string): number => cmds.map((c) => c.kind !== 'text' && c.id === id).lastIndexOf(true);
    expect(last('player')).toBeLessThan(idx('key'));
    expect(last('key-hole')).toBeLessThan(idx('door-leaf'));
  });
});

describe('classifyKey version 2', () => {
  it('is fully drawn closed and fully covered open at the vantage point, matching version 1', () => {
    expect(classifyKey(state(vx, 0), roomA, 2)).toBe('fully drawn');
    expect(classifyKey(state(vx, roomA.doorSwingTicks), roomA, 2)).toBe('fully covered');
    for (const open of steps) {
      const ps = state(vx, open);
      // Report-only: record poses where the two labels differ.
      const v1 = classifyKey(ps, roomA, 1);
      const v2 = classifyKey(ps, roomA, 2);
      if (v1 !== v2) console.info(`v1/v2 label differ at open=${open}: ${v1} vs ${v2}`);
    }
  });

  it('handles viewport clipping and collection', () => {
    expect(classifyKey(state(770, 0), roomA, 2)).toBe('partly drawn');
    expect(classifyKey(state(800, 0), roomA, 2)).toBe('outside the viewport');
    expect(classifyKey(state(vx, 0, true), roomA, 2)).toBeNull();
  });

  // No swing step covers only an empty corner of the key box (the leaf's left edge is at x=452 at
  // step 9 and already cuts the bow), so the occluder is posed through the classifier's command-list function.
  const base = (): DrawCommand[] =>
    buildScene(state(vx, 0), roomA, 2).filter((c) => !(c.kind !== 'text' && c.id === 'door-leaf'));
  const occluder = (x: number, y: number, w: number, h: number): DrawCommand => ({
    kind: 'rect',
    id: 'door-leaf',
    x,
    y,
    w,
    h,
    fill: '#000',
  });
  const { key } = roomA;

  it('uses the silhouette: covering only empty space below the teeth stays fully drawn', () => {
    const cmds = [...base(), occluder(key.x - 10, key.y + 19, 50, 5)]; // rows below the lowest tooth, inside the key box
    expect(classifyKeyV2Commands(cmds, 640, 360)).toBe('fully drawn');
  });

  it('uses the silhouette: covering only the bow hole stays fully drawn', () => {
    const cmds = [...base(), occluder(key.x + 5, key.y + 7, 4, 4)];
    expect(classifyKeyV2Commands(cmds, 640, 360)).toBe('fully drawn');
  });

  it('reports partly drawn once the occluder touches a silhouette pixel', () => {
    const cmds = [...base(), occluder(key.x + 21, key.y + 15, 3, 1)]; // lowest row of the right tooth
    expect(classifyKeyV2Commands(cmds, 640, 360)).toBe('partly drawn');
  });
});
