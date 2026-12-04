import { describe, expect, it } from 'vitest';
import type { FramesCapture, ReportRect, ReportTrack } from '../../src/capture/format';
import { verdictAt } from '../../src/capture/reported';

/**
 * Feature: recorder-checks, regressions for Property 14 (task 4.3).
 * **Validates: Requirements 4.4**
 *
 * Scripted fixtures, not playtests: one world camera at t=0 and one tracked rectangle that sticks out of it by a
 * sliver, so that at most 0.1% of it lies outside the recorded view.
 */
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const camera: ReportRect = { x: 0, y: 0, width: 1000, height: 1000 };
const capture: FramesCapture = {
  format: 'poltergeist-capture', version: 1, game: 'verdict-fixture', build: 'scripted',
  startedAt: '2026-12-04T00:00:00.000Z', size: { width: 480, height: 270 }, fps: 4,
  frames: [{ t: 0, image: JPEG }], inputs: [], marks: [], camera: [{ t: 0, ...camera }],
};
const thing = (rect: ReportRect, covered?: number, space: 'world' | 'screen' = 'world'): ReportTrack => ({
  name: 'sign', space, samples: [{ t: 0, ...rect, ...(covered !== undefined && { covered }) }],
});

describe('verdict regressions (scripted fixtures)', () => {
  it('does not call a rectangle 0.05% outside the camera with cover 0 fully drawn', () => {
    // 0.5 of 1000 units sticks out on the left: 99.95% of it is inside the recorded view.
    const v = verdictAt(capture, thing({ x: -0.5, y: 0, width: 1000, height: 1000 }, 0), 0);
    expect(v.onScreen).toBe(0.9995);
    expect(v.state).toBe('partly drawn');
    expect(v.text).toContain('left of the screen');
  });

  it('does not call a screen rectangle 0.1% below the screen with cover 0 fully drawn', () => {
    const v = verdictAt(capture, thing({ x: 0, y: 0.001, width: 1, height: 1 }, 0, 'screen'), 0);
    expect(v.onScreen).toBeLessThan(1);
    expect(v.state).toBe('partly drawn');
    expect(v.text).toContain('below the screen');
  });

  it('agrees with the cover-not-reported wording for the same sliver', () => {
    // Without cover the same rectangle is already "partly inside the view"; cover 0 must not upgrade it.
    const rect = { x: -0.5, y: 0, width: 1000, height: 1000 };
    expect(verdictAt(capture, thing(rect), 0).state).toBe('partly inside the view');
    expect(verdictAt(capture, thing(rect, 0), 0).state).not.toBe('fully drawn');
  });

  it('keeps the 0.1% cover tolerance for a rectangle wholly inside the camera', () => {
    const rect = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(verdictAt(capture, thing(rect, 0), 0).state).toBe('fully drawn');
    expect(verdictAt(capture, thing(rect, 5e-324), 0).state).toBe('fully drawn');
    expect(verdictAt(capture, thing(rect, 0.001), 0).state).toBe('fully drawn');
    expect(verdictAt(capture, thing(rect, 0.0011), 0).state).toBe('partly drawn');
  });
});
