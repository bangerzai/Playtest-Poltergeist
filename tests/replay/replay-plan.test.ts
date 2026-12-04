import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildReplayPlan } from '../../tools/poltergeist-recorder/replay-plan.mjs';
import type { CaptureInput } from '../../src/capture/format';
import { captureLength } from '../../src/capture/timeline';
import { arbitraryCapture } from './capture-arbitrary';
import { makeCapture } from './capture-fixture';

// Unit tests for the replay plan. Property tests (task 1.3) go in their own describe block below.

const withInputs = (inputs: CaptureInput[], lengthMs = 2000) => makeCapture({ inputs, lengthMs });

describe('replay plan', () => {
  it('orders actions by time and keeps the recorded order of inputs that share a time', () => {
    const plan = buildReplayPlan(withInputs([
      { t: 500, kind: 'keydown', key: 'a' },
      { t: 100, kind: 'pointerdown', x: 0.1, y: 0.2 },
      { t: 500, kind: 'keyup', key: 'a' },
      { t: 500, kind: 'pointermove', x: 0.5, y: 0.5 },
      { t: 500, kind: 'pointerup', x: 0.5, y: 0.5 },
    ]));
    expect(plan.actions).toEqual([
      { t: 100, kind: 'pointerdown', x: 0.1, y: 0.2 },
      { t: 500, kind: 'keydown', key: 'a' },
      { t: 500, kind: 'keyup', key: 'a' },
      { t: 500, kind: 'pointermove', x: 0.5, y: 0.5 },
      { t: 500, kind: 'pointerup', x: 0.5, y: 0.5 },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it('releases each key and the pointer button still held at the end once, after every other action', () => {
    const plan = buildReplayPlan(withInputs([
      { t: 100, kind: 'keydown', key: 'ArrowRight' },
      { t: 150, kind: 'keydown', key: 'ArrowRight' }, // auto-repeat
      { t: 200, kind: 'keydown', key: ' ' },
      { t: 300, kind: 'keyup', key: ' ' },
      { t: 400, kind: 'pointerdown', x: 0.2, y: 0.6 },
      { t: 450, kind: 'pointermove', x: 0.3, y: 0.4 },
    ]), 250);
    expect(plan.lastInputTime).toBe(450);
    expect(plan.endTime).toBe(700);
    const releases = plan.actions.filter(action => action.release);
    expect(releases).toEqual([
      { t: 700, kind: 'keyup', key: 'ArrowRight', release: true },
      { t: 700, kind: 'pointerup', x: 0.3, y: 0.4, release: true },
    ]);
    expect(plan.actions.slice(-2)).toEqual(releases);
    expect(plan.actions).toHaveLength(8);
  });

  it('adds no release when every key and button was let go', () => {
    const plan = buildReplayPlan(withInputs([
      { t: 100, kind: 'keydown', key: 'x' },
      { t: 200, kind: 'pointerdown', x: 0.5, y: 0.5 },
      { t: 300, kind: 'pointerup', x: 0.5, y: 0.5 },
      { t: 400, kind: 'keyup', key: 'x' },
    ]));
    expect(plan.actions.some(action => action.release)).toBe(false);
  });

  it('keeps pointer positions exactly as recorded', () => {
    const points = [[0.123456789, 0.987654321], [1 / 3, 2 / 3], [0, 1], [0.000001, 0.999999]];
    const plan = buildReplayPlan(withInputs(points.map(([x, y], i) => ({ t: i * 100, kind: 'pointermove', x, y }))));
    expect(plan.actions.map(action => [action.x, action.y])).toEqual(points);
  });

  it('returns an empty plan with last input time 0 and the capture length as end time when there are no inputs', () => {
    expect(buildReplayPlan(withInputs([], 2000))).toEqual({ actions: [], lastInputTime: 0, endTime: 2000, skipped: [] });
  });

  it('includes inputs recorded after the last frame and never ends before them', () => {
    const inputs: CaptureInput[] = [
      { t: 900, kind: 'keydown', key: 'z' },
      { t: 1200, kind: 'keyup', key: 'z' },
      { t: 1500, kind: 'pointerdown', x: 0.4, y: 0.4 },
    ];
    const capture = withInputs(inputs, 1000); // last frame at 1000 ms
    const plan = buildReplayPlan(capture);
    expect(plan.actions.filter(action => !action.release).map(action => action.t)).toEqual([900, 1200, 1500]);
    expect(plan.lastInputTime).toBe(1500);
    expect(plan.endTime).toBeGreaterThanOrEqual(1500);
    expect(plan.actions.at(-1)).toEqual({ t: plan.endTime, kind: 'pointerup', x: 0.4, y: 0.4, release: true });
    expect(buildReplayPlan(capture, 0).endTime).toBe(1500);
  });

  it('ends at the last input plus the settle time when one is given', () => {
    const plan = buildReplayPlan(withInputs([{ t: 300, kind: 'keydown', key: 'a' }, { t: 400, kind: 'keyup', key: 'a' }], 5000), 600);
    expect(plan.endTime).toBe(1000);
  });

  it('lists a key input without a key and a pointer input with no position yet as skipped', () => {
    const plan = buildReplayPlan(withInputs([
      { t: 50, kind: 'keydown' },
      { t: 60, kind: 'pointermove' },
      { t: 100, kind: 'pointerdown', x: 0.25, y: 0.75 },
      { t: 120, kind: 'pointerup' },
    ]));
    expect(plan.skipped).toEqual([
      { index: 0, t: 50, kind: 'keydown', reason: 'key input has no key' },
      { index: 1, t: 60, kind: 'pointermove', reason: 'pointer input has no position and no earlier pointer position exists' },
    ]);
    // A pointer input with no position after an earlier one reuses that position.
    expect(plan.actions).toEqual([
      { t: 100, kind: 'pointerdown', x: 0.25, y: 0.75 },
      { t: 120, kind: 'pointerup', x: 0.25, y: 0.75 },
    ]);
  });

  it.each([-1, Number.NaN])('throws a RangeError naming settleMs for %s', settle => {
    const capture = withInputs([{ t: 100, kind: 'keydown', key: 'a' }]);
    expect(() => buildReplayPlan(capture, settle)).toThrow(RangeError);
    expect(() => buildReplayPlan(capture, settle)).toThrow(/settleMs/);
  });
});

describe('replay plan properties', () => {
  const settle = fc.option(fc.double({ min: 0, max: 100_000, noNaN: true }), { nil: undefined });
  const real = (plan: ReturnType<typeof buildReplayPlan>) => plan.actions.filter(action => !action.release);

  /** Keys held after applying actions in order: a keydown holds a key, a keyup lets it go (auto-repeat holds once). */
  function heldAfter(actions: ReturnType<typeof buildReplayPlan>['actions']): Set<string> {
    const held = new Set<string>();
    for (const action of actions) {
      if (action.kind === 'keydown') held.add(action.key!);
      else if (action.kind === 'keyup') held.delete(action.key!);
    }
    return held;
  }

  // Feature: replay-into-build, Property 1: The plan is in time order
  // **Validates: Requirements 1.3, 1.7**
  it('Property 1: real actions are in time order and release actions come last, at or after all of them', () => {
    fc.assert(fc.property(arbitraryCapture, settle, (capture, settleMs) => {
      const plan = buildReplayPlan(capture, settleMs);
      const actions = real(plan);
      for (let i = 1; i < actions.length; i++) expect(actions[i].t).toBeGreaterThanOrEqual(actions[i - 1].t);
      const firstRelease = plan.actions.findIndex(action => action.release);
      if (firstRelease === -1) return;
      expect(plan.actions.slice(firstRelease).every(action => action.release)).toBe(true);
      const latestReal = Math.max(0, ...actions.map(action => action.t));
      for (const release of plan.actions.slice(firstRelease)) {
        expect(release.t).toBeGreaterThanOrEqual(latestReal);
        expect(release.t).toBe(plan.endTime);
      }
    }), { numRuns: 100 });
  });

  // Feature: replay-into-build, Property 2: Every held key is released exactly once
  // **Validates: Requirements 1.5, 1.7**
  // "Held" means pressed and not released by the last input (Requirement 1.5): a keyup lets a key go
  // however many auto-repeat keydowns came before it.
  it('Property 2: each key still held after the real actions gets exactly one release keyup at the end time', () => {
    fc.assert(fc.property(arbitraryCapture, settle, (capture, settleMs) => {
      const plan = buildReplayPlan(capture, settleMs);
      const held = heldAfter(real(plan));
      const releases = plan.actions.filter(action => action.release && action.kind === 'keyup');
      expect(releases.map(action => action.key).sort()).toEqual([...held].sort());
      for (const release of releases) expect(release.t).toBe(plan.endTime);
      expect(heldAfter(plan.actions).size).toBe(0);
    }), { numRuns: 100 });
  });

  // Feature: replay-into-build, Property 3: Pointer positions are preserved
  // **Validates: Requirements 1.4**
  it('Property 3: each pointer action from an input with a position carries that x and y unchanged', () => {
    fc.assert(fc.property(arbitraryCapture, capture => {
      const plan = buildReplayPlan(capture);
      // Inputs the plan keeps, in order; the reader sorts inputs, so they line up one to one with the real actions.
      let seenPointer = false;
      const kept = capture.inputs.filter(input => {
        if (input.kind === 'keydown' || input.kind === 'keyup') return typeof input.key === 'string' && input.key !== '';
        const positioned = input.x !== undefined && input.y !== undefined;
        const keep = positioned || seenPointer;
        seenPointer ||= positioned;
        return keep;
      });
      const actions = real(plan);
      expect(actions).toHaveLength(kept.length);
      kept.forEach((input, i) => {
        expect(actions[i].kind).toBe(input.kind);
        expect(actions[i].t).toBe(input.t);
        if (input.x !== undefined && input.y !== undefined) {
          expect(Object.is(actions[i].x, input.x)).toBe(true);
          expect(Object.is(actions[i].y, input.y)).toBe(true);
        }
      });
    }), { numRuns: 100 });
  });

  // Feature: replay-into-build, Property 4: End time covers settle and late inputs
  // **Validates: Requirements 1.8, 1.9, 1.12**
  it('Property 4: the end time is the last input plus settle, or the capture length, raised to the latest action', () => {
    fc.assert(fc.property(arbitraryCapture, settle, (capture, settleMs) => {
      const plan = buildReplayPlan(capture, settleMs);
      const lastInput = capture.inputs.length ? capture.inputs[capture.inputs.length - 1].t : 0;
      expect(plan.lastInputTime).toBe(lastInput);
      const latestAction = Math.max(0, ...real(plan).map(action => action.t));
      const base = settleMs === undefined ? captureLength(capture) : lastInput + settleMs;
      expect(plan.endTime).toBe(Math.max(base, latestAction));
      expect(plan.endTime).toBeGreaterThanOrEqual(latestAction);
    }), { numRuns: 100 });
  });
});
