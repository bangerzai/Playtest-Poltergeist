import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { videoFigure } from '../../src/capture/videoFigure';
import type { VideoCapture } from '../../src/capture/format';

// Feature: across-recordings — a version 2 video must never show its frame-code rows (review-1, fix 1).
// jsdom cannot decode video, so this checks the clip videoFigure puts on the video element. The figure is not
// destroyed (destroying rejects its metadata wait); fake timers drop that wait's 30 s timeout.

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren(); });

function capture(width: number, height: number): VideoCapture {
  return {
    version: 2, size: { width, height }, frames: [{ t: 0 }],
    video: { file: 'video.webm', mimeType: 'video/webm', codeRows: 8, codeBits: 20 },
    blob: new Blob([], { type: 'video/webm' }),
  } as unknown as VideoCapture;
}

it.each([[1280, 720], [960, 540], [640, 360], [427, 240], [1366, 768], [333, 187]])(
  'clips at least the code rows and one picture row from a %ix%i video', (width, height) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:test';
    if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {};
    const fig = videoFigure(capture(width, height), 'Run', () => {}, () => {});
    const video = fig.wrapper.querySelector('video')!;
    const clip = video.style.clipPath;
    const args = /^inset\((.*)\)$/.exec(clip)?.[1].trim().split(/\s+/);
    expect(args, clip).toBeTruthy();
    // CSS inset shorthand: top [right [bottom [left]]]; bottom falls back to top.
    const [top, right = top, bottom = top, left = right] = args!;
    expect([top, right, left].every(v => parseFloat(v) === 0), clip).toBe(true);
    expect(bottom.endsWith('%'), clip).toBe(true);
    const hiddenRows = parseFloat(bottom) / 100 * (height + 8);
    expect(hiddenRows).toBeGreaterThanOrEqual(9);
    expect(hiddenRows).toBeLessThan(10);
    expect(fig.wrapper.style.aspectRatio.replace(/\s/g, '')).toBe(width + '/' + height);
    const outer = /^inset\((.*)\)$/.exec(fig.wrapper.style.clipPath)?.[1].trim().split(/\s+/) ?? [];
    const [oTop, oRight = oTop, oBottom = oTop, oLeft = oRight] = outer;
    expect([oTop, oRight, oBottom, oLeft].map(parseFloat), fig.wrapper.style.clipPath).toEqual([0, 0, 2, 0]);
    expect(oBottom.endsWith('px'), fig.wrapper.style.clipPath).toBe(true);
  });
