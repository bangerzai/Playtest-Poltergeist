export const LEAD_IN = 0xfffff;

export function readFrameCode(rgba: Uint8ClampedArray, width: number): number {
  const block = Math.floor(width / 20);
  let code = 0;
  for (let i = 0; i < 20; i++) {
    const x = i * block + Math.floor(block / 2);
    const p = (4 * width + x) * 4;
    if (rgba[p] + rgba[p + 1] + rgba[p + 2] > 384) code |= 1 << i;
  }
  return code;
}

export interface SeekResult { frame: number; exact: boolean }

// The first request knows nothing of the shift, and a frame can start anywhere from 2 s before its recorded time to
// 5 s after it while lasting as little as 2 ms (10 ms gaps with 40% jitter). Each miss only says "before" or "after",
// so 8 tries can tell apart at most 2^8 - 1 = 255 such places (0.5 s). Behind a long lead-in, two lead-in reads and a
// jump past the latest start leave about 5 s to halve to 2 ms: 3 aims and 12 halvings, 15 seeks, and one to spare.
const MAX_TRIES = 16;
/** Past the latest a frame can start, in seconds after its recorded time: a lead-in of up to 3 s and an offset of up
 *  to 2 s, with room for jitter. */
const LATEST = 5.05;
/** Before the earliest a frame can start, in seconds before its recorded time: an encoder up to 2 s early, with room
 *  for jitter. */
const EARLIEST = 2.05;
/** How far apart the video starts of frames j < k can be, as a multiple of their recorded distance t_k - t_j. Assumes
 *  the encoder's jitter is at most 40% of the smaller recorded gap beside a frame: each such gap is no wider than
 *  t_k - t_j, so the starts differ by at most (1 + 0.4 + 0.4) (t_k - t_j). */
const MAX_SPREAD = 1.8;
/** A step from a read of frame j a little past MAX_SPREAD, so that a read there still showing a frame before k
 *  proves the encoder did not keep frame k (it was dropped, or the video ended). */
const PROVING_STEP = MAX_SPREAD + 0.075;

/**
 * Shows exact frames of a recorded video.
 *
 * A frame's time in the video is only roughly its recorded time: the encoder stamps frames a little after the
 * recorder asked for them, and the video opens with lead-in frames. So each request aims by time, reads the frame
 * code in the picture, and narrows in: a miss on either side becomes a bound, a lead-in with no later bound sends the
 * next aim past where frame k can start, and once both bounds are known the next aim is halfway between them. A
 * video time that showed a frame is remembered for the next visit.
 *
 * All overlapping callers settle with the newest request. At most one seek is in flight.
 */
export function createFrameSeeker(frames: readonly { t: number }[], seekTo: (seconds: number) => Promise<void>,
  readCode: () => number, shown?: (result: SeekResult, requested: number) => void) {
  let offset = 0, wanted: number | null = null;
  let running: Promise<SeekResult> | null = null;
  const found = new Map<number, number>();

  function gapAfter(k: number): number {
    const t = frames[k].t;
    const next = frames[k + 1]?.t ?? (k > 0 ? 2 * t - frames[k - 1].t : t + 33);
    return Math.max(1, next - t) / 1000;
  }

  async function reach(k: number): Promise<SeekResult> {
    const t = frames[k].t / 1000;
    const gap = gapAfter(k);
    const nominal = t + Math.min(0.020, gap / 2);
    let aim = found.get(k) ?? nominal + offset;
    let early = -Infinity, late = Infinity;       // video times known to show something before, and after, frame k
    let before: { frame: number; aim: number } | null = null;
    let previous = -1, leadIns = 0, proving = false;
    let result: SeekResult = { frame: -1, exact: false };
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const at = Math.max(0, aim);
      await seekTo(at);
      const frame = readCode();
      result = { frame, exact: frame === k };
      if (result.exact) {
        found.set(k, aim);
        // Adopt a large correction at once (the lead-in), and drift towards small ones (encoder jitter). A hit past
        // where frame k can start says only that the video ended on it, so it teaches nothing about the offset.
        const delta = aim - (nominal + offset);
        if (aim <= t + LATEST) offset += Math.abs(delta) > 1.5 * gap ? delta : 0.2 * delta;
        return result;
      }
      if (wanted !== null && wanted !== k) return result;       // a newer request is waiting
      const leadIn = frame === LEAD_IN;
      if (!leadIn && !frames[frame]) return result;              // a code with no timestamp to correct by
      const below = !leadIn && frame < k;
      if (leadIn || below) {
        early = Math.max(early, at);
        if (below && (!before || frame > before.frame)) before = { frame, aim: at };
      } else late = Math.min(late, at);
      if (late - early < 0.002) break;                           // the bounds met: the encoder did not keep frame k
      // Past where frame k would have started and still an earlier frame: it was dropped, or the video ended. What
      // is on screen is the nearest kept frame before k, since every kept frame up to k has started by now.
      if (below && proving) break;
      const repeated = frame === previous;
      const belowAgain = below && !!frames[previous] && previous < k;
      previous = frame;
      proving = false;
      // The same later frame again: the spacing does not reach frame k (jitter, dropped frames, or a seek past the end
      // of the video), so halve between the earliest frame k can start and the later bound.
      if (Number.isFinite(late) && (Number.isFinite(early) || repeated)) {
        aim = (Math.max(0, Number.isFinite(early) ? early : Math.min(t - EARLIEST, late)) + late) / 2;
      }
      // A lead-in of a frame or two costs one short step; a longer one jumps past where frame k can start.
      else if (leadIn) aim = leadIns++ === 0 ? at + 0.05 : Math.max(at, t) + LATEST;
      else if (below && (frame === k - 1 || belowAgain)) {
        aim = at + PROVING_STEP * (frames[k].t - frames[frame].t) / 1000;
        proving = true;
      } else aim = at + (frames[k].t - frames[frame].t) / 1000;
    }
    // Settle on the nearest frame before the one asked for, which is what the player was still looking at.
    if (before && result.frame !== before.frame) {
      await seekTo(Math.max(0, before.aim));
      result = { frame: readCode(), exact: false };
    }
    return result;
  }

  async function drain(): Promise<SeekResult> {
    let result: SeekResult;
    try {
      do {
        const k = wanted!;
        wanted = null;
        result = await reach(k);
        // A request that arrived mid-seek supersedes this one, so only a settled frame is announced.
        if (wanted === null || wanted === k) shown?.(result, k);
        if (wanted === k) wanted = null;
      } while (wanted !== null);
      return result!;
    } finally { running = null; }
  }

  return function show(k: number): Promise<SeekResult> {
    if (!Number.isInteger(k) || !frames[k]) return Promise.reject(new RangeError('Unknown capture frame.'));
    wanted = k;
    running ??= drain();
    return running;
  };
}
