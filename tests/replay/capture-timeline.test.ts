import { describe, expect, it } from 'vitest';
import {
  captureLength, describeCapture, frameIndexAt, occurrence, ordinal, positionText, seconds, stepFrame,
} from '../../src/capture/timeline';
import { JPEG, makeCapture } from './capture-fixture';

describe('capture timeline', () => {
  const capture = makeCapture({
    frames: [0, 250, 500, 760].map(t => ({ t, image: JPEG })),
    inputs: [{ t: 800, kind: 'keyup', key: 'ArrowRight' }],
    marks: [{ t: 300, label: 'takeoff' }, { t: 700, label: 'landed' }, { t: 720, label: 'takeoff' }],
  });

  it('is as long as its latest frame, input or mark', () => {
    expect(captureLength(capture)).toBe(800);
    expect(captureLength(makeCapture({ lengthMs: 1000 }))).toBe(1000);
  });

  it('shows the last frame recorded at or before the time', () => {
    expect([0, 1, 249, 250, 499, 759, 760, 10_000].map(t => frameIndexAt(capture, t)))
      .toEqual([0, 0, 0, 1, 1, 2, 3, 3]);
  });

  it('shows the first frame before it was recorded', () => {
    const late = makeCapture({ frames: [{ t: 40, image: JPEG }, { t: 290, image: JPEG }] });
    expect(frameIndexAt(late, 0)).toBe(0);
  });

  it('steps one frame at a time and stops at either end', () => {
    expect(stepFrame(capture, 0, 1)).toBe(250);
    expect(stepFrame(capture, 300, 1)).toBe(500);
    expect(stepFrame(capture, 760, 1)).toBe(760);
    expect(stepFrame(capture, 500, -1)).toBe(250);
    expect(stepFrame(capture, 0, -1)).toBe(0);
  });

  it('steps back to the start of the shown frame when between frames', () => {
    expect(stepFrame(capture, 300, -1)).toBe(250);
    expect(stepFrame(capture, 800, -1)).toBe(760);
  });

  it('writes times to the tenth of a second', () => {
    expect([0, 49, 50, 4210, 61_960].map(seconds)).toEqual(['0.0 s', '0.0 s', '0.1 s', '4.2 s', '62.0 s']);
  });

  it('counts each label’s occurrences', () => {
    expect(capture.marks.map((_, i) => occurrence(capture.marks, i))).toEqual([1, 1, 2]);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal))
      .toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st']);
  });

  it('describes the capture in words with its counts', () => {
    expect(describeCapture(capture)).toBe('ledge-hop · build a · 0.8 s · 4 frames at 4 fps · 1 input (0 pointer, 1 key) · 3 marks');
    expect(describeCapture(makeCapture({ frames: [{ t: 0, image: JPEG }] })))
      .toBe('ledge-hop · build a · 0.0 s · 1 frame at 4 fps · no inputs · no marks');
  });

  it('states the position with denominators', () => {
    expect(positionText(capture, 500)).toBe('frame 3 of 4 · 0.5 s of 0.8 s');
  });
});
