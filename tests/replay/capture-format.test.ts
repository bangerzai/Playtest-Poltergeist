import { describe, expect, it } from 'vitest';
import { MAX_CAPTURE_BYTES, emptyCaptureMessage, parseCapture, tooLargeMessage, unreadableCaptureMessage } from '../../src/capture/format';
import { ghostLineFor } from '../../src/ui/ghostVoiceLines';
import { JPEG, makeCapture } from './capture-fixture';

const text = (doc: unknown): string => JSON.stringify(doc);
function rejection(doc: unknown): string {
  const result = parseCapture(typeof doc === 'string' ? doc : text(doc));
  if (result.ok) throw new Error('expected a rejection');
  return result.message;
}

const rejected: [string, unknown, RegExp][] = [
  ['not JSON', '{"format":', /isn’t JSON I can parse/],
  ['empty', '   ', /That file is empty/],
  ['another format', { format: 'something-else' }, /isn’t one of my captures/],
  ['an array', [1, 2], /isn’t one of my captures/],
  ['a newer version', { ...makeCapture(), version: 2 }, /version 2\. I read version 1/],
  ['no game', { ...makeCapture(), game: '' }, /which game this is/],
  ['no build', { ...makeCapture(), build: 3 }, /which build this is/],
  ['a bad start time', { ...makeCapture(), startedAt: 'yesterday' }, /when this capture started/],
  ['a fractional size', { ...makeCapture(), size: { width: 10.5, height: 4 } }, /frame size in whole pixels/],
  ['no fps', { ...makeCapture(), fps: 0 }, /no frame rate/],
  ['no frames list', { ...makeCapture(), frames: undefined }, /no frames list/],
  ['no frames', { ...makeCapture(), frames: [] }, /no frames in this capture/],
  ['a PNG frame', { ...makeCapture(), frames: [{ t: 0, image: 'data:image/png;base64,iVBO' }] }, /frame 1 isn’t one/],
  ['a negative time', { ...makeCapture(), frames: [{ t: -1, image: JPEG }] }, /no time on frame 1/],
  ['an unknown input', { ...makeCapture(), inputs: [{ t: 0, kind: 'wheel' }] }, /input 1 as a pointer or key event/],
  ['an input off the canvas', { ...makeCapture(), inputs: [{ t: 0, kind: 'pointerdown', x: 1.2, y: 0 }] }, /input 1 outside the canvas/],
  ['a numeric key', { ...makeCapture(), inputs: [{ t: 0, kind: 'keydown', key: 32 }] }, /text for the key in input 1/],
  ['an unnamed mark', { ...makeCapture(), marks: [{ t: 0, label: ' ' }] }, /time and a label for mark 1/],
  ['no marks list', { ...makeCapture(), marks: null }, /no marks list/],
];

describe('parseCapture', () => {
  it('accepts a version 1 capture and keeps every field', () => {
    const capture = makeCapture({
      inputs: [{ t: 300, kind: 'pointerdown', x: 0.25, y: 1 }, { t: 310, kind: 'keydown', key: ' ' }],
      marks: [{ t: 300, label: 'takeoff' }],
    });
    expect(parseCapture(text(capture))).toEqual({ ok: true, capture });
  });

  it('returns frames, inputs and marks in time order, keeping ties in file order', () => {
    const capture = makeCapture({
      frames: [{ t: 500, image: JPEG }, { t: 0, image: JPEG }, { t: 250, image: JPEG }],
      marks: [{ t: 400, label: 'b' }, { t: 100, label: 'a' }, { t: 400, label: 'c' }],
      inputs: [{ t: 9, kind: 'keyup', key: 'x' }, { t: 1, kind: 'keydown', key: 'x' }],
    });
    const result = parseCapture(text(capture));
    if (!result.ok) throw new Error(result.message);
    expect(result.capture.frames.map(f => f.t)).toEqual([0, 250, 500]);
    expect(result.capture.marks.map(m => m.label)).toEqual(['a', 'b', 'c']);
    expect(result.capture.inputs.map(e => e.kind)).toEqual(['keydown', 'keyup']);
  });

  it('drops fields it does not know', () => {
    const result = parseCapture(text({ ...makeCapture(), extra: 1 }));
    expect(result.ok).toBe(true);
    expect(result.ok && 'extra' in result.capture).toBe(false);
  });

  it.each(rejected)('rejects %s and says what is wrong', (_name, doc, pattern) => {
    expect(rejection(doc)).toMatch(pattern);
  });

  it('refuses text over the memory limit before parsing it', () => {
    const big = ' '.repeat(MAX_CAPTURE_BYTES + 1);
    expect(rejection(big)).toBe(tooLargeMessage(MAX_CAPTURE_BYTES + 1));
    expect(tooLargeMessage(80 * 1024 * 1024)).toBe(
      'That capture weighs 80 MB. I hold up to 64 MB in memory. Record a shorter run, or lower fps or maxWidth.');
  });
});

describe('capture messages', () => {
  const messages = [
    emptyCaptureMessage, tooLargeMessage(70e6), unreadableCaptureMessage(new Error('NotReadableError')),
    ...rejected.map(([, doc]) => rejection(doc)),
  ];

  it.each(messages)('speaks dryly in the first person and ends with what to do: %s', (message) => {
    expect(message).not.toContain('!');
    expect(message).toMatch(/\b(I|me|my)\b/);
    expect(message).toMatch(/\. (Save|Record|Pass|Call|Choose)\b.*\.$/);
  });

  it.each(messages)('does not trigger a spoken clip meant for another message: %s', (message) => {
    expect(ghostLineFor(message)).toBeNull();
  });
});
