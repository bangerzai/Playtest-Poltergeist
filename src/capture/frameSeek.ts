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

const MAX_TRIES = 8;

/**
 * Shows exact frames of a recorded video.
 *
 * A frame's time in the video is only roughly its recorded time: the encoder stamps frames a little after the
 * recorder asked for them, and the video opens with lead-in frames. So each request aims by time, reads the frame
 * code in the picture, and narrows in: a miss on either side becomes a bound, and once both bounds are known the
 * next aim is halfway between them. A video time that showed a frame is remembered for the next visit.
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
    let previous = -1;
    let result: SeekResult = { frame: -1, exact: false };
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      await seekTo(Math.max(0, aim));
      const frame = readCode();
      result = { frame, exact: frame === k };
      if (result.exact) {
        found.set(k, aim);
        // Adopt a large correction at once (the lead-in), and drift towards small ones (encoder jitter).
        const delta = aim - (nominal + offset);
        offset += Math.abs(delta) > 1.5 * gap ? delta : 0.2 * delta;
        return result;
      }
      if (wanted !== null && wanted !== k) return result;       // a newer request is waiting
      const leadIn = frame === LEAD_IN;
      if (!leadIn && !frames[frame]) return result;              // a code with no timestamp to correct by
      if (leadIn || frame < k) {
        early = Math.max(early, aim);
        if (!leadIn && (!before || frame > before.frame)) before = { frame, aim };
      } else late = Math.min(late, aim);
      if (late - early < 0.002) break;                           // the bounds met: the encoder did not keep frame k
      if (!leadIn && frame === previous && late === Infinity) break;   // moving later changes nothing: the video ends here
      previous = frame;
      if (Number.isFinite(early) && Number.isFinite(late)) aim = (early + late) / 2;
      else aim += leadIn ? 0.05 : (frames[k].t - frames[frame].t) / 1000;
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
