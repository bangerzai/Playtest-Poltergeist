import { describe, expect, it } from 'vitest';
import { matchMoment, sameShape, shapeMismatch, sharesAMark } from '../../src/capture/pair';
import { ghostLineFor } from '../../src/ui/ghostVoiceLines';
import { makeCapture } from './capture-fixture';

const a = makeCapture({ build: 'a', lengthMs: 8000, marks: [{ t: 4200, label: 'takeoff' }, { t: 5000, label: 'landed' }] });
const b = makeCapture({ build: 'b', lengthMs: 8000, marks: [{ t: 3900, label: 'takeoff' }] });

describe('pairing two captures', () => {
  it('matches the same named mark', () => {
    const m = matchMoment(a, b, 4200);
    expect(m).toMatchObject({ tA: 4200, tB: 3900, anchor: { label: 'takeoff', occurrence: 1 }, offset: 0, ended: false });
    expect(m.sentence).toBe('Both at \'takeoff\': build A after 4.2 s, build B after 3.9 s.');
  });

  it('keeps the offset from the last shared mark while scrubbing past it', () => {
    const m = matchMoment(a, b, 5000);
    expect(m.tB).toBe(4700);
    expect(m.sentence).toBe('Both 0.8 s after \'takeoff\': build A after 5.0 s, build B after 4.7 s.');
  });

  it('ignores a mark only one build has', () => {
    // 'landed' is only in A, so the anchor stays 'takeoff'.
    expect(matchMoment(a, b, 6000).anchor?.label).toBe('takeoff');
  });

  it('uses the same elapsed time before the first shared mark', () => {
    const m = matchMoment(a, b, 1500);
    expect(m).toMatchObject({ tB: 1500, anchor: null });
    expect(m.sentence).toBe('Same elapsed time, no shared mark yet: both after 1.5 s.');
  });

  it('uses the same elapsed time when no mark is shared', () => {
    const none = makeCapture({ build: 'b', lengthMs: 8000, marks: [{ t: 100, label: 'other' }] });
    expect(sharesAMark(a, none)).toBe(false);
    const m = matchMoment(a, none, 4200);
    expect(m.tB).toBe(4200);
    expect(m.sentence).toBe('No mark in both captures, so I match elapsed time: both after 4.2 s.');
  });

  it('matches the nth occurrence of a label to the nth', () => {
    const twiceA = makeCapture({ lengthMs: 9000, marks: [{ t: 1000, label: 'jump' }, { t: 6000, label: 'jump' }] });
    const twiceB = makeCapture({ lengthMs: 9000, marks: [{ t: 1500, label: 'jump' }, { t: 5000, label: 'jump' }] });
    const m = matchMoment(twiceA, twiceB, 6000);
    expect(m).toMatchObject({ tB: 5000, anchor: { label: 'jump', occurrence: 2 } });
    expect(m.sentence).toBe('Both at the 2nd \'jump\': build A after 6.0 s, build B after 5.0 s.');
  });

  it('falls back to the earlier occurrence B has when B lacks the nth', () => {
    const twiceA = makeCapture({ lengthMs: 9000, marks: [{ t: 1000, label: 'jump' }, { t: 6000, label: 'jump' }] });
    const onceB = makeCapture({ lengthMs: 9000, marks: [{ t: 1500, label: 'jump' }] });
    const m = matchMoment(twiceA, onceB, 6000);
    expect(m).toMatchObject({ tB: 6500, anchor: { label: 'jump', occurrence: 1 }, offset: 5000 });
  });

  it('holds build B’s last frame when it ended earlier', () => {
    const short = makeCapture({ build: 'b', lengthMs: 3000, marks: [{ t: 2900, label: 'takeoff' }] });
    const m = matchMoment(a, short, 4500);
    expect(m).toMatchObject({ tB: 3000, ended: true });
    expect(m.sentence).toBe('Both 0.3 s after \'takeoff\': build A after 4.5 s, build B ended after 3.0 s and holds its last frame.');
  });

  it('accepts the same shape at another resolution and refuses a different shape', () => {
    expect(sameShape(a, makeCapture({ size: { width: 640, height: 360 } }))).toBe(true);
    expect(sameShape(a, makeCapture({ size: { width: 480, height: 271 } }))).toBe(true);
    const square = makeCapture({ size: { width: 400, height: 400 } });
    expect(sameShape(a, square)).toBe(false);
    const why = shapeMismatch(a, square);
    expect(why).toBe('I won’t pair these. Build A’s frames are 480×270 and build B’s are 400×400, so the same spot would sit in different places. Record both with the same canvas shape.');
    expect(why).not.toContain('!');
    expect(ghostLineFor(why)).toBeNull();
  });
});
