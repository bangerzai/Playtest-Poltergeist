import { describe, expect, it } from 'vitest';
import {
  advance, DOORS, HZ, initial, inkActive, nearDoor, PILLARS, PLAYER_RADIUS, pointLit,
  scripted, SPOT_OFFSETS, visibility, WALK_BOUNDS, WALK_SPEED, ward, type Frame, type Layout,
} from '../../src/lantern/model';

function streaks(frames: Frame[], layout: Layout, match: ReturnType<typeof visibility>): number[][] {
  const result: number[][] = [];
  for (const f of frames) {
    if (visibility(f, layout) !== match) continue;
    const last = result.at(-1);
    if (last && last[1] === f.tick - 1) last[1] = f.tick;
    else result.push([f.tick, f.tick]);
  }
  return result;
}

describe('Midnight Archive flashlight and movement', () => {
  it('separates aim, range, occlusion and an inactive clock pulse', () => {
    const frame = scripted()[51];
    expect(visibility(frame, 'original')).toBe('blocked');
    expect(visibility(frame, 'remounted')).toBe('readable');
    for (const layout of ['original', 'remounted'] as const) {
      const p = ward(layout);
      for (const offset of SPOT_OFFSETS) {
        expect(pointLit(frame, { x: p.x + offset.x, y: p.y + offset.y })).toBe(layout === 'remounted');
      }
    }
    expect(visibility({ ...frame, aim: Math.PI / 2 }, 'original')).toBe('outside-beam');
    const distant = { ...frame, x: 60, y: 411 };
    const wardPos = ward('original');
    distant.aim = Math.atan2(wardPos.y - distant.y, wardPos.x - distant.x);
    expect(visibility(distant, 'original')).toBe('outside-beam');
    expect(visibility({ ...frame, tick: 110 }, 'remounted')).toBe('dormant');
    expect(pointLit({ ...frame, tick: 110 }, ward('remounted'))).toBe(true);
    expect(inkActive(12 + 5 * HZ)).toBe(true);
  });

  it('reconstructs the broken window and the longer remounted window from the same walk', () => {
    const frames = scripted();
    expect(scripted()).toEqual(frames);
    expect(streaks(frames, 'original', 'readable')).toEqual([[12, 23], [77, 101]]);
    expect(streaks(frames, 'original', 'blocked')).toEqual([[40, 62]]);
    expect(streaks(frames, 'original', 'partial')).toEqual([[24, 39], [63, 76]]);
    expect(streaks(frames, 'remounted', 'readable')).toEqual([[28, 101]]);
    expect(nearDoor(frames.at(-1)!)).toBe('raven');
  });

  it('preserves the original clue and accepts either whole copy on the paired wall', () => {
    const frames = scripted();
    expect(streaks(frames, 'paired', 'readable')).toEqual([[12, 23], [28, 101]]);
    expect(streaks(frames, 'paired', 'blocked')).toEqual([]);
    // Both drawings are fragments here; the player still cannot see a complete moth.
    for (const layout of ['original', 'remounted', 'paired'] as const) {
      expect(visibility(frames[24], layout)).toBe('partial');
    }
    // Looking only at the original bay should still reveal the clue in the revised level.
    const westOnly = { ...frames[40], x: 400, y: 130, aim: -Math.PI / 2 };
    expect(visibility(westOnly, 'remounted')).toBe('outside-beam');
    expect(visibility(westOnly, 'paired')).toBe('readable');
    expect(visibility({ ...westOnly, tick: 110 }, 'paired')).toBe('dormant');
  });

  it('casts against finite sightlines and keeps the player outside stone', () => {
    const pillar = PILLARS[1];
    let f = { ...initial(), x: pillar.x, y: pillar.y + 59, aim: -Math.PI / 2 };
    expect(pointLit(f, { x: pillar.x, y: pillar.y + 35 })).toBe(true);
    expect(pointLit(f, { x: pillar.x, y: pillar.y - 35 })).toBe(false);
    for (let i = 0; i < 80; i++) f = advance(f, { dx: 0, dy: -1 });
    expect(f.y - pillar.y).toBeGreaterThanOrEqual(pillar.r + PLAYER_RADIUS);
    expect(f.y - pillar.y).toBeLessThan(pillar.r + PLAYER_RADIUS + WALK_SPEED);
    const corner = { ...initial(), x: WALK_BOUNDS.left, y: WALK_BOUNDS.bottom };
    expect(advance(corner, { dx: -1, dy: 1 })).toMatchObject({ x: corner.x, y: corner.y });
  });

  it('keeps aim independent of movement and permits either door', () => {
    const f = initial();
    const moved = advance(f, { dx: 1, dy: 1 });
    expect(moved.aim).toBeCloseTo(f.aim);
    expect(Math.hypot(moved.x - f.x, moved.y - f.y)).toBeCloseTo(WALK_SPEED);
    const turned = advance(f, { dx: 0, dy: 0, turn: 1 });
    expect(turned).toMatchObject({ x: f.x, y: f.y });
    expect(turned.aim).toBeGreaterThan(f.aim);
    expect(advance(f, { dx: 0, dy: 0, turn: -1, aim: 0.3 }).aim).toBeCloseTo(0.3);
    expect(nearDoor(f)).toBe(null);
    for (const d of DOORS) expect(nearDoor({ ...f, x: d.x - 20, y: d.y })).toBe(d.sign);
  });
});
