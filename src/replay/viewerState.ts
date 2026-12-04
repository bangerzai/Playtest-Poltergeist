export interface ViewerState {
  /** Selected tick, always an integer in 0..finalTick. */
  tick: number;
  playing: boolean;
  finalTick: number;
  /** Set when the last seek was rejected; cleared by any accepted change. */
  error: string | null;
}

export interface ViewerOptions {
  reducedMotion?: boolean;
}

export function rangeMessage(finalTick: number): string {
  return `Give me a whole number from 0 to ${finalTick}.`;
}

/** Every recording opens paused until the viewer chooses Play. */
export function initialViewerState(finalTick: number, _options: ViewerOptions = {}): ViewerState {
  return { tick: 0, playing: false, finalTick, error: null };
}

function clamp(n: number, finalTick: number): number {
  return Math.min(Math.max(n, 0), finalTick);
}

export function stepForward(s: ViewerState): ViewerState {
  return { ...s, tick: clamp(s.tick + 1, s.finalTick), error: null };
}

export function stepBack(s: ViewerState): ViewerState {
  return { ...s, tick: clamp(s.tick - 1, s.finalTick), error: null };
}

/** Accepts only integers 0..finalTick. Otherwise keeps the tick and states the range. */
export function seek(s: ViewerState, target: unknown): ViewerState {
  if (typeof target !== 'number' || !Number.isInteger(target) || target < 0 || target > s.finalTick) {
    return { ...s, error: rangeMessage(s.finalTick) };
  }
  return { ...s, tick: target, error: null };
}

export function play(s: ViewerState): ViewerState {
  return { ...s, playing: true, error: null };
}

export function pause(s: ViewerState): ViewerState {
  return { ...s, playing: false };
}

/** One playback timer firing. Pauses at the final tick. No-op while paused. */
export function advance(s: ViewerState): ViewerState {
  if (!s.playing) return s;
  const tick = clamp(s.tick + 1, s.finalTick);
  return { ...s, tick, playing: tick < s.finalTick };
}
