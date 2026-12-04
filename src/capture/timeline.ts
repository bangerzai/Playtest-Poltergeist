import type { Capture, CaptureMark } from './format';

/** The latest time anything was recorded: a frame, an input or a mark. */
export function captureLength(capture: Capture): number {
  const last = <T extends { t: number }>(items: T[]): number => (items.length ? items[items.length - 1].t : 0);
  return Math.max(last(capture.frames), last(capture.inputs), last(capture.marks));
}

/** Index of the frame on screen at `t`: the last frame recorded at or before it, or the first frame. */
export function frameIndexAt(capture: Capture, t: number): number {
  const frames = capture.frames;
  let lo = 0, hi = frames.length - 1, found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** The time of the frame before (-1) or after (+1) the one on screen at `t`. Stays put at either end. */
export function stepFrame(capture: Capture, t: number, direction: -1 | 1): number {
  const shown = frameIndexAt(capture, t);
  if (direction < 0 && t > capture.frames[shown].t) return capture.frames[shown].t;
  const next = Math.max(0, Math.min(capture.frames.length - 1, shown + direction));
  return capture.frames[next].t;
}

/** "4.2 s", to the tenth. */
export function seconds(ms: number): string {
  return (Math.round(ms / 100) / 10).toFixed(1) + ' s';
}

function count(n: number, one: string, many = one + 's'): string {
  return n + ' ' + (n === 1 ? one : many);
}

/** 1 for the first mark with this label, 2 for the second, and so on. */
export function occurrence(marks: CaptureMark[], index: number): number {
  let n = 0;
  for (let i = 0; i <= index; i++) if (marks[i].label === marks[index].label) n++;
  return n;
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return n + s;
}

/** "ledge-hop · build a · 6.1 s · 25 frames at 4 fps · 31 inputs (29 pointer, 2 key) · 2 marks" */
export function describeCapture(capture: Capture): string {
  const pointer = capture.inputs.filter(e => e.kind.startsWith('pointer')).length;
  const key = capture.inputs.length - pointer;
  const inputs = capture.inputs.length
    ? count(capture.inputs.length, 'input') + ' (' + pointer + ' pointer, ' + key + ' key)'
    : 'no inputs';
  const span = capture.frames[capture.frames.length - 1].t - capture.frames[0].t;
  const rate = capture.version === 2 && span > 0 ? Math.round((capture.frames.length - 1) * 10000 / span) / 10 : capture.fps;
  return [capture.game, 'build ' + capture.build, seconds(captureLength(capture)),
    (capture.version === 2 ? 'video · ' : '') + count(capture.frames.length, 'frame') + ' at ' + rate + ' fps', inputs,
    capture.marks.length ? count(capture.marks.length, 'mark') : 'no marks'].join(' · ')
    + (capture.tracks?.length ? ', ' + capture.tracks.length + ' tracked' : '');
}

/** "frame 17 of 25 · 4.2 s of 6.1 s" */
export function positionText(capture: Capture, t: number): string {
  return 'frame ' + (frameIndexAt(capture, t) + 1) + ' of ' + capture.frames.length
    + ' · ' + seconds(t) + ' of ' + seconds(captureLength(capture));
}
