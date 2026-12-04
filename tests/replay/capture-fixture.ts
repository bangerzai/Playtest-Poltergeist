import type { FramesCapture as Capture } from '../../src/capture/format';

/** A tiny but valid JPEG data URL prefix. jsdom never decodes it. */
export const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

/** A capture with frames every 250 ms up to `lengthMs` and the given marks. */
export function makeCapture(over: Partial<Capture> & { lengthMs?: number } = {}): Capture {
  const { lengthMs = 2000, ...rest } = over;
  const frames = [];
  for (let t = 0; t <= lengthMs; t += 250) frames.push({ t, image: JPEG });
  return {
    format: 'poltergeist-capture', version: 1, game: 'ledge-hop', build: 'a',
    startedAt: '2026-12-03T10:00:00.000Z', size: { width: 480, height: 270 }, fps: 4,
    frames, inputs: [], marks: [], ...rest,
  };
}
